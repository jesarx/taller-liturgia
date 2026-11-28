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
  return s.split(/\n\s*\n/).map(p => '<p>' + esc(p.trim())
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>').replace(/\n/g, '<br>') + '</p>').join('');
}
const RX_VM = /\b(?:[A-ZĒŌ]{2,}[’']?(?:[\s,;·]+(?=[A-ZĒŌ]{2,}))?)+/g;   // palabras transliteradas en mayúsculas
const RX_MUS = /\{♪\s*([^}]*)\}/g;
function textoAHtml(s) {     // vista de lectura y exportación HTML
  return s.split(/\n\s*\n/).map(p => {
    p = p.trim(); if (!p) return '';
    if (p.startsWith('### ')) return `<h4>${esc(p.slice(4))}</h4>`;
    let h = esc(p);
    h = h.replace(/\{♪\s*([^}]*)\}/g, (_, x) => `<span class="mus">♪ ${x}</span>`);
    h = h.replace(RX_VM, m => m.trim().length > 1 && !/^(N|II|III|IV|VI|VII|IX|XI|XII|XIV|XVI|PGM)$/.test(m.trim()) ? `<span class="vmtxt">${m}</span>` : m);
    h = h.replace(/\u0001([^\u0003]*)\u0003/g, '<del>$1</del>').replace(/\u0002([^\u0003]*)\u0003/g, '<ins>$1</ins>');
    return `<p>${h}</p>`;
  }).join('');
}
function vocesMagicas(s) {
  return (s.replace(RX_MUS, '').replace(/^### .*$/gm, '').match(RX_VM) || []).map(x => x.trim().replace(/[,;·]$/, ''))
    .filter(x => x.length > 1 && !/^(N|II|III|IV|VI|VII|IX|XI|XII|XIV|XVI|PGM)$/.test(x));
}
function marcasMusicales(s) { return [...s.matchAll(RX_MUS)].map(m => m[1].trim()); }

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
function parseEntradas(raw) {      // «## clave — glosa» + cuerpo
  const out = { cab: '', orden: [], e: {} };
  const partes = raw.split(/^## /m);
  out.cab = partes.shift();
  for (const p of partes) {
    const nl = p.indexOf('\n');
    const head = (nl < 0 ? p : p.slice(0, nl)).trim();
    const cuerpo = (nl < 0 ? '' : p.slice(nl + 1)).trim();
    const [h, ...g] = head.split(' — ');
    const clave = h.split(/[,(\s]/)[0];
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
    }
    const b = this.borrador(ruta);
    if (b && b.pendiente) {        // cambios que no llegaron a guardarse
      if (this.modo === 'local' || b.texto !== texto) { this.programar(ruta, () => b.texto, 50); return b.texto; }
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
    const gen = this.pendientes.get(ruta); if (!gen) return;
    this.pendientes.delete(ruta);
    const texto = gen();
    localStorage.setItem('borrador:' + ruta, JSON.stringify({ texto, pendiente: this.modo !== 'local', t: Date.now() }));
    try {
      if (this.modo === 'servidor') {
        const r = await fetch('api/archivo?ruta=' + encodeURIComponent(ruta), { method: 'PUT', body: texto, headers: { 'Content-Type': 'text/markdown; charset=utf-8' } });
        if (!r.ok) throw new Error(r.status + ' ' + (await r.text()));
        localStorage.removeItem('borrador:' + ruta);
      } else if (this.modo === 'carpeta') {
        await this.escribirCarpeta(ruta, texto);
        localStorage.removeItem('borrador:' + ruta);
      }
      this.pintar();
    } catch (e) {
      console.error(e);
      this.pintar('error', e.message);
      this.programar(ruta, () => texto, 8000);   // reintento
    }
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

// ------------------------------------------------------------ estado
const E = {
  textos: [], analisis: {}, trad: {}, capa: {}, orig: {}, lexico: null, glosario: null,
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
  E.glosario = parseEntradas(g);
  indexar();
  montarControles();
  pintarTexto();
  if (location.hash) irA(+location.hash.slice(1));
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
    if (!tr.orden.includes(b.n)) tr.orden.push(b.n);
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
        <button class="bMus" title="Insertar marca musical {♪ } (Alt+M)">♪</button></div>
      <div class="griego" lang="grc">${gr}</div>
      <textarea class="trad" lang="es" spellcheck="true" rows="2">${esc(tb.texto)}</textarea>
      <div class="lectura"></div>
      <div class="pestanas">
        <button data-p="capa" ${nCapa ? '' : 'class="vacio"'}>capa sonora${nCapa ? ' · ' + nCapa : ''}</button>
        <button data-p="notas">${b.notas.length ? 'notas · ' + b.notas.length : 'notas · 0'}</button>
        <button data-p="orig">original</button>
      </div>
      <div class="paneles"></div>
    </section>`;
  }
  $('#bloques').innerHTML = html;
  $('#selSeccion').innerHTML = '<option>Ir a sección…</option>' + secciones.map(([n, s]) => `<option value="${n}">${esc(s)}</option>`).join('');
  $$('.trad').forEach(ajustar);
  $('#bloques').onclick = clicBloques;
  $('#bloques').oninput = e => { if (e.target.classList.contains('trad')) editarTraduccion(e.target); if (e.target.classList.contains('editCapa')) editarCapa(e.target); };
  progreso();
  if (document.body.classList.contains('modoLectura')) pintarLecturas();
  if ($('#buscar').value) buscar($('#buscar').value);
}
function ajustar(ta) { ta.style.height = 'auto'; ta.style.height = (ta.scrollHeight + 2) + 'px'; }
function pintarLecturas() { $$('.bloque').forEach(s => { $('.lectura', s).innerHTML = textoAHtml($('.trad', s).value); }); }
function progreso() {
  const t = texto(), tr = E.trad[t.id];
  const rev = t.bloques.filter(b => (tr.b[b.n] || {}).estado === 'revisado').length;
  $('#progreso span').style.width = (100 * rev / t.bloques.length) + '%';
  $('#progreso').title = `${rev} de ${t.bloques.length} bloques revisados`;
}

// ------------------------------------------------------------ edición
function editarTraduccion(ta) {
  ajustar(ta);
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

function clicBloques(e) {
  const w = e.target.closest('.w');
  if (w) return inspeccionar(w);
  const s = e.target.closest('.bloque'); if (!s) return;
  const n = +s.dataset.n, id = E.actual;
  if (e.target.closest('.estadoB')) {
    const b = E.trad[id].b[n];
    b.estado = { '': 'en curso', 'en curso': 'revisado', 'revisado': '' }[b.estado] ?? '';
    const bt = e.target.closest('.estadoB');
    bt.className = 'estadoB ' + b.estado.replace(' ', '-'); bt.textContent = b.estado === 'revisado' ? '●' : b.estado === 'en curso' ? '◐' : '○';
    bt.title = `Estado: ${b.estado || 'sin revisar'} (clic para cambiar)`;
    Almacen.programar(ARCH.trad(id), () => serBloques(E.trad[id])); progreso(); return;
  }
  if (e.target.closest('.bMus')) return insertarMusica($('.trad', s));
  if (e.target.closest('.num')) { history.replaceState(null, '', '#' + n); navigator.clipboard?.writeText(location.href); avisar('Enlace copiado: #' + n); return; }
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
    h = `<div class="panel dif" data-p="orig">${o === a ? '<p class="tenue">Sin cambios respecto a la edición de trabajo.</p>' : ''}${textoAHtml(diferencias(o, a))}
      ${o !== a ? '<p><button class="restaurar">Volver al original</button></p>' : ''}</div>`;
  }
  cont.insertAdjacentHTML('beforeend', h);
  const r = $('.restaurar', cont);
  if (r) r.onclick = () => { if (!confirm('¿Reemplazar tu versión de este bloque por la original?')) return; const ta = $('.trad', s); ta.value = (E.orig[id].b[n] || {}).texto || ''; editarTraduccion(ta); alternarPanel(s, 'orig', boton); };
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
function inspeccionar(span) {
  $$('.w.sel').forEach(x => x.classList.remove('sel'));
  span.classList.add('sel');
  const t = texto(), filas = E.analisis[t.id] || [];
  let f = span.dataset.w !== undefined ? filas[+span.dataset.w] : null, prestado = false;
  if (!f) {
    const k = normG(span.dataset.f || span.textContent), r = E.indiceForma.get(k);
    if (r) { f = E.analisis[r.t][r.w]; prestado = true; }
  }
  const forma = span.textContent.replace(/[.,·;:’‘«»()\[\]]/g, '');
  const n = +span.closest('.bloque').dataset.n;
  let h = `<h2 lang="grc">${esc(forma)}</h2><div class="tenue">${esc(t.titulo)}, bloque ${n}</div>`;
  if (!f) {
    h += `<p class="tenue">Esta palabra no tiene análisis palabra por palabra.</p>`;
    const lx = buscarLexicoPorForma(forma);
    if (lx) h += entradaLexicoHtml(lx);
    h += enlacesHtml(forma, forma);
  } else {
    const vm = /vox magica/.test(f.an);
    h += `<p class="lema" lang="grc"><b>${esc(f.lemma)}</b></p><p class="analisis">${esc(f.an)}</p><p class="glosa">${esc(f.gl)}</p>`;
    if (prestado) h += `<p class="tenue"><small>Análisis tomado de otra aparición de la misma forma.</small></p>`;
    if (vm) {
      const s = f.form.replace(/[«»‘’\[\]<>.]/g, '');
      h += `<p><span class="chip">${normG(s).length} letras</span><span class="chip">≈ ${silabas(s)} sílabas</span></p>`;
    }
    const lx = lexDe(f.lemma);
    if (lx) h += entradaLexicoHtml(lx);
    const g = E.glosario.e[f.lemma];
    h += `<h3>Mi decisión para ${esc(f.lemma)}</h3>
      <textarea id="decision" placeholder="Cómo lo traduces y por qué (se guarda en glosario-propio.md)">${esc(g ? g.cuerpo : '')}</textarea>`;
    const ap = E.indiceLema.get(f.lemma) || [];
    h += `<h3>Apariciones de ${esc(f.lemma)} · ${ap.length}</h3><ul class="conc">` + ap.slice(0, 200).map(a => {
      const tx = E.trad[a.t].b[a.n]; const tt = texto(a.t);
      return `<li data-t="${a.t}" data-n="${a.n}" data-w="${a.w}"><span class="l">${tt.id === 'kosmopoiia' ? 'XIII.' : ''}${a.n}</span><span><span lang="grc">${esc(a.tok)}</span> <span class="es">${esc((tx ? tx.texto : '').replace(/^### .*$/gm, '').trim().slice(0, 90))}…</span></span></li>`;
    }).join('') + '</ul>';
    h += enlacesHtml(f.lemma, forma);
  }
  $('#inspectorCuerpo').innerHTML = h;
  $('#inspector').hidden = false; document.body.classList.add('conInspector');
  const d = $('#decision');
  if (d) d.oninput = () => guardarDecision(f.lemma, d.value);
  $$('#inspector .conc li').forEach(li => li.onclick = () => {
    if (li.dataset.t !== E.actual) { E.actual = li.dataset.t; $('#selTexto').value = E.actual; pintarTexto(); }
    irA(+li.dataset.n);
    const w = $(`#b${li.dataset.n} .w[data-w="${li.dataset.w}"]`); if (w) { $$('.w.sel').forEach(x => x.classList.remove('sel')); w.classList.add('sel'); }
  });
  const ed = $('#editarLexico');
  if (ed) ed.onclick = () => editarEntradaLexico(ed.dataset.k);
}
function lexDe(lema) {          // entrada del léxico para un lema (acepta variantes y entradas múltiples)
  if (E.lexico.e[lema]) return E.lexico.e[lema];
  if (!E.aliasLex) {
    E.aliasLex = new Map();
    for (const k of E.lexico.orden) for (const w of (E.lexico.e[k].head.match(/[\u0370-\u03ff\u1f00-\u1fff]+/g) || [])) if (!E.aliasLex.has(normG(w))) E.aliasLex.set(normG(w), k);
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
    <p><button id="editarLexico" data-k="${esc(k)}">Editar la entrada</button></p></div>`;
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
function irALinea(n) {
  if (!n) return;
  for (const t of E.textos) {
    const ns = t.bloques.map(b => b.n);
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
    if (norm($('.trad', s).value).includes(k)) { tiene = true; $('.trad', s).classList.add('hit'); }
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
  if (e.key === 'Escape') { cerrarInspector(); return; }
  if (e.altKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
    const s = document.activeElement?.closest?.('.bloque'); if (!s) return;
    const o = e.key === 'ArrowDown' ? s.nextElementSibling : s.previousElementSibling;
    let x = o; while (x && !x.classList?.contains('bloque')) x = e.key === 'ArrowDown' ? x.nextElementSibling : x.previousElementSibling;
    if (x) { e.preventDefault(); $('.trad', x).focus(); x.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    return;
  }
  if (e.altKey && e.key.toLowerCase() === 'm' && document.activeElement?.classList.contains('trad')) { e.preventDefault(); insertarMusica(document.activeElement); return; }
  if (enCampo) return;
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
      ${lx ? `<details><summary class="tenue">entrada completa</summary>${md2html(lx.cuerpo)}</details>` : ''}</div>`;
  }
  $('#listaLexico').innerHTML = h || '<p class="tenue">Nada que mostrar.</p>';
}

// ------------------------------------------------------------ menú
async function accionMenu(a) {
  $('#menu').hidden = true;
  if (a === 'carpeta') {
    if (await Almacen.conectarCarpeta()) {
      // si había cambios sólo en el navegador, escribirlos ahora en la carpeta
      for (const t of E.textos) { Almacen.programar(ARCH.trad(t.id), () => serBloques(E.trad[t.id]), 10); Almacen.programar(ARCH.capa(t.id), () => serBloques(E.capa[t.id]), 10); }
      Almacen.programar(ARCH.glosario, () => serEntradas(E.glosario), 10);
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
}
function avisar(m) { const a = $('#aviso'); a.textContent = m; a.hidden = false; clearTimeout(a._t); a._t = setTimeout(() => a.hidden = true, 3500); }

// ------------------------------------------------------------ exportación
function datosExport(ids) {
  return ids.map(id => {
    const t = texto(id), tr = E.trad[id], capa = E.capa[id];
    let seccion = null;
    return {
      id, titulo: t.titulo, referencia: t.sub,
      bloques: t.bloques.map(b => {
        const es = (tr.b[b.n] || {}).texto || '';
        const tit = es.match(/^### (.+)$/m); if (b.sec) seccion = b.sec; if (tit) seccion = tit[1];
        const capaL = ((capa.b[b.n] || {}).texto || '').split('\n').map(l => l.trim()).filter(l => l.startsWith('-')).map(l => {
          const m = l.slice(1).trim().match(/^(\S+)\s+(\d+)?\s*·?\s*(.*)$/);
          return m ? { tipo: m[1], linea: m[2] ? +m[2] : b.n, descripcion: m[3] } : { tipo: '', linea: b.n, descripcion: l.slice(1).trim() };
        });
        return {
          desde: b.n, hasta: siguienteN(t, b.n), seccion, estado: (tr.b[b.n] || {}).estado || '',
          griego: b.griego.map(lin => lin.map(x => x[0]).join('')),
          espanol: es, voces_magicas: vocesMagicas(es), marcas_musicales: marcasMusicales(es), capa_sonora: capaL,
        };
      }),
    };
  });
}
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
    for (const t of D) { s += `# ${t.titulo}\n\n`; for (const b of t.bloques) s += b.espanol.replace(/^### /gm, '## ') + '\n\n'; }
    return descargar(base + '-espanol.md', s, 'text/markdown');
  }
  if (tipo === 'tsv') {
    const c = x => String(x).replace(/[\t\r\n]+/g, ' ').trim();
    let s = 'texto\tdesde\thasta\tseccion\tgriego\tespanol\tvoces_magicas\tmarcas_musicales\tcapa_sonora\testado\n';
    for (const t of D) for (const b of t.bloques)
      s += [t.id, b.desde, b.hasta, b.seccion || '', b.griego.join(' / '), b.espanol.replace(/^### .*$/gm, ''), b.voces_magicas.join(' | '), b.marcas_musicales.join(' | '),
        b.capa_sonora.map(x => `${x.tipo} ${x.linea}: ${x.descripcion}`).join(' | '), b.estado].map(c).join('\t') + '\n';
    return descargar(base + '.tsv', s, 'text/tab-separated-values');
  }
  if (tipo === 'html') { const h = htmlImpresion(D); const w = window.open('', '_blank'); if (w) { w.document.open(); w.document.write(h); w.document.close(); } descargar(base + '-enfrentada.html', h, 'text/html'); return; }
  if (tipo === 'zip') return respaldoZip();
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
      h += `<tr><td class="n">${b.desde}</td><td class="gr" lang="grc">${b.griego.map(l => `<span class="gl">${esc(l)}</span>`).join('')}</td><td class="es">${textoAHtml(b.espanol)}</td><td class="mu">${mu}</td></tr>`;
    }
    h += '</table>';
  }
  h += `<p class="pie">Exportado el ${new Date().toLocaleString('es-MX')} desde el taller de traducción. Columnas: línea del papiro · griego (Preisendanz) · español · capa sonora. Imprime en horizontal; para PDF, «Guardar como PDF».</p></body></html>`;
  return h;
}

// zip mínimo (sin compresión) para el respaldo
function crc32(buf) { let c, crc = 0xFFFFFFFF; for (let n = 0; n < buf.length; n++) { c = (crc ^ buf[n]) & 0xFF; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; } return (crc ^ 0xFFFFFFFF) >>> 0; }
function zip(files) {
  const enc = new TextEncoder(), partes = [], central = []; let off = 0;
  for (const [nombre, texto] of files) {
    const nb = enc.encode(nombre), data = enc.encode(texto), crc = crc32(data);
    const loc = new DataView(new ArrayBuffer(30));
    loc.setUint32(0, 0x04034b50, true); loc.setUint16(4, 20, true); loc.setUint16(6, 0x0800, true); loc.setUint32(14, crc, true);
    loc.setUint32(18, data.length, true); loc.setUint32(22, data.length, true); loc.setUint16(26, nb.length, true);
    partes.push(loc, nb, data);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true); cen.setUint16(8, 0x0800, true); cen.setUint32(16, crc, true);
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
  f.push([ARCH.lexico, serEntradas(E.lexico)], [ARCH.glosario, serEntradas(E.glosario)]);
  descargar('respaldo-taller-' + fecha() + '.zip', zip(f));
}

cargar().catch(e => { console.error(e); document.body.insertAdjacentHTML('afterbegin', `<p style="padding:1em;color:#b42318">No pude cargar los datos (${esc(e.message)}). Si abriste index.html directamente, sirve la carpeta con <code>go run .</code> (o <code>./deploy.sh local</code>).</p>`); });
