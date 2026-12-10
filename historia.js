/* Historia de la palabra: cuántas veces y dónde aparece cada lema en el griego antiguo, por etapas
   (de Homero al siglo IV, con la Septuaginta, el Nuevo Testamento, Filón, el hermetismo y Plotino),
   con pasajes de ejemplo. Los datos (datos/usos.json.gz) los genera tools/usos.py a partir del corpus
   GLAUx, y el servidor (usos.go) los entrega palabra por palabra en api/usos. Usa esc() y normG() de app.js. */
'use strict';

const Historia = (() => {
  const pedidos = new Map();              // lema → promesa de la respuesta del servidor
  function pedir(lema) {
    if (!pedidos.has(lema)) {
      const n = (lema.match(/[Ͱ-Ͽἀ-῿]+/g) || []).map(normG).join(',');
      const p = fetch(`api/usos?l=${encodeURIComponent(lema)}&n=${encodeURIComponent(n)}`)
        .then(async r => {
          if (r.ok) return r.json();
          let msg = `error ${r.status}`;
          try { msg = (await r.json()).error || msg; } catch (e) { /* no es JSON: sitio estático */ }
          throw new Error(msg);
        });
      p.catch(() => pedidos.delete(lema));     // un fallo no se queda en la caché
      pedidos.set(lema, p);
    }
    return pedidos.get(lema);
  }
  const fmt = n => n.toLocaleString('es-MX');
  const marca = s => esc(s).replace(/⟦(.*?)⟧/g, '<mark>$1</mark>');
  // advertencias cuando el lema del corpus mezcla palabras distintas
  const NOTAS = {
    'χράομαι': 'El recuento incluye χράω, «dar un oráculo», que GLAUx no siempre separa de χράομαι.',
    'δεῖ': 'GLAUx registra δεῖ bajo δέω, y el recuento mezcla δέω «faltar, ser necesario» con δέω «atar».',
  };

  // Nuevo Testamento: cada cita abre el pasaje en el texto griego de la SBL (SBLGNT) en Bible Gateway
  const LIBROS_NT = {
    Mt: 'Matthew', Mc: 'Mark', Lc: 'Luke', Jn: 'John', Hch: 'Acts', Rm: 'Romans', '1Co': '1 Corinthians', '2Co': '2 Corinthians',
    'Gá': 'Galatians', Ef: 'Ephesians', Flp: 'Philippians', Col: 'Colossians', '1Ts': '1 Thessalonians', '2Ts': '2 Thessalonians',
    '1Tm': '1 Timothy', '2Tm': '2 Timothy', Tit: 'Titus', Flm: 'Philemon', Heb: 'Hebrews', Sant: 'James', '1Pe': '1 Peter',
    '2Pe': '2 Peter', '1Jn': '1 John', '2Jn': '2 John', '3Jn': '3 John', Jds: 'Jude', Ap: 'Revelation',
  };
  function cita(ref, etapa) {
    const m = etapa === 'nt' && /^(\S+) (\d+:\d+)$/.exec(ref);
    if (!m || !LIBROS_NT[m[1]]) return esc(ref);
    const url = `https://www.biblegateway.com/passage/?search=${encodeURIComponent(LIBROS_NT[m[1]] + ' ' + m[2])}&version=SBLGNT`;
    return `<a href="${url}" target="_blank" rel="noopener" title="Leer el pasaje (SBLGNT)">${esc(ref)}</a>`;
  }

  function html(d, lema) {
    const u = d.u, clave = d.clave;
    if (!u) return `<p class="tenue">El corpus de comparación no tiene datos para <span lang="grc">${esc(lema)}</span>.</p>`;
    if (!u.total) return `<p class="tenue">No aparece en el corpus de comparación (GLAUx: de Homero al siglo IV, unos 20 millones de palabras). Es, con toda probabilidad, una palabra exclusiva de los papiros mágicos o un hápax.</p>`;
    const ets = d.etapas.filter(e => u.et[e.k]);
    const max = Math.max(...ets.map(e => u.et[e.k].por10k));
    const otros = [...new Set((u.lemaGlaux || []).map(l => l.toLowerCase()))].filter(l => l !== clave.toLowerCase());
    const nota = NOTAS[clave] || (otros.length && /ως$/.test(clave)
      ? `GLAUx registra los adverbios bajo su adjetivo: el recuento es el de ${otros.join(', ')} en todas sus formas.` : '');
    let h = `<p class="resumenH">${fmt(u.total)} apariciones · primera en el corpus: <b>${esc(u.primera)}</b>${otros.length ? ` · <span title="Formas de lema con que el corpus registra esta palabra">en GLAUx: <span lang="grc">${otros.map(esc).join(', ')}</span></span>` : ''}${u.aprox ? ' · <span title="No hubo coincidencia exacta del lema; se buscó sin acentos">búsqueda aproximada</span>' : ''}</p>
      ${nota ? `<p class="tenue">${esc(nota)}</p>` : ''}
      <table class="etapas">${d.etapas.map(e => {
        const v = u.et[e.k];
        return `<tr${v ? '' : ' class="vacia"'} title="${esc(e.d)} · ${fmt(e.palabras)} palabras en el corpus">
          <th>${esc(e.n)}${v && !['lxx', 'nt'].includes(e.k) ? `<div class="autores">${v.autores.slice(0, 3).map(([a, c]) => `${esc(a)} ${fmt(c)}`).join(' · ')}</div>` : ''}</th>
          <td class="num">${v ? fmt(v.c) : '—'}</td>
          <td class="barra">${v ? `<span style="width:${Math.max(2, 72 * v.por10k / max).toFixed(0)}%"></span><small>${v.por10k.toLocaleString('es-MX')}</small>` : ''}</td></tr>`;
      }).join('')}</table>
      <p class="tenue leyenda">La barra es la frecuencia por cada 10 000 palabras de esa etapa, para poder comparar corpus de tamaños muy distintos.</p>`;
    for (const e of ets) {
      const v = u.et[e.k];
      const nRefs = v.refs ? v.refs.length + (v.masRefs || 0) : 0;
      h += `<details class="pasajes"><summary>${esc(e.n)} <span class="tenue">· ${fmt(v.c)}</span></summary>
        ${!['lxx', 'nt'].includes(e.k) ? `<p class="tenue">${v.autores.map(([a, c]) => `${esc(a)} ${fmt(c)}`).join(' · ')}</p>` : ''}
        <ul>${v.ej.map(([ref, ctx]) => `<li><span class="ref">${cita(ref, e.k)}</span> <span lang="grc">${marca(ctx)}</span></li>`).join('')}</ul>
        ${v.refs && v.refs.length > v.ej.length ? `<details class="refs"><summary>${v.masRefs ? `Las primeras ${fmt(v.refs.length)} de ${fmt(nRefs)} citas` : `Todas las citas (${fmt(nRefs)})`}</summary>${v.refs.map(r => cita(r, e.k)).join(' · ')}</details>` : ''}
      </details>`;
    }
    h += `<p class="tenue fuenteH">Fuente: corpus <a href="https://glaux.be" target="_blank" rel="noopener">GLAUx</a> (KU Leuven), lematizado automáticamente: puede haber errores de lema y no están todos los textos (faltan, por ejemplo, Proclo y Damascio, y los propios PGM). Los pasajes son una muestra al azar de cada autor o libro bíblico. Los Salmos de la LXX van con su numeración griega; las citas del Nuevo Testamento abren el texto griego de la SBLGNT. Para un estudio a fondo, contrasta con el TLG.</p>`;
    return h;
  }

  // rellena los contenedores .historia[data-k] que haya dentro de «cont»
  function pintar(cont) {
    for (const c of cont.querySelectorAll('.historia[data-k]')) {
      if (c.dataset.listo) continue;
      const sec = c.closest('details');
      if (sec && !sec.open) {                 // sólo se pide al abrir la sección
        if (!sec.dataset.esperaHistoria) { sec.dataset.esperaHistoria = '1'; sec.addEventListener('toggle', () => sec.open && pintar(sec)); }
        continue;
      }
      c.dataset.listo = '1';
      c.innerHTML = '<p class="tenue">Cargando…</p>';
      pedir(c.dataset.k).then(d => { c.innerHTML = html(d, c.dataset.k); }, e => {
        delete c.dataset.listo;
        c.innerHTML = `<p class="tenue">No pude traer la historia de la palabra (${esc(e.message)}). Necesita el servidor del taller y el archivo <code>datos/usos.json.gz</code>.</p>`;
      });
    }
  }
  const caja = lema => `<div class="historia" data-k="${esc(lema)}"></div>`;
  return { pedir, html, pintar, caja };
})();
