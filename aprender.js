/* Aprender griego con el texto: la sección «Aprender» del panel de la palabra, el modo estudio,
   el vocabulario propio con repaso espaciado (vocabulario.md) y los ejercicios de análisis.
   Usa Griego (griego.js) y el estado y las utilidades de app.js (E, $, esc, Almacen…). */
'use strict';

const Aprender = (() => {
  const G = Griego;
  const ETIQ = { cat: 'Clase', tiempo: 'Tiempo', modo: 'Modo', voz: 'Voz', persona: 'Persona', numero: 'Número', caso: 'Caso', genero: 'Género', grado: 'Grado' };
  const abierto = k => (prefs.aprender || {})[k] ?? ['pron', 'morf'].includes(k);
  const det = (k, titulo, cuerpo, clase = '') => cuerpo ? `<details class="apr ${clase}" data-k="${k}"${abierto(k) ? ' open' : ''}><summary>${titulo}</summary><div class="cuerpoApr">${cuerpo}</div></details>` : '';
  const hoy = (dias = 0) => { const d = new Date(Date.now() + dias * 864e5); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  const limpiaForma = s => String(s).replace(/[^\p{L}\p{M}’'᾿]/gu, '');

  // ================================================================ voz
  // voces griegas: por idioma («el», «el-GR») o, en Linux (speech-dispatcher), a veces sólo por el nombre
  const vocesGriegas = () => (window.speechSynthesis?.getVoices() || [])
    .filter(v => /^el(\b|-|_)/i.test(v.lang) || /greek|ελλην/i.test(v.name))
    .sort((a, b) => /espeak/i.test(a.name) - /espeak/i.test(b.name));   // eSpeak, la más robótica, al final
  function hablar(texto, reintento) {
    const ss = window.speechSynthesis;
    if (!ss) return avisar('Este navegador no puede leer en voz alta.');
    const voces = vocesGriegas();
    if (!voces.length && !reintento && !ss.getVoices().length) {     // la lista de voces llega tarde en algunos navegadores
      let hecho = false; const otraVez = () => { if (!hecho) { hecho = true; hablar(texto, true); } };
      ss.addEventListener('voiceschanged', otraVez, { once: true });
      return setTimeout(otraVez, 1200);
    }
    if (!voces.length) return avisar('No hay una voz griega disponible en el navegador. Windows, macOS, Android o iOS: añade «Griego» en la configuración de voz. Linux: instala speech-dispatcher y espeak-ng (en Chrome o Chromium, ábrelo además con --enable-speech-dispatcher). Mientras, guíate por la transcripción.', 9000);
    const u = new SpeechSynthesisUtterance(texto);
    u.voice = voces[0]; u.lang = voces[0].lang || 'el-GR'; u.rate = 0.75;
    ss.cancel(); ss.speak(u);
  }

  // ================================================================ sección del panel
  function pronunciacionHtml(forma) {
    const f = G.fonetica(forma); if (!f) return '';
    return `<p class="silabas" lang="grc">${f.silabas.map((s, i) => i === f.tonica ? `<b>${esc(s)}</b>` : esc(s)).join('<span class="punto">·</span>')}
        <button class="bEscuchar" data-t="${esc(f.monotonico)}" title="Escuchar con la voz griega (moderna) de tu sistema">▶</button></p>
      <p class="tenue">${f.acento ? `<b>${f.acento.nombre}</b>: ${f.acento.explicacion}` : 'átona'} · se translitera <i>${esc(f.transliteracion)}</i></p>
      <table class="pron">${f.sistemas.map(s => `<tr title="${esc(s.nota)}"><th>${esc(s.nombre)}</th><td>[${esc(s.afi)}]</td></tr>`).join('')}</table>
      ${f.notas.length ? '<ul class="notasPron">' + f.notas.map(n => `<li>${esc(n)}</li>`).join('') + '</ul>' : ''}
      <details class="mini"><summary>¿Qué es cada pronunciación y cómo se leen los símbolos?</summary>
        ${f.sistemas.map(s => `<p><b>${esc(s.nombre)}.</b> ${esc(s.nota)}</p>`).join('')}
        <p>Símbolos (AFI): <b>ˈ</b> va antes de la sílaba tónica; <b>ː</b> alarga la vocal; <b>θ</b> como la z de España; <b>ð</b> como la d de «nada»;
        <b>ɣ</b> como la g de «lago»; <b>ʝ</b> casi una y; <b>x</b> como la j; <b>ç</b> una j suave ante e/i; <b>y</b> es una i con los labios redondeados (la ü alemana);
        <b>β</b> y <b>ɸ</b>, b y f hechas con los dos labios; <b>ŋ</b> la n de «tengo»; <b>ɛ</b>/<b>ɔ</b> e y o abiertas; <b>tʰ pʰ kʰ</b> con un soplo de aire.</p>
        <p>El botón ▶ usa la voz griega de tu sistema, que lee como el griego moderno.</p></details>`;
  }
  function morfologiaHtml(forma, f) {
    const m = G.morfologia(f.an);
    const filas = [];
    for (const c of ['cat', 'tiempo', 'modo', 'voz', 'persona', 'numero', 'caso', 'genero', 'grado'])
      for (const v of [].concat(m[c] ?? [])) if (v !== null && v !== '') filas.push([c, v]);
    let h = '<div class="morf">' + filas.map(([c, v]) => {
      const nombre = G.NOMBRES[c]?.[v] || v, ex = G.EXPL[c]?.[v];
      return ex ? `<details><summary><span class="campo">${ETIQ[c]}</span> ${esc(nombre)}</summary><div>${ex}</div></details>`
        : `<div class="sinEx"><span class="campo">${ETIQ[c]}</span> ${esc(nombre)}</div>`;
    }).join('') + '</div>';
    if (m.sub && G.NOMBRES.cat[m.cat]) h += `<p class="tenue">${esc(G.NOMBRES.cat[m.cat])} ${esc(m.sub)}</p>`;
    if (m.rige) {
      const r = m.rige.replace('.', '');
      h += `<p>Rige <b>${esc(G.NOMBRES.caso[r] || G.NOMBRES.modo[r === 'subj' ? 'subj' : r] || m.rige)}</b>${G.EXPL.caso[r] ? ': ' + G.EXPL.caso[r].split('. ')[0] + '.' : '.'}</p>`;
    }
    if (m.notas.length) h += `<p class="campo">Notas del análisis</p><ul class="notasMorf">` + m.notas.map(n => {
      const e = G.EXPL_NOTAS.find(([rx]) => rx.test(n));
      return `<li>${esc(n)}${e ? `<br><span class="tenue">${e[1]}</span>` : ''}</li>`;
    }).join('') + '</ul>';
    const p = G.pistas(forma, m);
    if (p.length) h += `<p class="campo">Cómo se reconoce</p><ul class="pistas">${p.map(x => `<li>${x}</li>`).join('')}</ul>`;
    return { html: h, m };
  }
  let rangos = null;
  function frecuencia(lema) {
    if (!rangos) {
      const arr = [...E.indiceLema.entries()].filter(([k]) => /[Ͱ-Ͽἀ-῿]/.test(k) && !/^vo(x|ces) /.test(k))
        .map(([k, v]) => [k, v.length]).sort((a, b) => b[1] - a[1]);
      rangos = new Map(arr.map(([k, c], i) => [k, { c, r: i + 1 }])); rangos.total = arr.length;
    }
    return rangos.get(lema) ? { ...rangos.get(lema), total: rangos.total } : null;
  }
  function formasHtml(lema) {
    const ap = E.indiceLema.get(lema) || [], grupos = new Map();
    for (const a of ap) {
      const k = G.sinMarcas(limpiaForma(a.tok));
      if (!grupos.has(k)) grupos.set(k, { tok: limpiaForma(a.tok), an: (E.analisis[a.t][a.w] || {}).an || '', ap: [] });
      grupos.get(k).ap.push(a);
    }
    if (grupos.size < 2 && ap.length < 2) return '';
    return `<p class="tenue">${grupos.size} ${grupos.size === 1 ? 'forma' : 'formas distintas'} en ${ap.length} apariciones. Compáralas: es el paradigma vivo de esta palabra. Clic para ir a una.</p><ul class="formas">` +
      [...grupos.values()].sort((x, y) => y.ap.length - x.ap.length).map(g =>
        `<li data-t="${g.ap[0].t}" data-n="${g.ap[0].n}" data-w="${g.ap[0].w}"><span lang="grc">${esc(g.tok)}</span>
          <span class="tenue">${esc(g.an.split(';').slice(1).join(';').replace(/\(.*$/, '').trim())}</span><span class="chip">${g.ap.length}</span></li>`).join('') + '</ul>';
  }

  // barra bajo el título de la palabra: vocabulario y modo estudio
  function barra(f, forma, donde) {
    const enVocab = f && E.vocab.e[f.lemma];
    return `<div class="barraApr">
      ${f ? `<button class="bVocab${enVocab ? ' activo' : ''}" data-lema="${esc(f.lemma)}" data-ej="${esc(JSON.stringify({ ...donde, forma }))}"
        title="${enVocab ? 'Está en tu vocabulario (clic para quitarla)' : 'Añadirla a tu vocabulario para repasarla'}">${enVocab ? '★ en mi vocabulario' : '☆ a mi vocabulario'}</button>` : ''}
      <label title="Oculta el análisis, la glosa y las traducciones hasta que lo pidas, para intentar analizar la palabra tú primero">
        <input type="checkbox" class="chkEstudio"${prefs.estudio ? ' checked' : ''}> modo estudio</label>
      <button class="bRevelar">Mostrar el análisis</button></div>`;
  }
  function seccion(f, forma, cabezaLexico) {
    let h = det('pron', 'Pronunciación', pronunciacionHtml(forma));
    if (!f) return h;
    const { html, m } = morfologiaHtml(forma, f);
    const fr = frecuencia(f.lemma);
    let rv = det('morf', 'Análisis explicado', html);
    rv += det('parad', 'Paradigma modelo', G.paradigma(limpiaForma(forma), m, cabezaLexico), 'paradigma');
    rv += det('formas', `Formas de ${esc(G.primera(f.lemma) || f.lemma)} en los textos`, formasHtml(f.lemma));
    if (fr) rv += `<p class="frec tenue">Frecuencia: ${fr.c} ${fr.c === 1 ? 'vez' : 'veces'} en los dos textos · puesto ${fr.r} de ${fr.total} lemas${fr.r <= 60 ? ' · <b>conviene saberla de memoria</b>' : ''}.</p>`;
    return h + `<div class="rv">${rv}</div>`;
  }
  function montar(cont) {
    $('#inspector').classList.toggle('estudio', !!prefs.estudio);
    $('#inspector').classList.remove('revelado');
    $$('details.apr', cont).forEach(d => d.ontoggle = () => { prefs.aprender = { ...(prefs.aprender || {}), [d.dataset.k]: d.open }; guardarPrefs(); });
    $$('.bEscuchar', cont).forEach(b => b.onclick = () => hablar(b.dataset.t));
    $$('.formas li', cont).forEach(li => li.onclick = () => irAPalabra(li.dataset.t, +li.dataset.n, +li.dataset.w, true));
    const chk = $('.chkEstudio', cont);
    if (chk) chk.onchange = () => { prefs.estudio = chk.checked; guardarPrefs(); $('#inspector').classList.toggle('estudio', chk.checked); };
    const rev = $('.bRevelar', cont);
    if (rev) rev.onclick = () => $('#inspector').classList.add('revelado');
    const bv = $('.bVocab', cont);
    if (bv) bv.onclick = () => {
      const lema = bv.dataset.lema;
      if (E.vocab.e[lema]) { quitarVocab(lema); avisar('Quitada de tu vocabulario.'); }
      else { agregarVocab(lema, JSON.parse(bv.dataset.ej)); avisar('Añadida a tu vocabulario: se repasa en «Estudiar».'); }
      const en = !!E.vocab.e[lema];
      bv.classList.toggle('activo', en); bv.textContent = en ? '★ en mi vocabulario' : '☆ a mi vocabulario';
    };
  }

  // ================================================================ vocabulario (vocabulario.md)
  const CAMPOS = ['glosa', 'caja', 'repasar', 'forma', 'ejemplo'];
  const INTERVALOS = [1, 2, 4, 8, 16, 32];   // días hasta el próximo repaso según la caja (sistema Leitner)
  function campos(e) {
    const o = {}, libres = [];
    for (const l of e.cuerpo.split('\n')) {
      const m = l.match(/^-\s*(glosa|caja|repasar|forma|ejemplo):\s*(.*)$/);
      if (m) o[m[1]] = m[2].trim(); else libres.push(l);
    }
    o.caja = Math.min(6, Math.max(1, +o.caja || 1)); o.repasar = o.repasar || hoy();
    o.libres = libres.join('\n').trim();
    return o;
  }
  function escribirCampos(e, o) {
    e.cuerpo = CAMPOS.filter(k => o[k] !== undefined && o[k] !== '').map(k => `- ${k}: ${o[k]}`).join('\n') + (o.libres ? '\n\n' + o.libres : '');
  }
  const guardarVocab = () => { Almacen.programar(ARCH.vocab, () => serEntradas(E.vocab)); pintarContador(); };
  // glosa para la tarjeta: la del léxico o, si no hay entrada, las traducciones más usadas en los textos
  function glosaDe(lema) {
    const lx = lexDe(lema);
    if (lx && lx.glosa) return lx.glosa;
    const cuenta = new Map();
    for (const a of E.indiceLema.get(lema) || []) {
      const g = ((E.analisis[a.t] || [])[a.w] || {}).gl;
      if (g) cuenta.set(g, (cuenta.get(g) || 0) + 1);
    }
    return [...cuenta.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0]).join(' · ');
  }
  function agregarVocab(lema, ej) {
    if (E.vocab.e[lema]) return;
    const e = { head: lema, glosa: '', cuerpo: '' };
    escribirCampos(e, { glosa: glosaDe(lema), caja: 1, repasar: hoy(), forma: ej?.forma ? limpiaForma(ej.forma) : '', ejemplo: ej && ej.w != null ? `${ej.t} ${ej.n} w${ej.w}` : '' });
    E.vocab.e[lema] = e; E.vocab.orden.push(lema);
    guardarVocab();
  }
  function quitarVocab(lema) { delete E.vocab.e[lema]; E.vocab.orden = E.vocab.orden.filter(k => k !== lema); guardarVocab(); }
  const pendientes = () => E.vocab.orden.filter(k => campos(E.vocab.e[k]).repasar <= hoy());
  function pintarContador() {
    const b = $('#bEstudiar'); if (!b || !E.vocab) return;
    const n = pendientes().length;
    b.innerHTML = 'Estudiar' + (n ? ` <span class="globo">${n}</span>` : '');
    b.title = n ? `${n} palabras para repasar hoy` : 'Repasar vocabulario y practicar el análisis';
  }

  // contexto: unas palabras alrededor de la palabra, resaltada
  function contexto(t, n, w, radio = 9) {
    const tx = texto(t), b = tx && tx.bloques.find(x => x.n === n); if (!b) return '';
    const toks = b.griego.flatMap(l => [...l, [' ', null]]);
    const i = Math.max(0, toks.findIndex(([, x]) => x === w));
    let cuenta = 0, a = i, z = i;
    while (a > 0 && cuenta < radio) { a--; if (toks[a][1] !== null) cuenta++; }
    cuenta = 0;
    while (z < toks.length - 1 && cuenta < radio) { z++; if (toks[z][1] !== null) cuenta++; }
    return (a > 0 ? '… ' : '') + toks.slice(a, z + 1).map(([tok, x]) => x === w ? `<mark>${esc(tok.trim())}</mark>${/\s$/.test(tok) ? ' ' : ''}` : esc(tok)).join('').trim() + (z < toks.length - 1 ? ' …' : '');
  }
  function lugar(t, n) { return `${t === 'kosmopoiia' ? 'PGM XIII.' : 'PGM IV.'}${n}`; }

  // ================================================================ diálogo «Estudiar»
  let pestana = 'repaso';
  function abrir(cual) {
    const d = $('#dlgEstudio');
    if (cual) pestana = cual;
    d.innerHTML = `<div class="cabeza"><h2>Estudiar griego</h2>
        <nav class="pestanasE">${[['repaso', 'Repasar vocabulario'], ['practica', 'Practicar el análisis'], ['vocab', 'Mi vocabulario']]
          .map(([k, t]) => `<button data-pe="${k}"${k === pestana ? ' class="activo"' : ''}>${t}</button>`).join('')}</nav>
        <form method="dialog"><button>Cerrar</button></form></div><div id="cuerpoEstudio"></div>`;
    $$('[data-pe]', d).forEach(b => b.onclick = () => { pestana = b.dataset.pe; abrir(); });
    ({ repaso: repasoIniciar, practica: practicaIniciar, vocab: vocabPintar })[pestana]();
    if (!d.open) d.showModal();
  }

  // ---------- repaso espaciado
  let cola = [], actual = null, mostrado = false, hechas = 0;
  function repasoIniciar() {
    cola = pendientes().sort(() => Math.random() - .5); hechas = 0; repasoSiguiente();
  }
  function repasoSiguiente() {
    const c = $('#cuerpoEstudio'); actual = cola.shift(); mostrado = false;
    if (!actual) {
      const total = E.vocab.orden.length;
      c.innerHTML = `<div class="tarjeta fin"><p>${hechas ? `¡Listo! Repasaste ${hechas} ${hechas === 1 ? 'palabra' : 'palabras'}.` : total ? 'No tienes palabras pendientes hoy.' : 'Tu vocabulario está vacío.'}</p>
        <p class="tenue">${total ? `Tienes ${total} palabras; la próxima vuelve ${proxima()}.` : 'Haz clic en una palabra griega del texto y pulsa «☆ a mi vocabulario», o añade las más frecuentes desde «Mi vocabulario».'}</p>
        <p><button data-ir="practica">Practicar el análisis</button> <button data-ir="vocab">Ver mi vocabulario</button></p></div>`;
      $$('[data-ir]', c).forEach(b => b.onclick = () => { pestana = b.dataset.ir; abrir(); });
      return;
    }
    const e = E.vocab.e[actual], o = campos(e), m = (o.ejemplo || '').match(/^(\w+) (\d+) w(\d+)$/);
    const ctx = m ? contexto(m[1], +m[2], +m[3]) : '';
    const fila = m && E.analisis[m[1]]?.[+m[3]];
    const fon = G.fonetica(G.primera(actual) || actual);
    const tr = m && E.trad[m[1]]?.b[+m[2]];
    c.innerHTML = `<div class="tarjeta">
      <p class="tenue">${cola.length + 1} por repasar · caja ${o.caja} de 6</p>
      <p class="lemaG" lang="grc">${esc(e.head)} ${fon ? `<button class="bEscuchar" data-t="${esc(fon.monotonico)}">▶</button>` : ''}</p>
      ${ctx ? `<p class="ctx" lang="grc">${ctx}<br><small class="tenue">${lugar(m[1], +m[2])}</small></p>` : ''}
      <p class="tenue">¿Qué significa? ${fila ? '¿Y qué forma es la del ejemplo?' : ''}</p>
      <div class="dorso" hidden>
        <p class="glosaG">${esc(o.glosa || glosaDe(actual))}</p>
        ${o.glosa && fila && !o.glosa.includes(fila.gl) ? `<p class="tenue">en el ejemplo: <i>${esc(fila.gl)}</i></p>` : ''}
        ${fila ? `<p><span lang="grc">${esc(limpiaForma(o.forma || fila.form))}</span>: <span class="tenue">${esc(fila.an.split(';').slice(1).join(';').trim())}</span> — <i>${esc(fila.gl)}</i></p>` : ''}
        ${fon ? `<p class="tenue">[${esc(fon.sistemas[1].afi)}] koiné · [${esc(fon.sistemas[0].afi)}] erasmiana</p>` : ''}
        ${tr ? `<p class="trEj"><small>Tu traducción del bloque:</small> «${esc(quitarNotas(tr.texto).replace(/^### .*$/gm, '').trim().slice(0, 220))}…»</p>` : ''}
        ${o.libres ? `<div class="tenue">${md2html(o.libres)}</div>` : ''}
      </div>
      <p class="botonesRep"><button class="bMostrar">Mostrar <kbd>espacio</kbd></button>
        <span class="califica" hidden><button data-c="0">Otra vez <kbd>1</kbd></button><button data-c="1">Difícil <kbd>2</kbd></button><button data-c="2">La sabía <kbd>3</kbd></button></span></p></div>`;
    $$('.bEscuchar', c).forEach(b => b.onclick = () => hablar(b.dataset.t));
    $('.bMostrar', c).onclick = repasoMostrar;
    $$('[data-c]', c).forEach(b => b.onclick = () => repasoCalificar(+b.dataset.c));
  }
  function repasoMostrar() {
    const c = $('#cuerpoEstudio'); mostrado = true;
    $('.dorso', c).hidden = false; $('.bMostrar', c).hidden = true; $('.califica', c).hidden = false;
  }
  function repasoCalificar(q) {
    const e = E.vocab.e[actual]; if (!e) return repasoSiguiente();
    const o = campos(e);
    if (q === 0) { o.caja = 1; o.repasar = hoy(); cola.push(actual); }        // vuelve al final de esta sesión
    else if (q === 1) { o.repasar = hoy(1); }
    else { o.caja = Math.min(6, o.caja + 1); o.repasar = hoy(INTERVALOS[o.caja - 1]); }
    escribirCampos(e, o); guardarVocab(); hechas++;
    repasoSiguiente();
  }
  function proxima() {
    const f = E.vocab.orden.map(k => campos(E.vocab.e[k]).repasar).sort()[0];
    if (!f) return '—';
    const d = Math.round((new Date(f) - new Date(hoy())) / 864e5);
    return d <= 0 ? 'hoy' : d === 1 ? 'mañana' : `en ${d} días (${f})`;
  }

  // ---------- mi vocabulario
  function vocabPintar() {
    const c = $('#cuerpoEstudio');
    const filas = E.vocab.orden.map(k => {
      const o = campos(E.vocab.e[k]), fr = frecuencia(k);
      return `<tr><td lang="grc">${esc(E.vocab.e[k].head)}</td><td>${esc(o.glosa)}</td><td>${o.caja}</td><td>${o.repasar <= hoy() ? '<b>hoy</b>' : esc(o.repasar)}</td>
        <td class="tenue">${fr ? fr.c : ''}</td><td><button class="quitar" data-k="${esc(k)}" title="Quitar">✕</button></td></tr>`;
    }).join('');
    // las más frecuentes que aún no están (una sola vez cada palabra: el análisis lematiza el artículo como «ὁ» y como «ὁ, ἡ, τό»)
    const ya = new Set(E.vocab.orden.map(k => normG(G.primera(k) || k)));
    const sug = [...E.indiceLema.keys()].map(k => [k, frecuencia(k)]).filter(([k, fr]) => fr && !/^\(|^vox/.test(k))
      .sort((a, b) => a[1].r - b[1].r)
      .filter(([k]) => { const p = normG(G.primera(k) || k); if (ya.has(p)) return false; ya.add(p); return true; }).slice(0, 24);
    c.innerHTML = `<p class="tenue">Se guarda en <code>vocabulario.md</code> (en git, como la traducción). Cada palabra pasa por 6 cajas: si la sabes, sube de caja y vuelve más tarde (1, 2, 4, 8, 16 y 32 días); si no, vuelve a la primera.</p>
      ${filas ? `<table class="vocab"><tr><th>lema</th><th>glosa</th><th>caja</th><th>repasar</th><th title="apariciones en los textos">frec.</th><th></th></tr>${filas}</table>`
        : '<p>Todavía no hay palabras. Añade las más frecuentes:</p>'}
      <h3>Las más frecuentes que aún no están</h3>
      <p class="tenue">Con las 100 palabras más frecuentes se lee buena parte de estos textos.</p>
      <ul class="sugerencias">${sug.map(([k, fr]) => `<li><button data-add="${esc(k)}" title="Añadir">+</button> <span lang="grc">${esc(k)}</span> <span class="tenue">${esc(glosaDe(k).slice(0, 50))} · ${fr.c}×</span></li>`).join('')}</ul>
      ${sug.length ? '<p><button class="addTodas">Añadir estas 24</button></p>' : ''}`;
    $$('.quitar', c).forEach(b => b.onclick = () => { quitarVocab(b.dataset.k); vocabPintar(); });
    const add = k => { const a = E.indiceLema.get(k)[0]; agregarVocab(k, { ...a, forma: a.tok }); };
    $$('[data-add]', c).forEach(b => b.onclick = () => { add(b.dataset.add); vocabPintar(); });
    const t = $('.addTodas', c); if (t) t.onclick = () => { sug.forEach(([k]) => add(k)); vocabPintar(); };
  }

  // ---------- ejercicios de análisis
  const TIPOS = {
    finito: { t: 'verbos conjugados', campos: ['tiempo', 'modo', 'voz', 'persona', 'numero'] },
    part: { t: 'participios', campos: ['tiempo', 'voz', 'caso', 'genero', 'numero'] },
    inf: { t: 'infinitivos', campos: ['tiempo', 'voz'] },
    nominal: { t: 'sustantivos y adjetivos', campos: ['caso', 'genero', 'numero'] },
    pron: { t: 'artículos y pronombres', campos: ['caso', 'genero', 'numero'] },
  };
  function tipoDe(m) {
    if (m.vm) return null;
    if (['ind', 'subj', 'opt', 'imper'].includes(m.modo) && m.tiempo && m.persona && m.numero.length) return 'finito';
    if (m.modo === 'part' && m.tiempo && m.caso.length) return 'part';
    if (m.modo === 'inf' && m.tiempo) return 'inf';
    if (['sustantivo', 'adjetivo', 'nombre'].includes(m.cat) && m.caso.length && m.numero.length) return 'nominal';
    if (['articulo', 'pronombre'].includes(m.cat) && m.caso.length) return 'pron';
    return null;
  }
  let banco = null;
  function bancoDe() {
    if (banco) return banco;
    banco = [];
    for (const t of E.textos) for (const b of t.bloques) for (const lin of b.griego) for (const [tok, w] of lin) {
      if (w === null) continue;
      const f = E.analisis[t.id]?.[w]; if (!f) continue;
      const m = G.morfologia(f.an), tipo = tipoDe(m);
      if (tipo) banco.push({ t: t.id, n: b.n, w, tok, f, m, tipo });
    }
    return banco;
  }
  const est = () => prefs.practica || (prefs.practica = {});
  let preg = null, racha = 0;
  function practicaIniciar() {
    const c = $('#cuerpoEstudio'), cfg = prefs.practicaCfg || { tipo: 'finito', texto: 'todos' };
    c.innerHTML = `<div class="filtros"><label>Practicar <select id="pTipo">${Object.entries(TIPOS).map(([k, v]) => `<option value="${k}"${k === cfg.tipo ? ' selected' : ''}>${v.t}</option>`).join('')}<option value="todo"${cfg.tipo === 'todo' ? ' selected' : ''}>de todo</option></select></label>
      <label>en <select id="pTexto"><option value="todos">los dos textos</option>${E.textos.map(t => `<option value="${t.id}"${cfg.texto === t.id ? ' selected' : ''}>${esc(t.titulo)}</option>`).join('')}</select></label>
      <span class="tenue" id="pMarcador"></span></div><div id="pregunta"></div><div id="debiles" class="tenue"></div>`;
    $('#pTexto').value = cfg.texto;
    $('#pTipo').onchange = $('#pTexto').onchange = () => { prefs.practicaCfg = { tipo: $('#pTipo').value, texto: $('#pTexto').value }; guardarPrefs(); nuevaPregunta(); };
    nuevaPregunta();
  }
  function nuevaPregunta() {
    const tipo = $('#pTipo').value, tx = $('#pTexto').value;
    const pool = bancoDe().filter(x => (tipo === 'todo' || x.tipo === tipo) && (tx === 'todos' || x.t === tx));
    const q = $('#pregunta');
    if (!pool.length) { q.innerHTML = '<p>No hay palabras de ese tipo.</p>'; return; }
    preg = pool[Math.floor(Math.random() * pool.length)];
    const campos = TIPOS[preg.tipo].campos.filter(k => [].concat(preg.m[k] ?? []).length);
    const opciones = k => k === 'persona' ? [[1, '1.ª'], [2, '2.ª'], [3, '3.ª']] : Object.entries(G.NOMBRES[k]);
    q.innerHTML = `<p class="ctx" lang="grc">${contexto(preg.t, preg.n, preg.w)}<br><small class="tenue">${lugar(preg.t, preg.n)} · ${TIPOS[preg.tipo].t}</small></p>
      <p class="formaP" lang="grc">${esc(limpiaForma(preg.tok))} <button class="bEscuchar" data-t="${esc(G.monotonico(limpiaForma(preg.tok)))}">▶</button></p>
      <div class="campos">
        <label>Lema <input id="pLema" type="text" lang="grc" placeholder="(opcional) forma de diccionario" autocomplete="off"></label>
        ${campos.map(k => `<label>${ETIQ[k]} <select data-campo="${k}"><option value="">—</option>${opciones(k).map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select></label>`).join('')}
      </div>
      <p><button class="bComprobar">Comprobar <kbd>Enter</kbd></button> <button class="bPista">Pista: la glosa</button> <button class="bSaltar">Otra palabra</button></p>
      <div class="resultado"></div>`;
    $$('.bEscuchar', q).forEach(b => b.onclick = () => hablar(b.dataset.t));
    $('.bComprobar', q).onclick = comprobar;
    $('.bSaltar', q).onclick = nuevaPregunta;
    $('.bPista', q).onclick = () => { $('.resultado', q).innerHTML = `<p class="tenue">Glosa: <i>${esc(preg.f.gl)}</i></p>`; };
    pintarDebiles();
    $('[data-campo]', q)?.focus();
  }
  function correcto(k, resp, m) {
    const ok = [].concat(m[k]).map(String);
    if (k === 'voz') {
      if (ok.includes('mp')) return ['mp', 'med', 'pas'].includes(resp);
      if (resp === 'mp' && !['aor', 'fut'].includes(m.tiempo)) return ok.includes('med') || ok.includes('pas');
    }
    return ok.includes(String(resp));
  }
  function comprobar() {
    const q = $('#pregunta'); if (!preg || q.dataset.hecho === preg.w + preg.t) return nuevaPregunta();
    q.dataset.hecho = preg.w + preg.t;
    const m = preg.m, s = est(); let bien = 0, total = 0;
    for (const sel of $$('[data-campo]', q)) {
      const k = sel.dataset.campo, ok = correcto(k, sel.value, m);
      total++; if (ok) bien++;
      s[k] = s[k] || [0, 0]; s[k][1]++; if (ok) s[k][0]++;
      sel.classList.add(ok ? 'bien' : 'mal');
      if (!ok) sel.insertAdjacentHTML('afterend', `<span class="corr">${[].concat(m[k]).map(v => k === 'persona' ? v + '.ª' : G.NOMBRES[k][v]).join(' o ')}</span>`);
    }
    const lemaIn = $('#pLema').value.trim();
    if (lemaIn) {
      const ok = m.lema.split(/[,/(]/).some(x => G.sinMarcas(x.trim()).replace(/[^α-ω]/g, '') === G.sinMarcas(lemaIn).replace(/[^α-ω]/g, ''));
      total++; if (ok) bien++;
      s.lema = s.lema || [0, 0]; s.lema[1]++; if (ok) s.lema[0]++;
      $('#pLema').classList.add(ok ? 'bien' : 'mal');
    }
    guardarPrefs();
    racha = bien === total ? racha + 1 : 0;
    $('#pMarcador').textContent = racha > 1 ? `${racha} palabras seguidas sin errores` : '';
    const mh = morfologiaHtml(limpiaForma(preg.tok), preg.f);
    $('.resultado', q).innerHTML = `<p class="${bien === total ? 'okR' : 'malR'}">${bien === total ? '¡Exacto!' : `${bien} de ${total}`}</p>
      <p><b lang="grc">${esc(m.lema)}</b> · ${esc(preg.f.an.split(';').slice(1).join(';').trim())} — <i>${esc(preg.f.gl)}</i></p>
      <details><summary>Explicación</summary>${mh.html}</details>
      <p><button class="bSig">Siguiente <kbd>Enter</kbd></button> <button class="bVer">Ver en el texto</button></p>`;
    $('.bSig', q).onclick = nuevaPregunta;
    $('.bVer', q).onclick = () => { $('#dlgEstudio').close(); irAPalabra(preg.t, preg.n, preg.w, true); };
    $('.bSig', q).focus();
    pintarDebiles();
  }
  function pintarDebiles() {
    const s = est(), d = $('#debiles'); if (!d) return;
    const fil = Object.entries(s).filter(([, [, t]]) => t >= 3).map(([k, [b, t]]) => [k, Math.round(100 * b / t), t]).sort((a, b) => a[1] - b[1]);
    d.innerHTML = fil.length ? 'Tus aciertos hasta ahora: ' + fil.map(([k, p, t]) => `${k === 'lema' ? 'lema' : ETIQ[k].toLowerCase()} ${p}% <small>(${t})</small>`).join(' · ') + ` <button class="bBorrarEst" title="Empezar de cero">↺</button>` : '';
    const b = $('.bBorrarEst', d); if (b) b.onclick = () => { prefs.practica = {}; guardarPrefs(); pintarDebiles(); };
  }

  function teclas(e) {
    const d = $('#dlgEstudio'); if (!d.open) return false;
    if (pestana === 'repaso' && actual && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName)) {
      if (e.key === ' ' && !mostrado) { e.preventDefault(); repasoMostrar(); return true; }
      if (mostrado && ['1', '2', '3'].includes(e.key)) { e.preventDefault(); repasoCalificar(+e.key - 1); return true; }
    }
    if (pestana === 'practica' && e.key === 'Enter' && !/BUTTON/.test(document.activeElement?.tagName)) { e.preventDefault(); comprobar(); return true; }
    return false;
  }
  function iniciar() {
    try { window.speechSynthesis?.getVoices(); } catch (e) { /* sin voz */ }
    $('#bEstudiar').onclick = () => abrir();
    pintarContador();
  }

  return { barra, seccion, montar, abrir, iniciar, teclas, agregarVocab, quitarVocab, campos, hablar };
})();
