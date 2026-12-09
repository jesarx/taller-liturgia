// Servidor del taller de traducción: un solo binario, sin dependencias.
//
//   - Sirve el sitio (index.html, app.js, datos/…) desde la carpeta del repo.
//   - Recibe los .md editados (PUT /api/archivo?ruta=…) y los escribe en disco.
//     Cada .md editable se sirve con su versión (cabecera X-Version); si el sitio manda
//     la versión en la que basó sus cambios (X-Base) y el archivo cambió desde entonces
//     (otra pestaña u otro dispositivo), responde 409 con la versión actual para que el
//     sitio combine los cambios bloque por bloque en vez de pisarlos.
//   - Si la carpeta es un repo de git, hace commit de lo editado cada pocos minutos
//     y al cerrarse (Ctrl+C o «systemctl stop»).
//   - Si hay contraseña, todo el sitio pide usuario y contraseña (HTTP Basic).
//
// Uso:
//
//	go run .                          → http://127.0.0.1:8017
//	go build -o taller . && ./taller  -dir /ruta/al/repo
//
// Opciones (también por variable de entorno): -port PORT (8017) · -host HOST (127.0.0.1)
// · -dir (carpeta del repo; por omisión, la actual) · -commit COMMIT_CADA (segundos, 300; 0 = nunca)
// · USUARIO (taller) · PASSWORD (sólo por entorno, para que no aparezca en «ps») · LOG=1.
package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"log"
	"mime"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

const maxCuerpo = 5 << 20 // 5 MB por archivo

// Lo único que se puede escribir desde el sitio.
var (
	carpetasEditables   = []string{"traduccion/", "capa-sonora/"}
	archivosEditables   = []string{"lexico.md", "glosario-propio.md", "vocabulario.md"}
	segmentosProhibidos = []string{"deploy.conf", "go.mod", "go.sum"}
)

type taller struct {
	raiz       string
	usuario    string
	clave      string
	commitCada time.Duration

	mu     sync.Mutex
	sucios map[string]bool // rutas editadas desde el último commit
	gitMu  sync.Mutex

	usos *almacenUsos // historia de las palabras (usos.go)
}

func entorno(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}

func main() {
	segs, _ := strconv.Atoi(entorno("COMMIT_CADA", "300"))
	puerto := flag.String("port", entorno("PORT", "8017"), "puerto")
	host := flag.String("host", entorno("HOST", "127.0.0.1"), "interfaz (0.0.0.0 para toda la red)")
	dir := flag.String("dir", entorno("TALLER_DIR", "."), "carpeta del repo del taller")
	cada := flag.Int("commit", segs, "segundos entre commits automáticos (0 = no hacer commits)")
	flag.Parse()

	raiz, err := filepath.Abs(*dir)
	if err == nil {
		raiz, err = filepath.EvalSymlinks(raiz)
	}
	if err != nil {
		log.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(raiz, "index.html")); err != nil {
		log.Fatalf("no encuentro index.html en %s (usa -dir)", raiz)
	}
	t := &taller{
		raiz: raiz, usuario: entorno("USUARIO", "taller"), clave: os.Getenv("PASSWORD"),
		commitCada: time.Duration(*cada) * time.Second, sucios: map[string]bool{},
	}

	srv := &http.Server{
		Addr:              net.JoinHostPort(*host, *puerto),
		Handler:           t.rutas(),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       60 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       120 * time.Second,
	}

	ctx, parar := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer parar()
	if t.commitCada > 0 && t.esGit() {
		go t.bucleCommits(ctx)
	}
	go func() {
		<-ctx.Done()
		apagar, cancelar := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancelar()
		srv.Shutdown(apagar)
	}()

	log.Printf("Taller en http://%s · carpeta %s · git: %s · contraseña: %s (Ctrl+C para salir)",
		srv.Addr, raiz, siNo(t.esGit()), siNo(t.clave != ""))
	if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
	t.commit("Ediciones al cerrar el taller") // systemd stop / Ctrl+C
}

func siNo(b bool) string {
	if b {
		return "sí"
	}
	return "no"
}

// ------------------------------------------------------------------ rutas

