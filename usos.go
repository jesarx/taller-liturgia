package main

// Historia de las palabras: sirve datos/usos.json.gz (lo genera tools/usos.py a partir del corpus
// GLAUx) palabra por palabra, para que el navegador no tenga que descargar el archivo entero.
//
//	GET /api/usos?l=πνεῦμα&n=πνευμα
//
// «l» es el lema tal como lo escribe el análisis o el léxico («ὁράω (εἶδον)», «ἀήρ, ἀέρος, ὁ»…) y
// «n», opcional, sus palabras griegas sin acentos separadas por comas (normG() de app.js): sirve de
// último recurso, porque la biblioteca estándar de Go no sabe quitar diacríticos.

import (
	"bytes"
	"compress/gzip"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
	"unicode"
)

type usosDatos struct {
	Fuente string                     `json:"fuente"`
	Etapas json.RawMessage            `json:"etapas"`
	Lemas  map[string]json.RawMessage `json:"lemas"`
	Alias  map[string]string          `json:"alias"`
	Norm   map[string]string          `json:"norm"`

	cabecera []byte // {"fuente":…,"etapas":…, — común a todas las respuestas
	etiqueta string // ETag: cambia cuando se regenera el archivo
}

type almacenUsos struct {
	ruta  string
	mu    sync.Mutex
	mod   time.Time
	tam   int64
	datos *usosDatos
	falla error
}

func nuevoAlmacenUsos(raiz string) *almacenUsos {
	return &almacenUsos{ruta: filepath.Join(raiz, "datos", "usos.json.gz")}
}

// obtener devuelve los datos, releyendo el archivo si cambió en el disco (tras regenerarlo o un git pull).
func (a *almacenUsos) obtener() (*usosDatos, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	st, err := os.Stat(a.ruta)
	if err != nil {
		return nil, fmt.Errorf("no hay %s: genera los datos con tools/usos.py", filepath.Join("datos", "usos.json.gz"))
	}
	if a.datos != nil && st.ModTime().Equal(a.mod) && st.Size() == a.tam {
		return a.datos, nil
	}
	if a.falla != nil && st.ModTime().Equal(a.mod) && st.Size() == a.tam {
		return nil, a.falla
	}
	a.mod, a.tam = st.ModTime(), st.Size()
	a.datos, a.falla = leerUsos(a.ruta)
	if a.falla == nil {
		a.datos.etiqueta = fmt.Sprintf(`"%x-%x"`, st.ModTime().UnixNano(), st.Size())
	}
	return a.datos, a.falla
}

func leerUsos(ruta string) (*usosDatos, error) {
	f, err := os.Open(ruta)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	gz, err := gzip.NewReader(f)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", ruta, err)
	}
	var d usosDatos
	if err := json.NewDecoder(gz).Decode(&d); err != nil {
		return nil, fmt.Errorf("%s: %w", ruta, err)
	}
	fuente, _ := json.Marshal(d.Fuente)
	d.cabecera = []byte(`{"fuente":` + string(fuente) + `,"etapas":` + string(d.Etapas) + `,`)
	return &d, nil
}

// palabrasGriegas parte «ὁράω (εἶδον)» o «ἀήρ, ἀέρος, ὁ» en sus palabras griegas.
func palabrasGriegas(s string) []string {
	return strings.FieldsFunc(s, func(r rune) bool { return !unicode.Is(unicode.Greek, r) })
}

// clave busca la entrada: el lema exacto, sus alias, cada una de sus palabras, y por fin sin acentos.
func (d *usosDatos) clave(l, n string) string {
	l = strings.TrimSpace(l)
	prueba := []string{l, strings.ToLower(l)}
	for _, w := range palabrasGriegas(l) {
		prueba = append(prueba, w, strings.ToLower(w))
	}
	for _, p := range prueba {
		if _, ok := d.Lemas[p]; ok {
			return p
		}
		if k, ok := d.Alias[p]; ok {
			return k
		}
	}
	for _, p := range strings.Split(n, ",") {
		if k, ok := d.Norm[strings.TrimSpace(p)]; ok && p != "" {
			return k
		}
	}
	return ""
}

func (t *taller) servirUsos(w http.ResponseWriter, r *http.Request) {
	d, err := t.usos.obtener()
	if err != nil {
		t.json(w, 404, map[string]any{"error": err.Error()})
		return
	}
	q := r.URL.Query()
	k := d.clave(q.Get("l"), q.Get("n"))
	var cuerpo bytes.Buffer
	cuerpo.Write(d.cabecera)
	if k == "" {
		cuerpo.WriteString(`"clave":null,"u":null}`)
	} else {
		ck, _ := json.Marshal(k)
		cuerpo.WriteString(`"clave":` + string(ck) + `,"u":`)
		cuerpo.Write(d.Lemas[k])
		cuerpo.WriteString("}")
	}
	h := w.Header()
	h.Set("Content-Type", "application/json; charset=utf-8")
	h.Set("Cache-Control", "no-cache")
	h.Set("ETag", d.etiqueta)
	h.Add("Vary", "Accept-Encoding")
	if r.Header.Get("If-None-Match") == d.etiqueta {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	if cuerpo.Len() > 1024 && strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") {
		h.Set("Content-Encoding", "gzip")
		gz := gzip.NewWriter(w)
		gz.Write(cuerpo.Bytes())
		gz.Close()
		return
	}
	w.Write(cuerpo.Bytes())
}
