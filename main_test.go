package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func nuevo(t *testing.T, clave string) (*taller, *httptest.Server) {
	t.Helper()
	d := t.TempDir()
	os.WriteFile(filepath.Join(d, "index.html"), []byte("<!doctype html>hola"), 0o644)
	os.WriteFile(filepath.Join(d, "deploy.conf"), []byte("VPS=x"), 0o644)
	os.MkdirAll(filepath.Join(d, "traduccion"), 0o755)
	raiz, _ := filepath.EvalSymlinks(d)
	tl := &taller{raiz: raiz, usuario: "taller", clave: clave, sucios: map[string]bool{}}
	s := httptest.NewServer(tl.rutas())
	t.Cleanup(s.Close)
	return tl, s
}

func pedir(t *testing.T, s *httptest.Server, metodo, url, cuerpo string, auth bool) int {
	t.Helper()
	req, _ := http.NewRequest(metodo, s.URL+url, strings.NewReader(cuerpo))
	if auth {
		req.SetBasicAuth("taller", "secreto")
	}
	r, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	r.Body.Close()
	return r.StatusCode
}

func TestEditable(t *testing.T) {
	si := []string{"traduccion/liturgia.md", "capa-sonora/kosmopoiia.md", "lexico.md", "glosario-propio.md", "vocabulario.md", "traduccion/sub/x.md"}
	no := []string{"", "index.html", "traduccion/x.txt", "../x.md", "traduccion/../lexico.md", "/lexico.md",
		"traduccion/.x.md", "datos/x.md", "lexico.md.md", "traduccion/", "traduccion//x.md", "original/liturgia.md"}
	for _, r := range si {
		if !editable(r) {
			t.Errorf("debería ser editable: %q", r)
		}
	}
	for _, r := range no {
		if editable(r) {
			t.Errorf("no debería ser editable: %q", r)
		}
	}
}

func TestGuardarYServir(t *testing.T) {
	tl, s := nuevo(t, "")
	if c := pedir(t, s, "PUT", "/api/archivo?ruta=traduccion/liturgia.md", "## 475\n\nhola\n", false); c != 200 {
		t.Fatalf("PUT: %d", c)
	}
	b, _ := os.ReadFile(filepath.Join(tl.raiz, "traduccion", "liturgia.md"))
	if string(b) != "## 475\n\nhola\n" {
		t.Fatalf("contenido: %q", b)
	}
	if !tl.sucios["traduccion/liturgia.md"] {
		t.Fatal("no quedó marcado para commit")
	}
	if c := pedir(t, s, "PUT", "/api/archivo?ruta=index.html", "x", false); c != 403 {
		t.Fatalf("index.html debería ser 403: %d", c)
	}
	if c := pedir(t, s, "PUT", "/api/archivo?ruta=traduccion/x.md", strings.Repeat("a", maxCuerpo+1), false); c != 413 {
		t.Fatalf("grande debería ser 413: %d", c)
	}
	if c := pedir(t, s, "GET", "/deploy.conf", "", false); c != 404 {
		t.Fatalf("deploy.conf debería ser 404: %d", c)
	}
	if c := pedir(t, s, "GET", "/.git/config", "", false); c != 404 {
		t.Fatalf(".git debería ser 404: %d", c)
	}
	if c := pedir(t, s, "GET", "/traduccion/liturgia.md", "", false); c != 200 {
		t.Fatalf("GET md: %d", c)
	}
	// subcarpeta (detrás de un proxy en /taller/)
	if c := pedir(t, s, "GET", "/taller/api/estado", "", false); c != 200 {
		t.Fatalf("estado en subruta: %d", c)
	}
}