func (t *taller) rutas() http.Handler {
	mime.AddExtensionType(".md", "text/markdown; charset=utf-8")
	mime.AddExtensionType(".woff2", "font/woff2")
	archivos := http.FileServer(http.Dir(t.raiz))
	if t.usos == nil {
		t.usos = nuevoAlmacenUsos(t.raiz)
	}

	h := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p := r.URL.Path
		switch {
		case strings.HasSuffix(p, "/api/estado"):
			t.json(w, 200, map[string]any{"servidor": true, "git": t.esGit(), "commit_cada": int(t.commitCada.Seconds())})
		case strings.HasSuffix(p, "/api/usos") && (r.Method == http.MethodGet || r.Method == http.MethodHead):
			t.servirUsos(w, r)
		case strings.HasSuffix(p, "/api/archivo"):
			if r.Method != http.MethodPut {
				w.Header().Set("Allow", "PUT")
				t.json(w, 405, map[string]any{"error": "usa PUT"})
				return
			}
			t.guardar(w, r)
		case r.Method != http.MethodGet && r.Method != http.MethodHead:
			t.json(w, 405, map[string]any{"error": "método no permitido"})
		case prohibido(p):
			http.NotFound(w, r)
		case editable(strings.TrimPrefix(path.Clean(p), "/")):
			t.servirEditable(w, r, strings.TrimPrefix(path.Clean(p), "/"))
		default:
			if p == "/" || strings.HasSuffix(p, "/") || conExt(p, ".md", ".json", ".js", ".css", ".html") {
				w.Header().Set("Cache-Control", "no-cache")
			}
			archivos.ServeHTTP(w, r)
		}
	})
	return t.registro(t.autenticar(h))
}

func conExt(p string, exts ...string) bool {
	e := path.Ext(p)
	for _, x := range exts {
		if e == x {
			return true
		}
	}
	return false
}

// prohibido: nada que empiece por punto (.git, .env, .bin…) ni la configuración del despliegue.
func prohibido(p string) bool {
	for _, s := range strings.Split(p, "/") {
		if strings.HasPrefix(s, ".") && s != "." {
			return true
		}
		for _, x := range segmentosProhibidos {
			if s == x {
				return true
			}
		}
	}
	return false
}

func (t *taller) autenticar(h http.Handler) http.Handler {
	if t.clave == "" {
		return h
	}
	quiero := sha256.Sum256([]byte(t.usuario + ":" + t.clave))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		u, c, ok := r.BasicAuth()
		tengo := sha256.Sum256([]byte(u + ":" + c))
		if !ok || subtle.ConstantTimeCompare(quiero[:], tengo[:]) != 1 {
			w.Header().Set("WWW-Authenticate", `Basic realm="Taller de traduccion", charset="UTF-8"`)
			http.Error(w, "Hace falta usuario y contraseña", http.StatusUnauthorized)
			return
		}
		h.ServeHTTP(w, r)
	})
}

func (t *taller) registro(h http.Handler) http.Handler {
	if os.Getenv("LOG") == "" {
		return h
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ini := time.Now()
		h.ServeHTTP(w, r)
		log.Printf("%s %s (%s)", r.Method, r.URL.RequestURI(), time.Since(ini).Round(time.Millisecond))
	})
}

func (t *taller) json(w http.ResponseWriter, codigo int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(codigo)
	json.NewEncoder(w).Encode(v)
}

// ------------------------------------------------------------------ guardar

// editable valida la ruta relativa que manda el sitio.
func editable(rel string) bool {
	if rel == "" || !strings.HasSuffix(rel, ".md") || strings.Contains(rel, "\\") ||
		path.IsAbs(rel) || path.Clean(rel) != rel || strings.Contains(rel, "..") {
		return false
	}
	for _, s := range strings.Split(rel, "/") {
		if strings.HasPrefix(s, ".") {
			return false
		}
	}
	for _, a := range archivosEditables {
		if rel == a {
			return true
		}
	}
	for _, c := range carpetasEditables {
		if strings.HasPrefix(rel, c) && len(rel) > len(c) {
			return true
		}
	}
	return false
}

// version identifica el contenido de un archivo editable ("0" si no existe).
func version(datos []byte, existe bool) string {
	if !existe {
		return "0"
	}
	h := sha256.Sum256(datos)
	return hex.EncodeToString(h[:12])
}

// leerEditable devuelve el contenido actual y su versión.
func (t *taller) leerEditable(rel string) ([]byte, string, error) {
	b, err := os.ReadFile(filepath.Join(t.raiz, filepath.FromSlash(rel)))
	if errors.Is(err, os.ErrNotExist) {
		return nil, version(nil, false), nil
	}
	return b, version(b, true), err
}

// servirEditable sirve un .md editable con su versión en la cabecera X-Version.
func (t *taller) servirEditable(w http.ResponseWriter, r *http.Request, rel string) {
	t.mu.Lock()
	b, v, err := t.leerEditable(rel)
	t.mu.Unlock()
	if err != nil {
		http.Error(w, err.Error(), 500)
		return
	}
	w.Header().Set("X-Version", v)
	w.Header().Set("Cache-Control", "no-cache")
	if v == "0" {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "text/markdown; charset=utf-8")
	http.ServeContent(w, r, path.Base(rel), time.Time{}, bytes.NewReader(b))
}

