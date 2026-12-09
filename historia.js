/* Historia de la palabra: cuántas veces y dónde aparece cada lema del léxico en el griego antiguo,
   por etapas (de Homero al siglo IV, con la Septuaginta, el Nuevo Testamento, Filón, el hermetismo
   y Plotino), con pasajes de ejemplo. Los datos (datos/usos.json) los genera tools/usos.py a partir
   del corpus GLAUx; se cargan la primera vez que hacen falta. Usa esc() de app.js. */
'use strict';

const Historia = (() => {
  let datos = null, cargando = null;
  function cargar() {
    if (datos) return Promise.resolve(datos);
    if (!cargando) cargando = fetch('datos/usos.json').then(r => r.ok ? r.json() : null).then(d => (datos = d)).catch(() => null);
    return cargando;
  }
  // advertencias cuando el lema del corpus mezcla palabras distintas
  const NOTAS = { 'χράομαι': 'El recuento incluye χράω, «dar un oráculo», que GLAUx no siempre separa de χράομαι.' };
  const fmt = n => n.toLocaleString('es-MX');
  const marca = s => esc(s).replace(/⟦(.*?)⟧/g, '<mark>$1</mark>');

  function html(clave) {
    if (!datos) return '';
    const u = datos.lemas[clave];
    if (!u) return '';
    if (!u.total) return `<p class="tenue">No aparece en el corpus de comparación (GLAUx: de Homero al siglo IV, unos 20 millones de palabras). Es, con toda probabilidad, una palabra exclusiva de los papiros mágicos o un hápax.</p>`;
    const ets = datos.etapas.filter(e => u.et[e.k]);
    const max = Math.max(...ets.map(e => u.et[e.k].por10k));
    const otros = [...new Set((u.lemaGlaux || []).map(l => l.toLowerCase()))].filter(l => l !== clave.toLowerCase());
    let h = `<p class="resumenH">${fmt(u.total)} apariciones · primera en el corpus: <b>${esc(u.primera)}</b>${otros.length ? ` · <span title="Formas de lema con que el corpus registra esta palabra">en GLAUx: <span lang="grc">${otros.map(esc).join(', ')}</span></span>` : ''}${u.aprox ? ' · <span title="No hubo coincidencia exacta del lema; se buscó sin acentos">búsqueda aproximada</span>' : ''}</p>
${NOTAS[clave] ? `<p class="tenue">${esc(NOTAS[clave])}</p>` : ''}
      <table class="etapas">${datos.etapas.map(e => {
        const v = u.et[e.k];
        return `<tr${v ? '' : ' class="vacia"'} title="${esc(e.d)} · ${fmt(e.palabras)} palabras en el corpus">
          <th>${esc(e.n)}${v && !['lxx', 'nt'].includes(e.k) ? `<div class="autores">${v.autores.slice(0, 3).map(([a, c]) => `${esc(a)} ${c}`).join(' · ')}</div>` : ''}</th>
          <td class="num">${v ? fmt(v.c) : '—'}</td>
          <td class="barra">${v ? `<span style="width:${Math.max(2, 72 * v.por10k / max).toFixed(0)}%"></span><small>${v.por10k.toLocaleString('es-MX')}</small>` : ''}</td></tr>`;
      }).join('')}</table>
      <p class="tenue leyenda">La barra es la frecuencia por cada 10 000 palabras de esa etapa, para poder comparar corpus de tamaños muy distintos.</p>`;
    for (const e of ets) {
      const v = u.et[e.k];
      h += `<details class="pasajes"><summary>${esc(e.n)} <span class="tenue">· ${fmt(v.c)}</span></summary>
        ${!['lxx', 'nt'].includes(e.k) ? `<p class="tenue">${v.autores.map(([a, c]) => `${esc(a)} ${c}`).join(' · ')}</p>` : ''}
        <ul>${v.ej.map(([ref, ctx]) => `<li><span class="ref">${esc(ref)}</span> <span lang="grc">${marca(ctx)}</span></li>`).join('')}</ul>
        ${v.refs && v.refs.length > v.ej.length ? `<p class="refs"><b>Todas las citas:</b> ${v.refs.map(esc).join(' · ')}${v.masRefs ? ` <i>y ${v.masRefs} más</i>` : ''}</p>` : ''}
      </details>`;
    }
    h += `<p class="tenue fuenteH">Fuente: corpus <a href="https://glaux.be" target="_blank" rel="noopener">GLAUx</a> (KU Leuven), lematizado automáticamente: puede haber errores de lema y no están todos los textos (faltan, por ejemplo, Proclo y Damascio, y los propios PGM). Los Salmos de la LXX van con su numeración griega. Para un estudio a fondo, contrasta con el TLG.</p>`;
    return h;
  }

  // rellena los contenedores .historia[data-k] que haya dentro de «cont»
  function pintar(cont) {
    const cajas = [...cont.querySelectorAll('.historia[data-k]')];
    if (!cajas.length) return;
    const poner = () => cajas.forEach(c => { c.innerHTML = html(c.dataset.k) || '<p class="tenue">Sin datos de uso.</p>'; });
    if (datos) return poner();
    cajas.forEach(c => { c.innerHTML = '<p class="tenue">Cargando…</p>'; });
    cargar().then(d => d ? poner() : cajas.forEach(c => { c.innerHTML = '<p class="tenue">No pude cargar datos/usos.json.</p>'; }));
  }
  const caja = clave => `<div class="historia" data-k="${esc(clave)}"></div>`;
  return { cargar, html, pintar, caja };
})();