func TestContrasena(t *testing.T) {
	_, s := nuevo(t, "secreto")
	if c := pedir(t, s, "GET", "/", "", false); c != 401 {
		t.Fatalf("sin contraseña debería ser 401: %d", c)
	}
	if c := pedir(t, s, "GET", "/", "", true); c != 200 {
		t.Fatalf("con contraseña: %d", c)
	}
	if c := pedir(t, s, "PUT", "/api/archivo?ruta=lexico.md", "x", false); c != 401 {
		t.Fatalf("PUT sin contraseña: %d", c)
	}
}

func TestCommit(t *testing.T) {
	if _, err := exec.LookPath("git"); err != nil {
		t.Skip("sin git")
	}
	tl, s := nuevo(t, "")
	g := func(a ...string) string {
		out, err := tl.git(a...)
		if err != nil {
			t.Fatalf("git %v: %v %s", a, err, out)
		}
		return out
	}
	g("init", "-q")
	g("config", "user.name", "t")
	g("config", "user.email", "t@t")
	g("add", "-A")
	g("commit", "-qm", "inicial")
	pedir(t, s, "PUT", "/api/archivo?ruta=traduccion/kosmopoiia.md", "## 472\n", false)
	tl.commit("prueba")
	if log := g("log", "--oneline"); !strings.Contains(log, "prueba: traduccion/kosmopoiia.md") {
		t.Fatalf("no hubo commit: %s", log)
	}
	if st := g("status", "--porcelain"); st != "" {
		t.Fatalf("quedó sucio: %s", st)
	}
	tl.commit("vacío") // sin cambios: no hace nada
	if n := strings.Count(g("log", "--oneline"), "\n"); n != 1 {
		t.Fatalf("commits de más: %d", n+1)
	}
}

func TestVersiones(t *testing.T) {
	_, s := nuevo(t, "")
	put := func(cuerpo, base string) (int, map[string]any) {
		t.Helper()
		req, _ := http.NewRequest("PUT", s.URL+"/api/archivo?ruta=traduccion/liturgia.md", strings.NewReader(cuerpo))
		if base != "" {
			req.Header.Set("X-Base", base)
		}
		r, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer r.Body.Close()
		var m map[string]any
		json.NewDecoder(r.Body).Decode(&m)
		return r.StatusCode, m
	}
	get := func() (int, string, string) {
		t.Helper()
		r, err := http.Get(s.URL + "/traduccion/liturgia.md")
		if err != nil {
			t.Fatal(err)
		}
		defer r.Body.Close()
		b, _ := io.ReadAll(r.Body)
		return r.StatusCode, r.Header.Get("X-Version"), string(b)
	}

	// todavía no existe: 404 con versión "0"
	if c, v, _ := get(); c != 404 || v != "0" {
		t.Fatalf("sin archivo: %d %q", c, v)
	}
	c, m := put("## 475\n\nuno\n", "0")
	if c != 200 {
		t.Fatalf("primer PUT: %d %v", c, m)
	}
	v1 := m["version"].(string)
	if c, v, cuerpo := get(); c != 200 || v != v1 || cuerpo != "## 475\n\nuno\n" {
		t.Fatalf("GET: %d %q %q (esperaba %q)", c, v, cuerpo, v1)
	}
	// otro dispositivo guarda sobre v1
	c, m = put("## 475\n\ndos\n", v1)
	if c != 200 {
		t.Fatalf("segundo PUT: %d %v", c, m)
	}
	// esta pestaña sigue creyendo que el archivo está en v1: conflicto, y no se pisa
	c, m = put("## 475\n\ntres\n", v1)
	if c != 409 || m["contenido"] != "## 475\n\ndos\n" || m["version"] == v1 {
		t.Fatalf("conflicto: %d %v", c, m)
	}
	if _, _, cuerpo := get(); cuerpo != "## 475\n\ndos\n" {
		t.Fatalf("se pisó el archivo: %q", cuerpo)
	}
	// sin X-Base (versiones anteriores del sitio, o guardado forzado): se escribe
	if c, _ := put("## 475\n\ncuatro\n", ""); c != 200 {
		t.Fatalf("PUT sin base: %d", c)
	}
}