func (t *taller) guardar(w http.ResponseWriter, r *http.Request) {
	rel := r.URL.Query().Get("ruta")
	if !editable(rel) {
		t.json(w, 403, map[string]any{"error": "archivo no editable: " + rel})
		return
	}
	cuerpo, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxCuerpo))
	if err != nil {
		t.json(w, 413, map[string]any{"error": "demasiado grande"})
		return
	}
	destino := filepath.Join(t.raiz, filepath.FromSlash(rel))
	carpeta := filepath.Dir(destino)
	if err := os.MkdirAll(carpeta, 0o755); err != nil {
		t.json(w, 500, map[string]any{"error": err.Error()})
		return
	}
	// la carpeta real (tras enlaces simbólicos) tiene que seguir dentro del repo
	if real, err := filepath.EvalSymlinks(carpeta); err != nil || (real != t.raiz && !strings.HasPrefix(real, t.raiz+string(os.PathSeparator))) {
		t.json(w, 403, map[string]any{"error": "fuera del repo: " + rel})
		return
	}

	t.mu.Lock()
	defer t.mu.Unlock()
	actual, v, err := t.leerEditable(rel)
	if err != nil {
		t.json(w, 500, map[string]any{"error": err.Error()})
		return
	}
	// El sitio dice en qué versión basó sus cambios; si el archivo cambió desde entonces
	// (otra pestaña u otro dispositivo), no lo pisamos: devolvemos lo actual para combinar.
	if base := r.Header.Get("X-Base"); base != "" && base != v {
		t.json(w, 409, map[string]any{"error": "el archivo cambió", "version": v, "contenido": string(actual)})
		return
	}
	if err := escribirAtomico(destino, cuerpo); err != nil {
		t.json(w, 500, map[string]any{"error": err.Error()})
		return
	}
	t.sucios[rel] = true
	t.json(w, 200, map[string]any{"ok": true, "ruta": rel, "bytes": len(cuerpo), "version": version(cuerpo, true)})
}

// escribirAtomico escribe en un temporal de la misma carpeta y lo renombra:
// el .md nunca queda a medio escribir aunque se corte la luz.
func escribirAtomico(destino string, datos []byte) error {
	tmp, err := os.CreateTemp(filepath.Dir(destino), "."+filepath.Base(destino)+".*.tmp")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	if _, err := tmp.Write(datos); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Sync(); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	os.Chmod(tmp.Name(), 0o644)
	return os.Rename(tmp.Name(), destino)
}

// ------------------------------------------------------------------ git

func (t *taller) esGit() bool {
	if _, err := exec.LookPath("git"); err != nil {
		return false
	}
	_, err := os.Stat(filepath.Join(t.raiz, ".git"))
	return err == nil
}

func (t *taller) git(args ...string) (string, error) {
	cmd := exec.Command("git", append([]string{"-C", t.raiz}, args...)...)
	out, err := cmd.CombinedOutput()
	return strings.TrimSpace(string(out)), err
}

func (t *taller) bucleCommits(ctx context.Context) {
	tic := time.NewTicker(t.commitCada)
	defer tic.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tic.C:
			t.commit("Ediciones desde el taller")
		}
	}
}

// commit hace commit sólo de los archivos editados desde el sitio (si cambiaron).
func (t *taller) commit(motivo string) {
	t.mu.Lock()
	rutas := make([]string, 0, len(t.sucios))
	for r := range t.sucios {
		rutas = append(rutas, r)
	}
	t.sucios = map[string]bool{}
	t.mu.Unlock()
	if len(rutas) == 0 || !t.esGit() {
		return
	}
	sort.Strings(rutas)

	t.gitMu.Lock()
	defer t.gitMu.Unlock()
	if out, err := t.git(append([]string{"add", "--"}, rutas...)...); err != nil {
		log.Printf("git add: %v %s", err, out)
		return
	}
	if _, err := t.git("diff", "--cached", "--quiet"); err == nil {
		return // nada nuevo
	}
	msg := fmt.Sprintf("%s: %s", motivo, strings.Join(rutas, ", "))
	if out, err := t.git("commit", "-q", "-m", msg); err != nil {
		log.Printf("git commit: %v %s", err, out)
		t.mu.Lock()
		for _, r := range rutas { // se reintenta en el siguiente ciclo
			t.sucios[r] = true
		}
		t.mu.Unlock()
		return
	}
	log.Printf("commit: %s", strings.Join(rutas, ", "))
}
