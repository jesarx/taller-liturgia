/* Taller de traducción · Liturgia de Mithra y Kosmopoiia
   Sin dependencias. Los datos editables son archivos .md; los de referencia, JSON.
   Guardado: servidor (binario de Go, main.go) → carpeta del repo (File System Access) → navegador (localStorage). */
'use strict';

const ARCH = {
  trad: id => `traduccion/${id}.md`,
  capa: id => `capa-sonora/${id}.md`,
  orig: id => `original/${id}.md`,
  lexico: 'lexico.md',
  glosario: 'glosario-propio.md',
  vocab: 'vocabulario.md',
};
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const prefs = JSON.parse(localStorage.getItem('taller:prefs') || '{}');
const guardarPrefs = () => localStorage.setItem('taller:prefs', JSON.stringify(prefs));

// ------------------------------------------------------------ utilidades de texto
function norm(s) {           // griego o latín sin acentos ni mayúsculas
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/ς/g, 'σ');
}
function normG(s) { return norm(s).replace(/[^α-ω]/g, ''); }
function md2html(s) {        // markdown mínimo: *cursiva*, **negrita**, párrafos
  return s.split(/\n\s*\n/).map(p => '<p>' + mdLinea(p.trim()).replace(/\n/g, '<br>') + '</p>').join('');
}
// palabras transliteradas en mayúsculas (sin \b, que en JavaScript no reconoce Ē ni Ō como letras)
const RX_VM = /(?<![\p{L}\p{M}\p{N}])(?:[A-ZĒŌ]{2,}[’']?(?:[\s,;·]+(?=[A-ZĒŌ]{2,}))?)+/gu;
const NO_VM = /^(N|II|III|IV|VI|VII|IX|XI|XII|XIV|XVI|PGM)$/;
const RX_MUS = /\{♪\s*([^}]*)\}/g;
function mdLinea(s) { return esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>'); }

// ------------------------------------------------------------ notas al pie
// Sintaxis (la de las notas en línea de Pandoc):
//   palabra^[nota]              la nota se ancla a la palabra anterior
//   {varias palabras}^[nota]    se ancla a toda la frase; las llaves no se imprimen
// La nota admite *cursiva* y **negrita**, y puede llevar [corchetes] equilibrados.
// Internamente el texto se «tokeniza»: el ancla queda entre NA…NB y la llamada es NL k NF
// (caracteres de uso privado que nunca aparecen en la traducción).
const NA = '', NB = '', NL = '', NF = '';
const RX_LLAMADA = /(\d+)/g;
const RX_ANTES = /([\p{L}\p{M}\p{N}’'-]+)([^\p{L}\p{M}\p{N}\n-]{0,3})$/u;
function analizarNotas(s) {   // → [{ini, fin, texto, ancIni, ancFin, llaves, ancla}] con posiciones en s
  const notas = [];
  for (let i = 0; ;) {
    const k = s.indexOf('^[', i); if (k < 0) break;
    let d = 1, j = k + 2;
    for (; j < s.length && d; j++) { if (s[j] === '[') d++; else if (s[j] === ']') d--; }
    if (d) break;                                   // «^[» sin cerrar (se está escribiendo): texto normal
    const n = { ini: k, fin: j, texto: s.slice(k + 2, j - 1).trim(), ancIni: k, ancFin: k, llaves: false, ancla: '' };
    const a = s[k - 1] === '}' ? s.lastIndexOf('{', k - 2) : -1;
    if (a >= i && !/[{}]|\n\s*\n/.test(s.slice(a + 1, k - 1))) {
      n.ancIni = a; n.ancFin = k; n.llaves = !s.startsWith('{♪', a);     // {♪ …}^[…]: la nota se ancla a la marca musical
      n.ancla = n.llaves ? s.slice(a + 1, k - 1) : s.slice(a, k);
    } else {
      const m = s.slice(i, k).match(RX_ANTES);
      if (m) { n.ancFin = k - m[2].length; n.ancIni = n.ancFin - m[1].length; n.ancla = m[1]; }
    }
    notas.push(n); i = j;
  }
  return notas;
}
function tokenizarNotas(s) {  // → {texto con NA/NB/NL k NF, notas}
  const notas = analizarNotas(s); let out = '', p = 0;
  notas.forEach((n, k) => {
    if (n.ancFin > n.ancIni) {
      const ancla = n.llaves ? s.slice(n.ancIni + 1, n.ancFin - 1) : s.slice(n.ancIni, n.ancFin);
      out += s.slice(p, n.ancIni) + NA + ancla + NB + s.slice(n.ancFin, n.ini).replace(/\s+$/, '');
    } else out += s.slice(p, n.ini).replace(/[ \t]+$/, '');
    out += NL + k + NF; p = n.fin;
  });
  return { texto: out + s.slice(p), notas };
}
const sinTokens = s => s.replace(RX_LLAMADA, '').replace(/[]/g, '');
const quitarNotas = s => sinTokens(tokenizarNotas(s).texto);
function notasHtml(notas, base = 0, conAncla = false) {
  return `<ol class="notasPie" start="${base + 1}">` + notas.map((n, k) =>
    `<li data-k="${k}">${conAncla && n.ancla ? `<span class="anclaTxt">${esc(n.ancla)}</span> ` : ''}${mdLinea(n.texto) || '<span class="tenue">(nota vacía)</span>'}</li>`).join('') + '</ol>';
}

function textoAHtml(s, o = {}) {   // vista de lectura y exportación HTML. o.crudo: no interpretar notas; o.base: primer número de nota − 1
  let notas = [];
  if (!o.crudo) ({ texto: s, notas } = tokenizarNotas(s));
  o.notas = notas;
  const h = s.split(/\n\s*\n/).map(p => {
    p = p.trim(); if (!p) return '';
    if (p.startsWith('### ')) return `<h4>${esc(p.slice(4))}</h4>`;
    let h = esc(p);
    h = h.replace(RX_MUS, (_, x) => `<span class="mus">♪ ${x}</span>`);
    h = h.replace(RX_VM, m => m.trim().length > 1 && !NO_VM.test(m.trim()) ? `<span class="vmtxt">${m}</span>` : m);
    h = h.replace(/\u0001([^\u0003]*)\u0003/g, '<del>$1</del>').replace(/\u0002([^\u0003]*)\u0003/g, '<ins>$1</ins>');
    return `<p>${h}</p>`;
  }).join('');
  if (o.crudo) return h;
  return h.replace(//g, '<span class="ancla">').replace(//g, '</span>')
    .replace(RX_LLAMADA, (_, k) => `<sup class="llamada" data-k="${k}" title="${esc(notas[+k].texto.replace(/\*\*?(.+?)\*\*?/g, '$1'))}">${(o.base || 0) + +k + 1}</sup>`);
}
function vocesMagicas(s) {
  return (quitarNotas(s).replace(RX_MUS, '').replace(/^### .*$/gm, '').match(RX_VM) || []).map(x => x.trim().replace(/[,;·]$/, ''))
    .filter(x => x.length > 1 && !NO_VM.test(x));
}
function marcasMusicales(s) { return [...quitarNotas(s).matchAll(RX_MUS)].map(m => m[1].trim()); }

// resaltado del editor: una capa detrás del textarea, con el mismo texto, que colorea notas y marcas
function resaltarHtml(s) {
  const r = [];
  for (const n of analizarNotas(s)) {
    if (n.ancFin > n.ancIni) r.push([n.ancIni, n.ancFin, 'ra']);
    r.push([n.ini, n.fin, 'rn']);
  }
  for (const m of s.matchAll(RX_MUS)) r.push([m.index, m.index + m[0].length, 'rm']);
  const ev = [];
  r.forEach(([a, b, c]) => { ev.push([a, 1, b - a, `<span class="${c}">`]); ev.push([b, 0, b - a, '</span>']); });
  // en la misma posición: primero se cierra y luego se abre; se abre antes lo más largo y se cierra antes lo más corto
  ev.sort((x, y) => x[0] - y[0] || x[1] - y[1] || (x[1] ? y[2] - x[2] : x[2] - y[2]));
  let h = '', p = 0;
  for (const [pos, , , tag] of ev) { h += esc(s.slice(p, pos)) + tag; p = pos; }
  return h + esc(s.slice(p)) + '​\n';
}

// ------------------------------------------------------------ md por bloques
function parseBloques(raw) {
  const out = { cab: '', orden: [], b: {} };
  const partes = raw.split(/^## /m);
  out.cab = partes.shift();
  for (const p of partes) {
    const nl = p.indexOf('\n');
    const head = (nl < 0 ? p : p.slice(0, nl)).trim();
    const cuerpo = nl < 0 ? '' : p.slice(nl + 1);
    const m = head.match(/^(\d+)\s*(?:·\s*(.*))?$/);
    if (!m) continue;
    const n = +m[1];
    out.orden.push(n);
    out.b[n] = { estado: (m[2] || '').trim(), texto: cuerpo.replace(/^\s*\n/, '').replace(/\s+$/, '') };
  }
  return out;
}
function serBloques(doc) {
  return doc.cab.replace(/\s+$/, '') + '\n\n' + doc.orden.map(n => {
    const b = doc.b[n];
    return `## ${n}${b.estado ? ' · ' + b.estado : ''}\n\n${b.texto.trim()}\n`;
  }).join('\n');
}
function parseEntradas(raw, claveCompleta = false) {      // «## clave — glosa» + cuerpo
  // En el léxico la clave es la primera palabra del encabezado («ἀήρ, ἀέρος, ὁ» → ἀήρ); en el glosario
  // propio es el lema completo tal como viene del análisis («οὐρά, ἡ»), para que la decisión se encuentre al recargar.
  const out = { cab: '', orden: [], e: {} };
  const partes = raw.split(/^## /m);
  out.cab = partes.shift();
  for (const p of partes) {
    const nl = p.indexOf('\n');
    const head = (nl < 0 ? p : p.slice(0, nl)).trim();
    const cuerpo = (nl < 0 ? '' : p.slice(nl + 1)).trim();
    const [h, ...g] = head.split(' — ');
    let clave = claveCompleta ? h.trim() : h.split(/[,(\s]/)[0];
    for (let i = 2; out.e[clave]; i++) clave = (claveCompleta ? h.trim() : h.split(/[,(\s]/)[0]) + ' #' + i;   // dos entradas con la misma clave: no perder ninguna
    out.orden.push(clave);
    out.e[clave] = { head: h.trim(), glosa: g.join(' — ').trim(), cuerpo };
  }
  return out;
}
function serEntradas(doc) {
  return doc.cab.replace(/\s+$/, '') + '\n\n' + doc.orden.map(k => {
    const e = doc.e[k];
    return `## ${e.head}${e.glosa ? ' — ' + e.glosa : ''}\n\n${e.cuerpo.trim()}\n`;
  }).join('\n');
}

// ------------------------------------------------------------ almacenamiento
const Almacen = {
  modo: 'local', dir: null, pendientes: new Map(), timers: new Map(),
  version: new Map(), base: new Map(), enVuelo: new Set(),   // servidor: versión y contenido sobre los que se edita cada archivo
  async iniciar() {
    try {
      const r = await fetch('api/estado', { cache: 'no-store' });
      if (r.ok && (await r.json()).servidor) this.modo = 'servidor';
    } catch (e) { /* sitio estático */ }
    this.pintar();
  },
  borrador(ruta) { try { return JSON.parse(localStorage.getItem('borrador:' + ruta) || 'null'); } catch (e) { return null; } },
  async leer(ruta) {
    let texto = null;
    if (this.modo === 'carpeta') texto = await this.leerCarpeta(ruta);
    if (texto === null) {
      const r = await fetch(ruta + '?v=' + Date.now(), { cache: 'no-store' });
      texto = r.ok ? await r.text() : '';
      const v = r.headers.get('X-Version');
      if (this.modo === 'servidor' && v) { this.version.set(ruta, v); this.base.set(ruta, texto); }
    }
    const b = this.borrador(ruta);
    if (b && b.pendiente) {        // cambios que no llegaron a guardarse
      if (this.modo === 'local' || b.texto !== texto) {
        // si el borrador recuerda sobre qué versión se escribió, al guardarlo el servidor avisará
        // si el archivo cambió después, y se combinará bloque por bloque en vez de pisarlo
        if (this.modo === 'servidor' && b.version) { this.version.set(ruta, b.version); this.base.set(ruta, b.base ?? ''); }
        const d = docDe(ruta);
        this.programar(ruta, () => d && d.get() ? d.ser(d.get()) : b.texto, 50);
        return b.texto;
      }
    }
    if (b && this.modo === 'local') return b.texto;
    return texto;
  },
  programar(ruta, generar, ms = 900) {
    this.pendientes.set(ruta, generar);
    clearTimeout(this.timers.get(ruta));
    this.timers.set(ruta, setTimeout(() => this.escribir(ruta), ms));
    this.pintar('guardando');
  },
  async todo() { for (const r of [...this.pendientes.keys()]) await this.escribir(r); },
  async escribir(ruta) {
    if (this.enVuelo.has(ruta)) {   // una escritura a la vez por archivo, para que no lleguen en desorden
      clearTimeout(this.timers.get(ruta)); this.timers.set(ruta, setTimeout(() => this.escribir(ruta), 300)); return;
    }
    const gen = this.pendientes.get(ruta); if (!gen) return;
    this.pendientes.delete(ruta);
    const texto = gen();
    const v = this.modo === 'servidor' ? this.version.get(ruta) : undefined;
    try {
      localStorage.setItem('borrador:' + ruta, JSON.stringify({ texto, pendiente: this.modo !== 'local', t: Date.now(), version: v, base: v ? this.base.get(ruta) : undefined }));
    } catch (e) { console.warn('No pude guardar el borrador en el navegador', e); }
    this.enVuelo.add(ruta);
    try {
      if (this.modo === 'servidor') {
        const h = { 'Content-Type': 'text/markdown; charset=utf-8' };
        if (v) h['X-Base'] = v;
        const r = await fetch('api/archivo?ruta=' + encodeURIComponent(ruta), { method: 'PUT', body: texto, headers: h });
        if (r.status === 409) { const j = await r.json(); this.combinar(ruta, j.contenido, j.version); return; }
        if (!r.ok) throw new Error(r.status + ' ' + (await r.text()));
        const j = await r.json().catch(() => ({}));
        if (j.version) { this.version.set(ruta, j.version); this.base.set(ruta, texto); }
        if (!this.pendientes.has(ruta)) localStorage.removeItem('borrador:' + ruta);
      } else if (this.modo === 'carpeta') {
        await this.escribirCarpeta(ruta, texto);
        if (!this.pendientes.has(ruta)) localStorage.removeItem('borrador:' + ruta);
      }
      this.pintar(this.pendientes.size ? 'guardando' : undefined);
    } catch (e) {
      console.error(e);
      this.pintar('error', e.message);
      this.programar(ruta, this.pendientes.get(ruta) || (() => texto), 8000);   // reintento, sin pisar lo que se escribió mientras tanto
    } finally { this.enVuelo.delete(ruta); }
  },
  // El archivo cambió en el servidor desde que lo leímos (otra pestaña u otro dispositivo):
  // combinar bloque por bloque (o entrada por entrada) lo de allá con lo de aquí, y volver a guardar.
  combinar(ruta, otro, version) {
    const d = docDe(ruta), base = this.base.get(ruta) ?? '';
    this.version.set(ruta, version); this.base.set(ruta, otro);
    if (!d || !d.get()) { this.programar(ruta, () => otro, 10); return; }
    const { doc, conflictos, deOtro } = fusionar(d.parse(base), d.get(), d.parse(otro), d.bloques);
    d.set(doc);
    refrescarTrasFusion(d, deOtro);
    if (conflictos.length) avisar(`${ruta} cambió en otro lado mientras editabas. Combiné los cambios; en ${conflictos.join(', ')} había cambios en los dos lados y se quedó tu versión (la otra queda en el historial de git).`, 9000);
    else avisar(`${ruta} cambió en otra pestaña o dispositivo: combiné esos cambios con los tuyos.`);
    this.programar(ruta, () => d.ser(d.get()), 10);
  },
  async conectarCarpeta() {
    if (!window.showDirectoryPicker) { avisar('Tu navegador no permite escribir en carpetas. Usa Chromium/Chrome, o el servidor del taller (go run .).'); return false; }
    try {
      this.dir = await window.showDirectoryPicker({ mode: 'readwrite' });
      await this.dir.getFileHandle('index.html');           // comprobar que es el repo
    } catch (e) { avisar('Elige la carpeta raíz del repo (la que contiene index.html).'); this.dir = null; return false; }
    this.modo = 'carpeta'; this.pintar(); return true;
  },
  async manejador(ruta, crear) {
    const partes = ruta.split('/'); let d = this.dir;
    for (const p of partes.slice(0, -1)) d = await d.getDirectoryHandle(p, { create: crear });
    return d.getFileHandle(partes.at(-1), { create: crear });
  },
  async leerCarpeta(ruta) { try { return await (await (await this.manejador(ruta, false)).getFile()).text(); } catch (e) { return null; } },
  async escribirCarpeta(ruta, texto) {
    const w = await (await this.manejador(ruta, true)).createWritable(); await w.write(texto); await w.close();
  },
  pintar(estado, msg) {
    const el = $('#estadoGuardado');
    const donde = { servidor: 'servidor', carpeta: 'carpeta del repo', local: 'este navegador' }[this.modo];
    el.className = 'estado ' + (estado === 'error' ? 'error' : this.modo === 'local' ? 'local' : 'ok');
    if (estado === 'guardando') el.textContent = 'guardando…';
    else if (estado === 'error') el.textContent = 'sin guardar · reintentando';
    else el.textContent = `guardado en ${donde} · ${new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}`;
    el.title = this.modo === 'local'
      ? 'Los cambios sólo están en este navegador. Usa «⋯ → Conectar la carpeta del repo», el servidor del taller (go run .) o descarga un respaldo.'
      : (msg || 'Los cambios se escriben en los archivos .md');
  },
};

// qué documento en memoria corresponde a cada archivo editable
function docDe(ruta) {
  for (const t of E.textos) {
    if (ruta === ARCH.trad(t.id)) return { parse: parseBloques, ser: serBloques, get: () => E.trad[t.id], set: d => { E.trad[t.id] = d; }, bloques: true, tipo: 'trad', id: t.id };
    if (ruta === ARCH.capa(t.id)) return { parse: parseBloques, ser: serBloques, get: () => E.capa[t.id], set: d => { E.capa[t.id] = d; }, bloques: true, tipo: 'capa', id: t.id };
  }
  if (ruta === ARCH.lexico) return { parse: r => parseEntradas(r), ser: serEntradas, get: () => E.lexico, set: d => { E.lexico = d; E.aliasLex = null; }, tipo: 'lexico' };
  if (ruta === ARCH.glosario) return { parse: r => parseEntradas(r, true), ser: serEntradas, get: () => E.glosario, set: d => { E.glosario = d; }, tipo: 'glosario' };
  if (ruta === ARCH.vocab) return { parse: r => parseEntradas(r, true), ser: serEntradas, get: () => E.vocab, set: d => { E.vocab = d; }, tipo: 'vocab' };
  return null;
}
// combinación a tres bandas: base (lo que leímos), mio (lo de esta pestaña), otro (lo que hay ahora en el servidor)
function fusionar(base, mio, otro, numerico) {
  const col = numerico ? 'b' : 'e', J = x => x === undefined ? '∅' : JSON.stringify(x);
  const elegir = (b, m, o) => J(m) === J(o) || J(o) === J(b) ? 'm' : J(m) === J(b) ? 'o' : 'choque';
  const out = { cab: elegir(base.cab, mio.cab, otro.cab) === 'o' ? otro.cab : mio.cab, orden: [], [col]: {} };
  const conflictos = [], deOtro = [];
  const claves = [...new Set([...otro.orden, ...mio.orden])];
  if (numerico) claves.sort((a, b) => a - b);
  for (const k of claves) {
    const q = elegir(base[col][k], mio[col][k], otro[col][k]);
    if (q === 'choque') conflictos.push(k);
    if (q === 'o') deOtro.push(k);
    const v = q === 'o' ? otro[col][k] : mio[col][k];
    if (v !== undefined) { out.orden.push(k); out[col][k] = v; }
  }
  return { doc: out, conflictos, deOtro };
}

// ------------------------------------------------------------ estado
const E = {
  textos: [], analisis: {}, trad: {}, capa: {}, orig: {}, lexico: null, glosario: null, vocab: null,
  actual: prefs.texto || 'liturgia', sel: null, indiceLema: new Map(), indiceForma: new Map(),
};
const texto = id => E.textos.find(t => t.id === (id || E.actual));
const siguienteN = (t, n) => { const ns = t.bloques.map(b => b.n); const i = ns.indexOf(n); return i < ns.length - 1 ? ns[i + 1] - 1 : n + 4; };

async function cargar() {
  await Almacen.iniciar();
  const [tx, an] = await Promise.all([fetch('datos/textos.json').then(r => r.json()), fetch('datos/analisis.json').then(r => r.json())]);
  E.textos = tx.textos; E.analisis = an;
  for (const t of E.textos) {
    const [a, b, c] = await Promise.all([Almacen.leer(ARCH.trad(t.id)), Almacen.leer(ARCH.capa(t.id)), fetch(ARCH.orig(t.id)).then(r => r.text())]);
    E.trad[t.id] = parseBloques(a); E.capa[t.id] = parseBloques(b); E.orig[t.id] = parseBloques(c);
  }
  E.lexico = parseEntradas(await Almacen.leer(ARCH.lexico));
  let g = await Almacen.leer(ARCH.glosario);
  if (!g.trim() || g.trim().startsWith('<')) g = '# Glosario propio\n\n<!-- Tus decisiones de traducción por lema: «## lema» y debajo el texto. -->\n';
  E.glosario = parseEntradas(g, true);
  let v = await Almacen.leer(ARCH.vocab);
  if (!v.trim() || v.trim().startsWith('<')) v = '# Mi vocabulario\n\n<!-- Palabras que estoy aprendiendo. Las escribe el botón «☆ a mi vocabulario» y el repaso de «Estudiar»:\n     caja (1–6) y fecha del próximo repaso, forma y lugar del ejemplo. Debajo de esas líneas puedes escribir tus notas. -->\n';
  E.vocab = parseEntradas(v, true);
  indexar();
  montarControles();
  Aprender.iniciar();
  pintarTexto();
  irAHash();
  window.addEventListener('hashchange', irAHash);
}
function irAHash() {     // #liturgia-612, #kosmopoiia-150 o, como antes, #612
  const m = decodeURIComponent(location.hash.slice(1)).match(/^(?:([a-z]+)-)?(\d+)$/);
  if (!m) return;
  if (m[1] && texto(m[1]) && m[1] !== E.actual) { E.actual = m[1]; $('#selTexto').value = m[1]; pintarTexto(); }
  if (m[1]) irA(+m[2]); else irALinea(+m[2]);
}

function indexar() {   // lema → apariciones; forma normalizada → fila (respaldo para palabras sin análisis)
  for (const t of E.textos) {
    const filas = E.analisis[t.id] || [];
    for (const b of t.bloques) b.griego.forEach(lin => lin.forEach(([tok, w]) => {
      if (w === null) return;
      const f = filas[w]; if (!f) return;
      const k = f.lemma;
      if (!E.indiceLema.has(k)) E.indiceLema.set(k, []);
      E.indiceLema.get(k).push({ t: t.id, n: b.n, tok, w });
      const nf = normG(tok); if (nf && !E.indiceForma.has(nf)) E.indiceForma.set(nf, { t: t.id, w });
    }));
  }
}

// ------------------------------------------------------------ pintar
function montarControles() {
  const sel = $('#selTexto');
  sel.innerHTML = E.textos.map(t => `<option value="${t.id}">${esc(t.titulo)}</option>`).join('');
  sel.value = E.actual;
  sel.onchange = () => { E.actual = sel.value; prefs.texto = sel.value; guardarPrefs(); cerrarInspector(); pintarTexto(); scrollTo(0, 0); };
  $('#selSeccion').onchange = e => { irA(+e.target.value); e.target.selectedIndex = 0; };
  $('#irLinea').onkeydown = e => { if (e.key === 'Enter') { irALinea(+e.target.value); e.target.value = ''; } };
  $('#buscar').oninput = () => buscar($('#buscar').value);
  $('#buscar').onkeydown = e => { if (e.key === 'Enter') siguienteCoincidencia(e.shiftKey ? -1 : 1); if (e.key === 'Escape') { e.target.value = ''; buscar(''); } };
  $('#bInterlineal').onclick = () => conmutar('interlineal', '#bInterlineal');
  $('#bLectura').onclick = () => { conmutar('modoLectura', '#bLectura'); pintarLecturas(); };
  $('#bLexico').onclick = abrirLexico;
  $('#bExportar').onclick = () => $('#dlgExportar').showModal();
  $('#bMenu').onclick = e => { e.stopPropagation(); $('#menu').hidden = !$('#menu').hidden; };
  document.addEventListener('click', e => { if (!e.target.closest('#menu')) $('#menu').hidden = true; });
  $$('#menu button').forEach(b => b.onclick = () => accionMenu(b.dataset.acc));
  $$('#dlgExportar [data-exp]').forEach(b => b.onclick = () => exportar(b.dataset.exp));
  $('#cerrarInspector').onclick = cerrarInspector;
  $('#buscarLexico').oninput = pintarLexico; $('#soloPropio').onchange = pintarLexico;
  for (const [cl, bt] of [['interlineal', '#bInterlineal'], ['modoLectura', '#bLectura']]) if (prefs[cl]) { document.body.classList.add(cl); $(bt).classList.add('activo'); }
  if (prefs.tema) document.body.classList.add(prefs.tema);
  if (prefs.letra) document.documentElement.style.setProperty('--t', prefs.letra + 'px');
  document.addEventListener('keydown', teclas);
  window.addEventListener('beforeunload', e => { if (Almacen.pendientes.size) { Almacen.todo(); e.preventDefault(); e.returnValue = ''; } });
}
function conmutar(cl, bt) {
  const on = document.body.classList.toggle(cl); $(bt).classList.toggle('activo', on); prefs[cl] = on; guardarPrefs();
}

function pintarTexto() {
  const t = texto();
  $('#subtitulo').textContent = t.sub;
  const filas = E.analisis[t.id] || [];
  const tr = E.trad[t.id], capa = E.capa[t.id];
  const secciones = [];
  let html = '';
  for (const b of t.bloques) {
    const tb = tr.b[b.n] || (tr.b[b.n] = { estado: '', texto: '' }) ;
    if (!tr.orden.includes(b.n)) { tr.orden.push(b.n); tr.orden.sort((x, y) => x - y); }
    const titulo = b.sec || (tb.texto.match(/^### (.+)$/m) || [])[1];
    if (b.sec) html += `<h2 class="seccion">${esc(b.sec)}</h2>`;
    if (titulo) secciones.push([b.n, titulo]);
    const gr = b.griego.map(lin => '<span class="lin">' + lin.map(([tok, w]) => {
      if (!/[Ͱ-Ͽἀ-῿]/.test(tok)) return esc(tok);
      if (w === null) return `<span class="w sinA" data-f="${esc(tok)}">${esc(tok)}</span>`;
      const f = filas[w] || {};
      const cls = ['w', /vox magica/.test(f.an) ? 'vm' : '', f.lex ? 'con' : ''].join(' ');
      return `<span class="${cls}" data-w="${w}" data-gl="${esc((f.gl || '').slice(0, 40))}">${esc(tok)}</span>`;
    }).join('') + '</span>').join('');
    const nCapa = ((capa.b[b.n] || {}).texto || '').split('\n').filter(l => l.trim().startsWith('-')).length;
    const est = tb.estado;
    html += `<section class="bloque" id="b${b.n}" data-n="${b.n}">
      <div class="cab"><span class="num" title="Copiar enlace a este bloque">${b.n}–${siguienteN(t, b.n)}</span><span class="esp"></span>
        <button class="estadoB ${est.replace(' ', '-')}" title="Estado: ${est || 'sin revisar'} (clic para cambiar)">${est === 'revisado' ? '●' : est === 'en curso' ? '◐' : '○'}</button>
        <button class="bNota" title="Nota al pie en la palabra seleccionada o junto al cursor (Alt+N)">nota¹</button>
        <button class="bMus" title="Insertar marca musical {♪ } (Alt+M)">♪</button></div>
      <div class="griego" lang="grc">${gr}</div>
      <div class="editor"><div class="resalte" aria-hidden="true"></div><textarea class="trad" lang="es" spellcheck="true" rows="2">${esc(tb.texto)}</textarea></div>
      <ol class="notasEd" hidden></ol>
      <div class="lectura"></div>
      <div class="pestanas">
        <button data-p="capa" ${nCapa ? '' : 'class="vacio"'}>capa sonora${nCapa ? ' · ' + nCapa : ''}</button>
        <button data-p="notas" title="Notas filológicas de la edición de trabajo">notas de la edición · ${b.notas.length}</button>
        <button data-p="orig">original</button>
      </div>
      <div class="paneles"></div>
    </section>`;
  }
  $('#bloques').innerHTML = html;
  $('#selSeccion').innerHTML = '<option>Ir a sección…</option>' + secciones.map(([n, s]) => `<option value="${n}">${esc(s)}</option>`).join('');
  $$('.trad').forEach(refrescarEditor);
  document.body.classList.add('conResalte');   // el texto del editor se pinta en la capa de resaltado
  $('#bloques').onclick = clicBloques;
  $('#bloques').oninput = e => { if (e.target.classList.contains('trad')) editarTraduccion(e.target); if (e.target.classList.contains('editCapa')) editarCapa(e.target); };
  progreso();
  if (document.body.classList.contains('modoLectura')) pintarLecturas();
  if ($('#buscar').value) buscar($('#buscar').value);
}
function ajustar(ta) { ta.style.height = 'auto'; ta.style.height = (ta.scrollHeight + 2) + 'px'; }
// después de cualquier cambio en el texto de un bloque: altura, capa de resaltado y lista de notas al pie
function refrescarEditor(ta) {
  ajustar(ta);
  const ed = ta.parentElement, s = ta.closest('.bloque');
  $('.resalte', ed).innerHTML = resaltarHtml(ta.value);
  const notas = analizarNotas(ta.value), ol = $('.notasEd', s);
  ol.hidden = !notas.length;
  ol.innerHTML = notas.map((n, k) => `<li data-ini="${n.ini + 2}" data-fin="${n.fin - 1}" title="Clic para editar la nota en el texto">
    <span class="numN">${k + 1}</span>${n.ancla ? `<span class="anclaTxt">${esc(n.ancla)}</span>` : '<span class="tenue">(sin palabra)</span>'}
    <span class="txtN">${mdLinea(n.texto) || '<span class="tenue">escribe la nota entre ^[ y ]</span>'}</span></li>`).join('');
}
function pintarLecturas() {
  $$('.bloque').forEach(s => {
    const o = {}, h = textoAHtml($('.trad', s).value, o);
    $('.lectura', s).innerHTML = h + (o.notas.length ? notasHtml(o.notas, 0, true) : '');
  });
}
function pintarEstado(bt, est) {
  bt.className = 'estadoB ' + est.replace(' ', '-'); bt.textContent = est === 'revisado' ? '●' : est === 'en curso' ? '◐' : '○';
  bt.title = `Estado: ${est || 'sin revisar'} (clic para cambiar)`;
}
// tras combinar con cambios hechos en otro lado: actualizar en pantalla lo que vino de allá
function refrescarTrasFusion(d, claves) {
  if (d.id && d.id === E.actual && claves.length) {
    for (const n of claves) {
      const s = $('#b' + n); if (!s) continue;
      if (d.tipo === 'trad') {
        const b = E.trad[d.id].b[n] || { estado: '', texto: '' };
        const ta = $('.trad', s); if (ta.value !== b.texto) { ta.value = b.texto; refrescarEditor(ta); }
        pintarEstado($('.estadoB', s), b.estado);
      } else {
        const ta = $('.editCapa', s); if (ta) ta.value = (E.capa[d.id].b[n] || {}).texto || '';
      }
    }
    progreso();
    if (document.body.classList.contains('modoLectura')) pintarLecturas();
  }
}
function progreso() {
  const t = texto(), tr = E.trad[t.id];
  const rev = t.bloques.filter(b => (tr.b[b.n] || {}).estado === 'revisado').length;
  $('#progreso span').style.width = (100 * rev / t.bloques.length) + '%';
  $('#progreso').title = `${rev} de ${t.bloques.length} bloques revisados`;
}

// ------------------------------------------------------------ edición
function editarTraduccion(ta) {
  refrescarEditor(ta);
  const n = +ta.closest('.bloque').dataset.n, id = E.actual;
  E.trad[id].b[n].texto = ta.value;
  Almacen.programar(ARCH.trad(id), () => serBloques(E.trad[id]));
}
function editarCapa(ta) {
  const n = +ta.closest('.bloque').dataset.n, id = E.actual;
  const c = E.capa[id];
  if (!c.b[n]) { c.b[n] = { estado: '', texto: '' }; c.orden.push(n); c.orden.sort((a, b) => a - b); }
  c.b[n].texto = ta.value;
  Almacen.programar(ARCH.capa(id), () => serBloques(E.capa[id]));
}
function insertarMusica(ta) {
  const i = ta.selectionStart, j = ta.selectionEnd, sel = ta.value.slice(i, j);
  ta.setRangeText(`{♪ ${sel}}`, i, j, 'end');
  if (!sel) ta.selectionStart = ta.selectionEnd = i + 3;
  ta.focus(); editarTraduccion(ta);
}
// Nota al pie: con una palabra seleccionada → palabra^[…]; con varias → {varias palabras}^[…];
// sin selección → al final de la palabra donde está el cursor. El cursor queda dentro de la nota.
function insertarNota(ta) {
  const v = ta.value; let i = ta.selectionStart, j = ta.selectionEnd;
  while (j > i && /\s/.test(v[j - 1])) j--;
  while (i < j && /\s/.test(v[i])) i++;
  const sel = v.slice(i, j);
  if (!sel) { while (j < v.length && /[\p{L}\p{M}\p{N}’'-]/u.test(v[j])) j++; i = j; }
  const ins = /\s/.test(sel) ? `{${sel}}^[]` : `${sel}^[]`;
  ta.setRangeText(ins, i, j, 'end');
  ta.selectionStart = ta.selectionEnd = i + ins.length - 1;
  ta.focus(); editarTraduccion(ta);
  if (document.body.classList.contains('modoLectura')) avisar('La nota se escribe en el modo de edición: desactiva «Lectura».');
}

function clicBloques(e) {
  const w = e.target.closest('.w');
  if (w) return inspeccionar(w);
  const s = e.target.closest('.bloque'); if (!s) return;
  const n = +s.dataset.n, id = E.actual;
  if (e.target.closest('.estadoB')) {
    const b = E.trad[id].b[n];
    b.estado = { '': 'en curso', 'en curso': 'revisado', 'revisado': '' }[b.estado] ?? '';
    pintarEstado(e.target.closest('.estadoB'), b.estado);
    Almacen.programar(ARCH.trad(id), () => serBloques(E.trad[id])); progreso(); return;
  }
  if (e.target.closest('.bMus')) return insertarMusica($('.trad', s));
  if (e.target.closest('.bNota')) return insertarNota($('.trad', s));
  const li = e.target.closest('.notasEd li');
  if (li) { const ta = $('.trad', s); ta.focus(); ta.setSelectionRange(+li.dataset.ini, +li.dataset.fin); return; }
  const ll = e.target.closest('.lectura .llamada');
  if (ll) { const x = $(`.lectura .notasPie li[data-k="${ll.dataset.k}"]`, s); if (x) { x.classList.remove('destelloN'); void x.offsetWidth; x.classList.add('destelloN'); } return; }
  if (e.target.closest('.num')) { history.replaceState(null, '', `#${id}-${n}`); navigator.clipboard?.writeText(location.href); avisar(`Enlace copiado: #${id}-${n}`); return; }
  const p = e.target.closest('[data-p]');
  if (p) return alternarPanel(s, p.dataset.p, p);
}
function alternarPanel(s, cual, boton) {
  const cont = $('.paneles', s), n = +s.dataset.n, id = E.actual;
  const ya = $(`.panel[data-p="${cual}"]`, cont);
  if (ya) { ya.remove(); boton?.classList.remove('activo'); return; }
  boton?.classList.add('activo');
  const b = texto().bloques.find(x => x.n === n);
  let h = '';
  if (cual === 'notas') h = `<div class="panel notas" data-p="notas">${b.notas.length ? b.notas.map(md2html).join('<hr>') : '<p class="tenue">Sin notas en este bloque.</p>'}</div>`;
  if (cual === 'capa') {
    const v = (E.capa[id].b[n] || {}).texto || '';
    h = `<div class="panel sonido" data-p="capa"><textarea class="editCapa" rows="${Math.max(3, v.split('\n').length + 1)}" placeholder="- SON ${n} · descripción">${esc(v)}</textarea>
      <div class="ayudita">Una línea por acontecimiento: <code>- TIPO línea · descripción</code>. Tipos: VM, VOC, SON, RESP, GESTO, ESCUCHA, VOZ, SIL, RISA, ESCR (o los tuyos).</div></div>`;
  }
  if (cual === 'orig') {
    const o = (E.orig[id].b[n] || {}).texto || '', a = E.trad[id].b[n].texto;
    h = `<div class="panel dif" data-p="orig">${o === a ? '<p class="tenue">Sin cambios respecto a la edición de trabajo.</p>' : ''}${textoAHtml(diferencias(o, a), { crudo: true })}
      ${o !== a ? '<p><button class="restaurar">Volver al original</button></p>' : ''}</div>`;
  }
  cont.insertAdjacentHTML('beforeend', h);
  const r = $('.restaurar', cont);
  if (r) r.onclick = () => { if (!confirm('¿Reemplazar tu versión de este bloque por la original? (Se pierden también sus notas al pie.)')) return; const ta = $('.trad', s); ta.value = (E.orig[id].b[n] || {}).texto || ''; editarTraduccion(ta); alternarPanel(s, 'orig', boton); };
}
function diferencias(a, b) {     // diff por palabras (LCS), con marcas que textoAHtml respeta
  const A = a.split(/(\s+)/), B = b.split(/(\s+)/);
  if (A.length * B.length > 4e6) return b;
  const m = A.length, n = B.length, L = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  let i = 0, j = 0, out = '';
  const D = '\u0001', I = '\u0002', F = '\u0003';
  while (i < m && j < n) {
    if (A[i] === B[j]) { out += B[j]; i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) out += D + A[i++] + F; else out += I + B[j++] + F;
  }
  while (i < m) out += D + A[i++] + F; while (j < n) out += I + B[j++] + F;
  return out;
}
// ------------------------------------------------------------ inspector
// Lo que revela el análisis (lema, glosa, léxico, traducciones) va en .rv: en «modo estudio» se oculta hasta pedirlo.
function inspeccionar(span) {
  $$('.w.sel').forEach(x => x.classList.remove('sel'));
  span.classList.add('sel');
  const t = texto(), filas = E.analisis[t.id] || [];
  const w = span.dataset.w !== undefined ? +span.dataset.w : null;
  let f = w !== null ? filas[w] : null, prestado = false;
  if (!f) {
    const k = normG(span.dataset.f || span.textContent), r = E.indiceForma.get(k);
    if (r) { f = E.analisis[r.t][r.w]; prestado = true; }
  }
  const forma = span.textContent.replace(/[.,·;:’‘«»()\[\]]/g, '');
  const n = +span.closest('.bloque').dataset.n;
  let h = `<h2 lang="grc">${esc(forma)}</h2><div class="tenue">${esc(t.titulo)}, bloque ${n}</div>`;
  const vm = f && /vox magica/.test(f.an);
  if (!vm) h += Aprender.barra(f, forma, { t: t.id, n, w });
  if (!f) {
    h += `<p class="tenue">Esta palabra no tiene análisis palabra por palabra.</p>`;
    h += Aprender.seccion(null, forma);
    const lx = buscarLexicoPorForma(forma);
    if (lx) h += entradaLexicoHtml(lx);
    h += enlacesHtml(forma, forma);
  } else {
    let rv = `<p class="lema" lang="grc"><b>${esc(f.lemma)}</b></p><p class="analisis">${esc(f.an)}</p><p class="glosa">${esc(f.gl)}</p>`;
    if (prestado) rv += `<p class="tenue"><small>Análisis tomado de otra aparición de la misma forma.</small></p>`;
    if (vm) {
      const s = f.form.replace(/[«»‘’\[\]<>.]/g, '');
      rv += `<p><span class="chip">${normG(s).length} letras</span><span class="chip">≈ ${silabas(s)} sílabas</span></p>`;
    }
    h += `<div class="rv">${rv}</div>`;
    const lx = lexDe(f.lemma);
    if (!vm) h += Aprender.seccion(f, forma, lx ? lx.head : '');
    let rv2 = lx ? entradaLexicoHtml(lx) : (vm ? '' : historiaHtml(f.lemma));
    const g = E.glosario.e[f.lemma];
    rv2 += `<h3>Mi decisión para ${esc(f.lemma)}</h3>
      <textarea id="decision" placeholder="Cómo lo traduces y por qué (se guarda en glosario-propio.md)">${esc(g ? g.cuerpo : '')}</textarea>`;
    const ap = E.indiceLema.get(f.lemma) || [];
    rv2 += `<h3>Apariciones de ${esc(f.lemma)} · ${ap.length}</h3><ul class="conc">` + ap.slice(0, 200).map(a => {
      const tx = E.trad[a.t].b[a.n]; const tt = texto(a.t);
      return `<li data-t="${a.t}" data-n="${a.n}" data-w="${a.w}"><span class="l">${tt.id === 'kosmopoiia' ? 'XIII.' : ''}${a.n}</span><span><span lang="grc">${esc(a.tok)}</span> <span class="es">${esc(quitarNotas(tx ? tx.texto : '').replace(/^### .*$/gm, '').trim().slice(0, 90))}…</span></span></li>`;
    }).join('') + '</ul>';
    h += `<div class="rv">${rv2}</div>` + enlacesHtml(f.lemma, forma);
  }
  const cuerpo = $('#inspectorCuerpo');
  cuerpo.innerHTML = h; cuerpo.scrollTop = 0; $('#inspector').scrollTop = 0;
  $('#inspector').hidden = false; document.body.classList.add('conInspector');
  Aprender.montar(cuerpo);
  Historia.pintar(cuerpo);
  const d = $('#decision');
  if (d) d.oninput = () => guardarDecision(f.lemma, d.value);
  $$('#inspector .conc li').forEach(li => li.onclick = () => irAPalabra(li.dataset.t, +li.dataset.n, +li.dataset.w, false));
  const ed = $('#editarLexico');
  if (ed) ed.onclick = () => editarEntradaLexico(ed.dataset.k);
}
// va a una palabra concreta (texto, bloque, índice de palabra); la selecciona y, si se pide, la inspecciona
function irAPalabra(tid, n, w, inspeccionarla) {
  if (tid !== E.actual) { E.actual = tid; $('#selTexto').value = tid; pintarTexto(); }
  irA(n);
  const span = $(`#b${n} .w[data-w="${w}"]`);
  if (!span) return;
  if (inspeccionarla) inspeccionar(span);
  else { $$('.w.sel').forEach(x => x.classList.remove('sel')); span.classList.add('sel'); }
}
function lexDe(lema) {          // entrada del léxico para un lema (acepta variantes y entradas múltiples)
  if (E.lexico.e[lema]) return E.lexico.e[lema];
  if (!E.aliasLex) {
    E.aliasLex = new Map();
    // cada forma griega del encabezado es un alias («ἀήρ, ἀέρος, ὁ» → ἀήρ, ἀέρος), salvo el artículo que indica el género
    const ART = new Set(['ο', 'η', 'το', 'οι', 'αι', 'τα', 'του', 'τησ']);
    for (const k of E.lexico.orden) for (const w of (E.lexico.e[k].head.match(/[\u0370-\u03ff\u1f00-\u1fff]+/g) || [])) {
      const nw = normG(w);
      if (nw && (!ART.has(nw) || nw === normG(k)) && !E.aliasLex.has(nw)) E.aliasLex.set(nw, k);
    }
  }
  for (const w of (lema.match(/[\u0370-\u03ff\u1f00-\u1fff]+/g) || [])) { const k = E.aliasLex.get(normG(w)); if (k) return E.lexico.e[k]; }
  return null;
}
function buscarLexicoPorForma(forma) {
  return lexDe(forma);
}
function entradaLexicoHtml(lx) {
  const k = E.lexico.orden.find(x => E.lexico.e[x] === lx);
  return `<h3>Léxico</h3><div class="lex"><p><b lang="grc">${esc(lx.head)}</b> — <i>${esc(lx.glosa)}</i></p>${md2html(lx.cuerpo)}
    <p><button id="editarLexico" data-k="${esc(k)}">Editar la entrada</button></p></div>` + historiaHtml(k);
}
// la historia de la palabra en el griego antiguo (historia.js; los datos los sirve el servidor)
function historiaHtml(lema) {
  const abierta = (prefs.aprender || {}).historia ?? true;
  return `<details class="apr" data-k="historia"${abierta ? ' open' : ''}><summary>Historia de la palabra: de Homero a Plotino</summary>
      <div class="cuerpoApr">${Historia.caja(lema)}</div></details>`;
}
function enlacesHtml(lema, forma) {
  const u = encodeURIComponent;
  return `<h3>Consultar fuera</h3><p class="enlaces">
    <a href="https://logeion.uchicago.edu/${u(lema)}" target="_blank" rel="noopener">Logeion (LSJ, etc.)</a>
    <a href="https://www.perseus.tufts.edu/hopper/morph?l=${u(forma)}&la=greek" target="_blank" rel="noopener">Perseus (morfología)</a>
    <a href="https://en.wiktionary.org/wiki/${u(lema)}" target="_blank" rel="noopener">Wiktionary</a></p>`;
}
function editarEntradaLexico(k) {
  const lx = E.lexico.e[k]; if (!lx) return;
  const cont = $('#inspector .lex');
  cont.innerHTML = `<p><b lang="grc">${esc(lx.head)}</b></p>
    <input id="lxGlosa" type="text" value="${esc(lx.glosa)}" style="width:100%">
    <textarea id="lxCuerpo" rows="10">${esc(lx.cuerpo)}</textarea><p class="ayudita tenue">Se guarda en lexico.md al escribir.</p>`;
  const save = () => { lx.glosa = $('#lxGlosa').value; lx.cuerpo = $('#lxCuerpo').value; Almacen.programar(ARCH.lexico, () => serEntradas(E.lexico)); };
  $('#lxGlosa').oninput = save; $('#lxCuerpo').oninput = save;
}
function guardarDecision(lema, v) {
  const g = E.glosario;
  if (!g.e[lema]) { g.e[lema] = { head: lema, glosa: '', cuerpo: '' }; g.orden.push(lema); }
  g.e[lema].cuerpo = v;
  if (!v.trim()) { delete g.e[lema]; g.orden = g.orden.filter(x => x !== lema); }
  Almacen.programar(ARCH.glosario, () => serEntradas(E.glosario));
}
function cerrarInspector() { $('#inspector').hidden = true; document.body.classList.remove('conInspector'); $$('.w.sel').forEach(x => x.classList.remove('sel')); }
function silabas(s) {
  const V = 'αεηιουω', DI = ['αι', 'ει', 'οι', 'υι', 'αυ', 'ευ', 'ου'];
  let n = 0;
  for (const w0 of s.split(/\s+/)) {
    const w = w0.normalize('NFD').replace(/[̀-̇̉-ͯ]/g, '').toLowerCase();
    const seq = [];
    for (const c of w) { if (c === '̈' && seq.length) seq.at(-1)[1] = true; else if (/[α-ως]/.test(c)) seq.push([c, false]); }
    if (!seq.length) continue;
    if (seq.every(([c]) => V.includes(c))) { n += seq.length; continue; }
    for (let i = 0; i < seq.length; i++) {
      if (V.includes(seq[i][0])) { n++; if (i + 1 < seq.length && DI.includes(seq[i][0] + seq[i + 1][0]) && !seq[i + 1][1]) i++; }
    }
  }
  return n;
}

// ------------------------------------------------------------ navegación y búsqueda
function irA(n) {
  const t = texto(); const ns = t.bloques.map(b => b.n);
  const k = ns.filter(x => x <= n).at(-1) ?? ns[0];
  const s = $('#b' + k); if (!s) return;
  s.scrollIntoView({ behavior: 'smooth', block: 'start' });
  s.classList.remove('destello'); void s.offsetWidth; s.classList.add('destello');
}
const enTexto = (t, n) => n >= t.bloques[0].n && n <= siguienteN(t, t.bloques.at(-1).n);
function irALinea(n) {
  if (!n) return;
  for (const t of E.textos) {
    const ns = t.bloques.map(b => b.n);
    if (t.id !== E.actual && n >= ns[0] && n <= siguienteN(t, ns.at(-1)) && enTexto(texto(), n)) continue;   // primero el texto que está abierto
    if (n >= ns[0] && n <= siguienteN(t, ns.at(-1))) {
      if (t.id !== E.actual) { E.actual = t.id; $('#selTexto').value = t.id; pintarTexto(); }
      return irA(n);
    }
  }
  avisar('Esa línea no está en estos textos.');
}
let coincidencias = [], ci = -1;
function buscar(q) {
  $$('.hit').forEach(x => x.classList.remove('hit'));
  coincidencias = []; ci = -1;
  const k = norm(q.trim());
  if (!k) { $('#contador').textContent = ''; return; }
  const kg = normG(q);
  for (const s of $$('.bloque')) {
    let tiene = false;
    if (kg) for (const w of $$('.w', s)) if (normG(w.textContent).includes(kg)) { w.classList.add('hit'); tiene = true; }
    if (norm($('.trad', s).value).includes(k)) { tiene = true; $('.editor', s).classList.add('hit'); }
    if (tiene) coincidencias.push(s);
  }
  $('#contador').textContent = coincidencias.length ? `${coincidencias.length} bloques` : 'sin resultados';
}
function siguienteCoincidencia(d) {
  if (!coincidencias.length) return;
  ci = (ci + d + coincidencias.length) % coincidencias.length;
  irA(+coincidencias[ci].dataset.n);
  $('#contador').textContent = `${ci + 1} / ${coincidencias.length}`;
}
function teclas(e) {
  const enCampo = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName);
  if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); Almacen.todo(); return; }
  if ($('#dlgEstudio').open) { Aprender.teclas(e); return; }
  if (e.key === 'Escape') { cerrarInspector(); return; }
  if (e.altKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
    const s = document.activeElement?.closest?.('.bloque'); if (!s) return;
    const o = e.key === 'ArrowDown' ? s.nextElementSibling : s.previousElementSibling;
    let x = o; while (x && !x.classList?.contains('bloque')) x = e.key === 'ArrowDown' ? x.nextElementSibling : x.previousElementSibling;
    if (x) { e.preventDefault(); $('.trad', x).focus(); x.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    return;
  }
  // e.code y no e.key: en macOS, Alt+M y Alt+N escriben «µ» y «˜»
  if (e.altKey && e.code === 'KeyM' && document.activeElement?.classList.contains('trad')) { e.preventDefault(); insertarMusica(document.activeElement); return; }
  if (e.altKey && e.code === 'KeyN' && document.activeElement?.classList.contains('trad')) { e.preventDefault(); insertarNota(document.activeElement); return; }
  if (enCampo || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === '/') { e.preventDefault(); $('#buscar').focus(); }
  if (e.key === 'i') conmutar('interlineal', '#bInterlineal');
  if (e.key === 'l') { conmutar('modoLectura', '#bLectura'); pintarLecturas(); }
}

// ------------------------------------------------------------ léxico (diálogo)
function abrirLexico() { pintarLexico(); $('#dlgLexico').showModal(); }
function pintarLexico() {
  const q = norm($('#buscarLexico').value), solo = $('#soloPropio').checked;
  let h = '';
  const claves = solo ? E.glosario.orden : E.lexico.orden;
  for (const k of claves) {
    const lx = E.lexico.e[k], g = E.glosario.e[k];
    const txt = norm((lx ? lx.head + ' ' + lx.glosa + ' ' + lx.cuerpo : k) + ' ' + (g ? g.cuerpo : ''));
    if (q && !txt.includes(q)) continue;
    h += `<div class="ent"><b lang="grc">${esc(lx ? lx.head : k)}</b> ${lx ? '— <i>' + esc(lx.glosa) + '</i>' : ''}
      <span class="chip">${(E.indiceLema.get(k) || []).length} apariciones</span>
      ${g ? `<div class="prop">Mi decisión: ${esc(g.cuerpo)}</div>` : ''}
      ${lx ? `<details><summary class="tenue">entrada completa</summary>${md2html(lx.cuerpo)}</details>
        <details class="conHistoria"><summary class="tenue">historia de la palabra</summary>${Historia.caja(k)}</details>` : ''}</div>`;
  }
  $('#listaLexico').innerHTML = h || '<p class="tenue">Nada que mostrar.</p>';
  Historia.pintar($('#listaLexico'));     // cada historia se pide al abrir su sección
}

// ------------------------------------------------------------ menú
async function accionMenu(a) {
  $('#menu').hidden = true;
  if (a === 'carpeta') {
    if (await Almacen.conectarCarpeta()) {
      // si había cambios sólo en el navegador, escribirlos ahora en la carpeta
      for (const t of E.textos) { Almacen.programar(ARCH.trad(t.id), () => serBloques(E.trad[t.id]), 10); Almacen.programar(ARCH.capa(t.id), () => serBloques(E.capa[t.id]), 10); }
      Almacen.programar(ARCH.glosario, () => serEntradas(E.glosario), 10);
      Almacen.programar(ARCH.vocab, () => serEntradas(E.vocab), 10);
      avisar('Carpeta conectada: los cambios se escriben en los .md del repo.');
    }
  }
  if (a === 'respaldo') exportar('zip');
  if (a === 'tema') {
    const temas = ['', 'sepia', 'oscuro']; const i = (temas.indexOf(prefs.tema || '') + 1) % 3;
    document.body.classList.remove('sepia', 'oscuro'); if (temas[i]) document.body.classList.add(temas[i]);
    prefs.tema = temas[i]; guardarPrefs();
  }
  if (a === 'letra+' || a === 'letra-') {
    prefs.letra = Math.min(28, Math.max(14, (prefs.letra || 19) + (a === 'letra+' ? 1 : -1))); guardarPrefs();
    document.documentElement.style.setProperty('--t', prefs.letra + 'px'); $$('.trad').forEach(ajustar);
  }
  if (a === 'notas') {
    const abrir = !$('.panel.notas');
    $$('.bloque').forEach(s => { const b = $('[data-p="notas"]', s); const ya = $('.panel.notas', s); if (abrir !== !!ya) alternarPanel(s, 'notas', b); });
  }
  if (a === 'ayuda') $('#dlgAyuda').showModal();
  if (a === 'notasPie') abrirNotasPie();
}
function abrirNotasPie() {
  const t = texto(), tr = E.trad[t.id];
  let h = '', total = 0;
  for (const b of t.bloques) {
    const v = (tr.b[b.n] || {}).texto || '';
    for (const n of analizarNotas(v)) {
      total++;
      h += `<li data-n="${b.n}" data-ini="${n.ini + 2}" data-fin="${n.fin - 1}"><span class="numN">${total}</span><span class="l">${b.n}</span>
        <span>${n.ancla ? `<span class="anclaTxt">${esc(n.ancla)}</span> ` : ''}${mdLinea(n.texto)}</span></li>`;
    }
  }
  $('#dlgNotasPie h2').textContent = `Notas al pie · ${t.titulo} · ${total}`;
  $('#listaNotasPie').innerHTML = total ? `<ol class="todasNotas">${h}</ol>`
    : '<p class="tenue">Todavía no hay notas al pie en este texto. Selecciona una palabra de la traducción y pulsa «nota¹» (o <kbd>Alt</kbd>+<kbd>N</kbd>).</p>';
  $$('#listaNotasPie li').forEach(li => li.onclick = () => {
    $('#dlgNotasPie').close();
    if (document.body.classList.contains('modoLectura')) conmutar('modoLectura', '#bLectura');
    irA(+li.dataset.n);
    const ta = $(`#b${li.dataset.n} .trad`); ta.focus({ preventScroll: true }); ta.setSelectionRange(+li.dataset.ini, +li.dataset.fin);
  });
  $('#dlgNotasPie').showModal();
}
function avisar(m, ms = 3500) { const a = $('#aviso'); a.textContent = m; a.hidden = false; clearTimeout(a._t); a._t = setTimeout(() => a.hidden = true, ms); }

// ------------------------------------------------------------ exportación
function datosExport(ids) {
  // Las notas al pie se numeran seguidas en toda la exportación (1, 2, 3… aunque se exporten los dos textos).
  // En «espanol» cada nota queda como llamada de Markdown/Pandoc [^n]; su texto va en «notas_al_pie».
  let num = 0;
  return ids.map(id => {
    const t = texto(id), tr = E.trad[id], capa = E.capa[id];
    let seccion = null;
    return {
      id, titulo: t.titulo, referencia: t.sub,
      bloques: t.bloques.map(b => {
        const crudo = (tr.b[b.n] || {}).texto || '';
        const { texto: tok, notas } = tokenizarNotas(crudo), limpio = sinTokens(tok), base = num;
        num += notas.length;
        const tit = limpio.match(/^### (.+)$/m); if (b.sec) seccion = b.sec; if (tit) seccion = tit[1];
        const capaL = ((capa.b[b.n] || {}).texto || '').split('\n').map(l => l.trim()).filter(l => l.startsWith('-')).map(l => {
          const m = l.slice(1).trim().match(/^(\S+)\s+(\d+)?\s*·?\s*(.*)$/);
          return m ? { tipo: m[1], linea: m[2] ? +m[2] : b.n, descripcion: m[3] } : { tipo: '', linea: b.n, descripcion: l.slice(1).trim() };
        });
        const o = {
          desde: b.n, hasta: siguienteN(t, b.n), seccion, nueva_seccion: !!b.sec, estado: (tr.b[b.n] || {}).estado || '',
          griego: b.griego.map(lin => lin.map(x => x[0]).join('')),
          espanol: tok.replace(/[]/g, '').replace(RX_LLAMADA, (_, k) => `[^${base + +k + 1}]`),
          notas_al_pie: notas.map((n, k) => ({ numero: base + k + 1, ancla: n.ancla, nota: n.texto })),
          voces_magicas: vocesMagicas(limpio), marcas_musicales: marcasMusicales(limpio), capa_sonora: capaL,
        };
        Object.defineProperties(o, { crudo: { value: crudo }, base: { value: base } });   // para la exportación HTML; no van al JSON
        return o;
      }),
    };
  });
}
// texto de lectura continuo: los bloques siguen la numeración del papiro, no los párrafos,
// así que se unen con un espacio; sólo hay punto y aparte donde lo hay dentro del bloque o empieza una sección
function textoCorrido(bloques) {
  let s = '';
  for (const b of bloques) {
    const e = b.espanol.trim(); if (!e) continue;
    s += !s ? e : (b.nueva_seccion || e.startsWith('### ') || /(^|\n)### [^\n]*$/.test(s) ? '\n\n' : ' ') + e;
  }
  return s;
}
const defNota = n => `[^${n.numero}]: ${n.nota.replace(/\n/g, '\n    ')}`;
function idsExport() { return document.querySelector('input[name=expTexto]:checked').value === 'todos' ? ['kosmopoiia', 'liturgia'] : [E.actual]; }
function descargar(nombre, contenido, tipo) {
  const b = contenido instanceof Blob ? contenido : new Blob([contenido], { type: tipo + ';charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = nombre; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const fecha = () => new Date().toISOString().slice(0, 10);
function exportar(tipo) {
  const ids = idsExport(), D = datosExport(ids), base = (ids.length > 1 ? 'kosmopoiia-y-liturgia' : ids[0]) + '-' + fecha();
  if (tipo === 'json') return descargar(base + '.json', JSON.stringify({ exportado: new Date().toISOString(), textos: D }, null, 2), 'application/json');
  if (tipo === 'md') {
    let s = '';
    for (const t of D) {
      s += `# ${t.titulo} (${t.referencia})\n\n`;
      for (const b of t.bloques) {
        s += `## ${b.desde}–${b.hasta}${b.estado ? ' · ' + b.estado : ''}\n\n**Griego**\n\n${b.griego.map(l => '> ' + l).join('  \n')}\n\n**Español**\n\n${b.espanol.replace(/^### /gm, '#### ')}\n\n`;
        if (b.notas_al_pie.length) s += b.notas_al_pie.map(defNota).join('\n\n') + '\n\n';
        if (b.capa_sonora.length || b.marcas_musicales.length) {
          s += `**Capa sonora**\n\n` + b.capa_sonora.map(c => `- ♪ ${c.tipo} ${c.linea} · ${c.descripcion}`).join('\n') + '\n';
          if (b.marcas_musicales.length) s += b.marcas_musicales.map(m => `- ♪ (en el texto) ${m}`).join('\n') + '\n';
          s += '\n';
        }
      }
    }
    return descargar(base + '-bilingue.md', s, 'text/markdown');
  }
  if (tipo === 'es') {
    let s = '';
    for (const t of D) {
      s += `# ${t.titulo}\n\n` + textoCorrido(t.bloques).replace(/^### /gm, '## ') + '\n\n';
      const notas = t.bloques.flatMap(b => b.notas_al_pie);
      if (notas.length) s += notas.map(defNota).join('\n\n') + '\n\n';
    }
    return descargar(base + '-espanol.md', s, 'text/markdown');
  }
  if (tipo === 'tsv') {
    const c = x => String(x).replace(/[\t\r\n]+/g, ' ').trim();
    let s = 'texto\tdesde\thasta\tseccion\tgriego\tespanol\tvoces_magicas\tmarcas_musicales\tcapa_sonora\testado\tnotas_al_pie\n';
    for (const t of D) for (const b of t.bloques)
      s += [t.id, b.desde, b.hasta, b.seccion || '', b.griego.join(' / '), b.espanol.replace(/^### .*$/gm, ''), b.voces_magicas.join(' | '), b.marcas_musicales.join(' | '),
        b.capa_sonora.map(x => `${x.tipo} ${x.linea}: ${x.descripcion}`).join(' | '), b.estado,
        b.notas_al_pie.map(n => `[^${n.numero}] ${n.ancla ? n.ancla + ': ' : ''}${n.nota}`).join(' | ')].map(c).join('\t') + '\n';
    return descargar(base + '.tsv', s, 'text/tab-separated-values');
  }
  if (tipo === 'html') { const h = htmlImpresion(D); const w = window.open('', '_blank'); if (w) { w.document.open(); w.document.write(h); w.document.close(); } descargar(base + '-enfrentada.html', h, 'text/html'); return; }
  if (tipo === 'zip') return respaldoZip();
  if (tipo === 'docx') return descargar(base + '.docx', docx(D));
}
function htmlImpresion(D) {
  const f = n => new URL('fuentes/EBGaramond-' + n + '.woff2', location.href).href;
  let h = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(D.map(t => t.titulo).join(' · '))} — edición enfrentada</title><style>
@font-face{font-family:G;src:url(${f('Regular')})}@font-face{font-family:G;font-style:italic;src:url(${f('Italic')})}@font-face{font-family:G;font-weight:700;src:url(${f('Bold')})}
@page{size:A4 landscape;margin:16mm 14mm}
body{font-family:G,Georgia,serif;font-size:10.5pt;line-height:1.42;color:#111;margin:0}
h1{font-weight:400;font-size:20pt;margin:0 0 4mm}h2.sec{font-variant:small-caps;letter-spacing:.05em;font-weight:400;color:#8a3b12;border-bottom:.4pt solid #999;margin:7mm 0 2mm;font-size:12pt}
table{width:100%;border-collapse:collapse;table-layout:fixed}
td{vertical-align:top;padding:2mm 3mm;border-top:.3pt solid #ccc}
td.n{width:9mm;color:#8a3b12;font-size:8pt;padding-left:0}
td.gr{width:44%;font-size:11pt}td.es{width:39%}td.mu{width:17%;font-size:8pt;color:#2f5d62;border-left:.6pt solid #2f5d62}
sup.llamada{font-size:.68em;line-height:0;color:#8a3b12}
ol.notasPie{margin:1.5mm 0 0;padding:1mm 0 0 1.3em;font-size:8pt;line-height:1.3;border-top:.3pt solid #999}
ol.notasPie li{margin:0 0 .6mm}ol.notasPie li::marker{color:#8a3b12}
tr{break-inside:avoid}
.vmtxt{font-variant:small-caps;letter-spacing:.04em;color:#6b2d7a}.mus{color:#2f5d62;font-size:.9em;border:.4pt solid #2f5d62;border-radius:2px;padding:0 .2em}
h4{font-variant:small-caps;font-weight:400;color:#8a3b12;margin:.3em 0}p{margin:0 0 .35em}.gl{display:block}
.pie{font-size:8pt;color:#777;margin-top:6mm}
@media screen{body{margin:12mm;max-width:1300px}}
</style></head><body>`;
  for (const t of D) {
    h += `<h1>${esc(t.titulo)} <small style="font-size:11pt;color:#666">${esc(t.referencia)}</small></h1><table>`;
    let sec = null;
    for (const b of t.bloques) {
      if (b.seccion && b.seccion !== sec && /^[A-D]\. XIII/.test(b.seccion)) { h += `</table><h2 class="sec">${esc(b.seccion)}</h2><table>`; }
      sec = b.seccion;
      const mu = b.capa_sonora.map(c => `<p><b>${esc(c.tipo)}</b> ${c.linea} · ${esc(c.descripcion)}</p>`).join('');
      const o = { base: b.base }, es = textoAHtml(b.crudo, o);
      const pie = o.notas.length ? `<ol class="notasPie" start="${b.base + 1}">` + o.notas.map(n => `<li>${mdLinea(n.texto)}</li>`).join('') + '</ol>' : '';
      h += `<tr><td class="n">${b.desde}</td><td class="gr" lang="grc">${b.griego.map(l => `<span class="gl">${esc(l)}</span>`).join('')}</td><td class="es">${es}${pie}</td><td class="mu">${mu}</td></tr>`;
    }
    h += '</table>';
  }
  h += `<p class="pie">Exportado el ${new Date().toLocaleString('es-MX')} desde el taller de traducción. Columnas: línea del papiro · griego (Preisendanz) · español · capa sonora. Las notas al pie de la traducción van al pie de cada fila, que nunca se parte entre dos páginas. Imprime en horizontal; para PDF, «Guardar como PDF».</p></body></html>`;
  return h;
}

// ------------------------------------------------------------ Word (.docx) con notas al pie de verdad
// Texto de lectura en español (como «Sólo el español») con las notas al pie de página que numera Word.
// Las voces mágicas y las marcas ♪ llevan estilos de carácter propios («Voz mágica», «Marca musical»):
// en Word basta cambiar el estilo para cambiarlas todas, o buscarlas para sustituirlas por la partitura.
function docx(D) {
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const x = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f-]/g, '')
    .replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const rPr = f => {
    const r = (f.estilo ? `<w:rStyle w:val="${f.estilo}"/>` : '') + (f.b ? '<w:b/>' : '') + (f.i ? '<w:i/>' : '');
    return r ? `<w:rPr>${r}</w:rPr>` : '';
  };
  const run = (t, f = {}) => t ? `<w:r>${rPr(f)}<w:t xml:space="preserve">${x(t)}</w:t></w:r>` : '';
  const plano = (t, f) => {          // separa las voces mágicas
    let out = '', p = 0;
    for (const m of t.matchAll(RX_VM)) {
      const v = m[0].trim(); if (v.length < 2 || NO_VM.test(v)) continue;
      const i = m.index + m[0].indexOf(v);
      out += run(t.slice(p, i), f) + run(v, { ...f, estilo: f.estilo || 'VozMagica' }); p = i + v.length;
    }
    return out + run(t.slice(p), f);
  };
  const runs = (t, f = {}) => {      // [^n], {♪ …}, **negrita**, *cursiva*
    let out = '', p = 0;
    for (const m of t.matchAll(/\[\^(\d+)\]|\{♪\s*([^}]*)\}|\*\*(.+?)\*\*|\*(.+?)\*/g)) {
      out += plano(t.slice(p, m.index), f);
      if (m[1]) out += `<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteReference w:id="${m[1]}"/></w:r>`;
      else if (m[2] !== undefined) out += run('♪ ' + m[2].trim(), { ...f, estilo: 'MarcaMusical' });
      else if (m[3] !== undefined) out += plano(m[3], { ...f, b: true });
      else out += plano(m[4], { ...f, i: true });
      p = m.index + m[0].length;
    }
    return out + plano(t.slice(p), f);
  };
  const par = (contenido, estilo) => `<w:p>${estilo ? `<w:pPr><w:pStyle w:val="${estilo}"/></w:pPr>` : ''}${contenido}</w:p>`;
  const lineas = p => p.split('\n').map(l => runs(l.trim())).join('<w:r><w:br/></w:r>');

  let cuerpo = '';
  const notas = [];
  D.forEach((t, i) => {
    cuerpo += par(run(t.titulo), 'Heading1') + par(run(t.referencia), 'Subtitle');
    for (const p of textoCorrido(t.bloques).split(/\n\s*\n/).map(p => p.trim()).filter(Boolean))
      cuerpo += p.startsWith('### ') ? par(lineas(p.slice(4)), 'Heading2') : par(lineas(p));
    for (const b of t.bloques) notas.push(...b.notas_al_pie);
    if (i < D.length - 1) cuerpo += '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
  });

  const pies = notas.map(n => `<w:footnote w:id="${n.numero}">` + n.nota.split(/\n\s*\n/).map((p, k) =>
    par((k ? '' : '<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteRef/></w:r><w:r><w:t xml:space="preserve"> </w:t></w:r>') + lineas(p.trim()), 'FootnoteText')).join('') + '</w:footnote>').join('');
  const sep = (id, tipo) => `<w:footnote w:type="${tipo}" w:id="${id}"><w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:${tipo}/></w:r></w:p></w:footnote>`;
  const estilo = (tipo, id, nombre, pPr, rPr, extra = '') =>
    `<w:style w:type="${tipo}" w:styleId="${id}"><w:name w:val="${nombre}"/>${extra}${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}</w:style>`;
  const fuente = '<w:rFonts w:ascii="EB Garamond" w:hAnsi="EB Garamond" w:eastAsia="EB Garamond" w:cs="EB Garamond"/>';
  const PH = '<w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>';
  const titulo = x(D.map(t => t.titulo).join(' · '));

  return zip([
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/><Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`],
    ['docProps/core.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${titulo}</dc:title><dc:language>es-MX</dc:language><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().slice(0, 19)}Z</dcterms:created></cp:coreProperties>`],
    ['word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footnotes" Target="footnotes.xml"/></Relationships>`],
    ['word/settings.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings ${W}><w:defaultTabStop w:val="708"/><w:characterSpacingControl w:val="doNotCompress"/><w:footnotePr><w:footnote w:id="-1"/><w:footnote w:id="0"/></w:footnotePr><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`],
    ['word/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr>${fuente}<w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="es-MX" w:eastAsia="es-MX" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`
      + `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:pPr><w:jc w:val="both"/></w:pPr></w:style>`
      + estilo('paragraph', 'Heading1', 'heading 1', '<w:keepNext/><w:spacing w:before="240" w:after="60"/><w:jc w:val="left"/><w:outlineLvl w:val="0"/>', '<w:sz w:val="40"/><w:szCs w:val="40"/>', PH)
      + estilo('paragraph', 'Subtitle', 'Subtitle', '<w:spacing w:after="360"/><w:jc w:val="left"/>', '<w:i/><w:color w:val="666666"/>', PH)
      + estilo('paragraph', 'Heading2', 'heading 2', '<w:keepNext/><w:spacing w:before="360" w:after="120"/><w:jc w:val="left"/><w:outlineLvl w:val="1"/>', '<w:smallCaps/><w:color w:val="8A3B12"/><w:sz w:val="26"/><w:szCs w:val="26"/>', PH)
      + estilo('paragraph', 'FootnoteText', 'footnote text', '<w:spacing w:after="40" w:line="240" w:lineRule="auto"/>', '<w:sz w:val="19"/><w:szCs w:val="19"/>', '<w:basedOn w:val="Normal"/><w:uiPriority w:val="99"/>')
      + estilo('character', 'FootnoteReference', 'footnote reference', '', '<w:vertAlign w:val="superscript"/>', '<w:uiPriority w:val="99"/>')
      + estilo('character', 'VozMagica', 'Voz mágica', '', '<w:color w:val="6B2D7A"/><w:spacing w:val="10"/>')
      + estilo('character', 'MarcaMusical', 'Marca musical', '', '<w:i/><w:color w:val="2F5D62"/>')
      + '</w:styles>'],
    ['word/footnotes.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:footnotes ${W}>${sep(-1, 'separator')}${sep(0, 'continuationSeparator')}${pies}</w:footnotes>`],
    ['word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document ${W}><w:body>${cuerpo}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1418" w:right="1418" w:bottom="1418" w:left="1418" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr></w:body></w:document>`],
  ]);
}

// zip mínimo (sin compresión) para el respaldo y el .docx
function crc32(buf) { let c, crc = 0xFFFFFFFF; for (let n = 0; n < buf.length; n++) { c = (crc ^ buf[n]) & 0xFF; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; } return (crc ^ 0xFFFFFFFF) >>> 0; }
function zip(files) {
  const enc = new TextEncoder(), partes = [], central = []; let off = 0;
  const h = new Date(), dosT = (h.getHours() << 11) | (h.getMinutes() << 5) | (h.getSeconds() >> 1);
  const dosF = ((h.getFullYear() - 1980) << 9) | ((h.getMonth() + 1) << 5) | h.getDate();
  for (const [nombre, texto] of files) {
    const nb = enc.encode(nombre), data = enc.encode(texto), crc = crc32(data);
    const loc = new DataView(new ArrayBuffer(30));
    loc.setUint32(0, 0x04034b50, true); loc.setUint16(4, 20, true); loc.setUint16(6, 0x0800, true); loc.setUint16(10, dosT, true); loc.setUint16(12, dosF, true); loc.setUint32(14, crc, true);
    loc.setUint32(18, data.length, true); loc.setUint32(22, data.length, true); loc.setUint16(26, nb.length, true);
    partes.push(loc, nb, data);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true); cen.setUint16(8, 0x0800, true); cen.setUint16(12, dosT, true); cen.setUint16(14, dosF, true); cen.setUint32(16, crc, true);
    cen.setUint32(20, data.length, true); cen.setUint32(24, data.length, true); cen.setUint16(28, nb.length, true); cen.setUint32(42, off, true);
    central.push(cen, nb);
    off += 30 + nb.length + data.length;
  }
  const tam = central.reduce((s, x) => s + x.byteLength, 0);
  const fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true); fin.setUint16(8, files.length, true); fin.setUint16(10, files.length, true); fin.setUint32(12, tam, true); fin.setUint32(16, off, true);
  return new Blob([...partes, ...central, fin], { type: 'application/zip' });
}
function respaldoZip() {
  const f = [];
  for (const t of E.textos) { f.push([ARCH.trad(t.id), serBloques(E.trad[t.id])]); f.push([ARCH.capa(t.id), serBloques(E.capa[t.id])]); }
  f.push([ARCH.lexico, serEntradas(E.lexico)], [ARCH.glosario, serEntradas(E.glosario)], [ARCH.vocab, serEntradas(E.vocab)]);
  descargar('respaldo-taller-' + fecha() + '.zip', zip(f));
}

cargar().catch(e => { console.error(e); document.body.insertAdjacentHTML('afterbegin', `<p style="padding:1em;color:#b42318">No pude cargar los datos (${esc(e.message)}). Si abriste index.html directamente, sirve la carpeta con <code>go run .</code> (o <code>./deploy.sh local</code>).</p>`); });
