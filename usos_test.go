package main

import (
	"compress/gzip"
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func escribirUsos(t *testing.T, raiz, contenido string) {
	t.Helper()
	os.MkdirAll(filepath.Join(raiz, "datos"), 0o755)
	f, err := os.Create(filepath.Join(raiz, "datos", "usos.json.gz"))
	if err != nil {
		t.Fatal(err)
	}
	gz := gzip.NewWriter(f)
	gz.Write([]byte(contenido))
	gz.Close()
	f.Close()
}

func TestUsos(t *testing.T) {
	tl, s := nuevo(t, "")
	if c := pedir(t, s, "GET", "/api/usos?l=x", "", false); c != 404 {
		t.Fatalf("sin datos: %d, quería 404", c)
	}
	escribirUsos(t, tl.raiz, `{"fuente":"GLAUx","etapas":[{"k":"nt"}],
		"lemas":{"πνεῦμα":{"total":7},"ὁράω":{"total":3}},
		"alias":{"ὁράω (εἶδον)":"ὁράω","πνευμα":"πνεῦμα"},"norm":{"οραω":"ὁράω"}}`)
	casos := map[string]string{
		"πνεῦμα": "πνεῦμα", "Πνεῦμα": "πνεῦμα", "ὁράω (εἶδον)": "ὁράω", "ἀήρ, πνεῦμα": "πνεῦμα", "nada": "",
	}
	for l, quiero := range casos {
		var v struct {
			Fuente string          `json:"fuente"`
			Clave  *string         `json:"clave"`
			U      json.RawMessage `json:"u"`
		}
		r, err := http.Get(s.URL + "/api/usos?l=" + url.QueryEscape(l))
		if err != nil {
			t.Fatal(err)
		}
		json.NewDecoder(r.Body).Decode(&v)
		r.Body.Close()
		got := ""
		if v.Clave != nil {
			got = *v.Clave
		}
		if got != quiero || v.Fuente != "GLAUx" {
			t.Errorf("%q → clave %q (fuente %q), quería %q", l, got, v.Fuente, quiero)
		}
	}
	// sin acentos, con la ayuda del navegador
	r, _ := http.Get(s.URL + "/api/usos?l=" + url.QueryEscape("ορᾶν") + "&n=xx,οραω")
	b, _ := io.ReadAll(r.Body)
	r.Body.Close()
	if !json.Valid(b) || !contiene(string(b), `"clave":"ὁράω"`) {
		t.Errorf("búsqueda sin acentos: %s", b)
	}
	// ETag y 304
	req, _ := http.NewRequest("GET", s.URL+"/api/usos?l=ὁράω", nil)
	r, _ = http.DefaultClient.Do(req)
	r.Body.Close()
	et := r.Header.Get("ETag")
	req.Header.Set("If-None-Match", et)
	if r, _ = http.DefaultClient.Do(req); r.StatusCode != 304 || et == "" {
		t.Errorf("ETag %q → %d, quería 304", et, r.StatusCode)
	}
	r.Body.Close()
	// se relee al regenerar
	time.Sleep(10 * time.Millisecond)
	escribirUsos(t, tl.raiz, `{"fuente":"GLAUx 2","etapas":[],"lemas":{"ὁράω":{"total":4}},"alias":{},"norm":{}}`)
	r, _ = http.Get(s.URL + "/api/usos?l=ὁράω")
	b, _ = io.ReadAll(r.Body)
	r.Body.Close()
	if !contiene(string(b), `"total":4`) || r.Header.Get("ETag") == et {
		t.Errorf("no releyó el archivo nuevo: %s", b)
	}
	if c := pedir(t, s, "POST", "/api/usos?l=x", "", false); c != 405 {
		t.Errorf("POST: %d, quería 405", c)
	}
}

func contiene(s, sub string) bool { return strings.Contains(s, sub) }
