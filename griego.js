/* Griego para estudiar: pronunciación, sílabas y acento, análisis morfológico explicado
   y paradigmas modelo. Sin dependencias y sin tocar el DOM: devuelve datos y HTML.
   Lo usa aprender.js (el panel de la palabra y los ejercicios). */
'use strict';

const Griego = (() => {
  const h = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const sinMarcas = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/ς/g, 'σ');

  // ================================================================ letras, sílabas y acento
  const VOC = 'αεηιουω';
  const DIPT = new Set(['αι', 'ει', 'οι', 'υι', 'αυ', 'ευ', 'ηυ', 'ου', 'ωυ']);
  const MARCA = { '̓': 'suave', '̓': 'suave', '̔': 'aspero', '́': 'agudo', '́': 'agudo', '̀': 'grave', '̀': 'grave',
    '͂': 'circ', 'ͅ': 'isub', '̈': 'dier' };
  // grupos de consonantes que pueden empezar palabra: en la división silábica van juntos con la vocal siguiente
  const INICIALES = new Set(('βδ βλ βρ γδ γλ γμ γν γρ δμ δν δρ θλ θμ θν θρ κλ κμ κν κρ κτ μν πλ πν πρ πτ σβ σγ σθ σκ σμ σπ στ σφ σχ ' +
    'τλ τμ τν τρ φθ φλ φν φρ χθ χλ χμ χν χρ σκλ σκρ σπλ σπρ στρ σφρ σχρ').split(' '));

  function letras(palabra) {   // → [{b: letra base, suave, aspero, agudo, grave, circ, isub, dier, may}]
    const out = [];
    for (const c of String(palabra).normalize('NFD')) {
      const m = MARCA[c];
      if (m) { if (out.length) out.at(-1)[m] = true; continue; }
      if (/[̀-ͯ]/.test(c)) continue;
      const b = c.toLowerCase();
      if (/[α-ως]/.test(b)) out.push({ b: b === 'ς' ? 'σ' : b, may: c !== b });
    }
    return out;
  }
  // segmentos: vocales (simples o diptongos) y consonantes
  function segmentos(palabra) {
    const L = letras(palabra), S = [];
    for (let i = 0; i < L.length; i++) {
      const l = L[i], n = L[i + 1];
      if (VOC.includes(l.b)) {
        const sinNada = !l.agudo && !l.grave && !l.circ && !l.suave && !l.aspero && !l.isub;
        if (n && sinNada && !n.dier && DIPT.has(l.b + n.b)) { S.push(seg('v', [l, n])); i++; continue; }
        S.push(seg('v', [l]));
      } else S.push(seg('c', [l]));
    }
    return S;
  }
  function seg(t, ls) {
    const s = { t, ls, g: ls.map(x => x.b).join('') };
    for (const k of ['suave', 'aspero', 'agudo', 'grave', 'circ', 'isub', 'dier']) s[k] = ls.some(x => x[k]);
    return s;
  }
  function silabas(S) {      // → arreglo de arreglos de segmentos
    const nucleos = S.map((s, i) => s.t === 'v' ? i : -1).filter(i => i >= 0);
    if (!nucleos.length) return [S];
    const corte = [0];
    for (let k = 0; k < nucleos.length - 1; k++) {
      const a = nucleos[k], b = nucleos[k + 1], C = S.slice(a + 1, b);
      let j = 0;
      if (C.length > 1) while (j < C.length - 1 && !INICIALES.has(C.slice(j).map(c => c.g).join(''))) j++;
      corte.push(a + 1 + j);
    }
    corte.push(S.length);
    return corte.slice(0, -1).map((c, i) => S.slice(c, corte[i + 1]));
  }
  const TIPOS_ACENTO = {
    'agudo-0': ['oxítona', 'agudo en la última sílaba'],
    'agudo-1': ['paroxítona', 'agudo en la penúltima'],
    'agudo-2': ['proparoxítona', 'agudo en la antepenúltima'],
    'circ-0': ['perispómena', 'circunflejo en la última'],
    'circ-1': ['properispómena', 'circunflejo en la penúltima'],
    'grave-0': ['oxítona', 'el agudo de la última se escribe grave porque sigue otra palabra sin pausa'],
  };
  function acento(sil) {     // → {i: índice de la sílaba tónica, desdeFinal, tipo, nombre, explicacion}
    for (let i = 0; i < sil.length; i++) {
      const v = sil[i].find(s => s.t === 'v'); if (!v) continue;
      const tipo = v.circ ? 'circ' : v.agudo ? 'agudo' : v.grave ? 'grave' : null;
      if (!tipo) continue;
      const desdeFinal = sil.length - 1 - i, t = TIPOS_ACENTO[tipo + '-' + desdeFinal] || [tipo, ''];
      return { i, desdeFinal, tipo, nombre: t[0], explicacion: t[1] };
    }
    return null;
  }

  // ================================================================ transliteración y pronunciación
  const TRANS = { α: 'a', β: 'b', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'ē', θ: 'th', ι: 'i', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'x', ο: 'o',
    π: 'p', ρ: 'r', σ: 's', τ: 't', υ: 'y', φ: 'ph', χ: 'ch', ψ: 'ps', ω: 'ō' };
  function transliterar(palabra) {
    const S = segmentos(palabra); let out = '';
    S.forEach((s, i) => {
      let t;
      if (s.t === 'c') {
        t = s.g === 'γ' && /^[γκξχ]/.test(S[i + 1]?.g || '') ? 'n' : TRANS[s.g];
        if (s.g === 'ρ' && (i === 0 || s.aspero)) t = 'rh';
      } else {
        t = s.ls.map((l, k) => l.b === 'υ' && k === 1 ? 'u' : TRANS[l.b]).join('');
        if (s.isub) t += 'i';
        if (s.aspero) t = 'h' + t;
      }
      out += t;
    });
    return out;
  }

  const SORDAS = 'θκξπστφχψ';
  const FRONTAL = /^[eiyɛ]/;
  // Tres maneras de leer: erasmiana (la de las clases), koiné de época romana tardía (la de estos papiros, s. III–IV d. C.)
  // y griego moderno. Notación AFI; ˈ antes de la sílaba tónica.
  const SISTEMAS = {
    erasmiana: {
      nombre: 'Erasmiana', nota: 'La pronunciación escolar, basada en el ático clásico: cada letra suena distinta, η y ω largas, θ φ χ aspiradas (tʰ pʰ kʰ; en muchas aulas se dicen como z/th, f y j).',
      v: { α: 'a', ε: 'e', η: 'ɛː', ι: 'i', ο: 'o', υ: 'y', ω: 'ɔː', αι: 'ai̯', ει: 'eː', οι: 'oi̯', υι: 'yi̯', αυ: 'au̯', ευ: 'eu̯', ηυ: 'ɛːu̯', ωυ: 'ɔːu̯', ου: 'uː' },
      c: { β: 'b', γ: 'g', δ: 'd', ζ: 'zd', θ: 'tʰ', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'ks', π: 'p', ρ: 'r', σ: 's', τ: 't', φ: 'pʰ', χ: 'kʰ', ψ: 'ps' },
      aspirada: true, geminadas: true,
    },
    koine: {
      nombre: 'Koiné (s. III–IV d. C.)', nota: 'Como sonaba el griego en el Egipto romano, cuando se copió este papiro: ya sin vocales largas ni h; η, ι, ει suenan [i]; αι suena [e]; οι y υ suenan [y] (como la ü alemana); β, γ, δ, θ, φ, χ ya son fricativas. Así lo leían el copista y el mago.',
      v: { α: 'a', ε: 'e', η: 'i', ι: 'i', ο: 'o', υ: 'y', ω: 'o', αι: 'e', ει: 'i', οι: 'y', υι: 'y', ου: 'u' },
      c: { β: 'β', γ: 'ɣ', δ: 'ð', ζ: 'z', θ: 'θ', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'ks', π: 'p', ρ: 'r', σ: 's', τ: 't', φ: 'ɸ', χ: 'x', ψ: 'ps' },
      ufricativa: ['β', 'ɸ'],
    },
    moderna: {
      nombre: 'Griego moderno', nota: 'La de una persona griega hoy, que también se usa en Grecia para leer el griego antiguo. Como la koiné tardía, pero υ y οι ya suenan [i] y β es [v].',
      v: { α: 'a', ε: 'e', η: 'i', ι: 'i', ο: 'o', υ: 'i', ω: 'o', αι: 'e', ει: 'i', οι: 'i', υι: 'i', ου: 'u' },
      c: { β: 'v', γ: 'ɣ', δ: 'ð', ζ: 'z', θ: 'θ', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'ks', π: 'p', ρ: 'r', σ: 's', τ: 't', φ: 'f', χ: 'x', ψ: 'ps' },
      ufricativa: ['v', 'f'], moderna: true,
    },
  };
  function vocal(s, sis, siguiente) {
    let v = sis.v[s.g];
    if (v === undefined && s.g.length === 2 && /υ$/.test(s.g)) {        // αυ, ευ, ηυ: [av]/[af], [ev]/[ef]
      const base = sis.v[s.g[0]];
      const sorda = !siguiente || SORDAS.includes(siguiente.g[0]);
      v = base + sis.ufricativa[sorda ? 1 : 0];
    }
    if (v === undefined) v = s.ls.map(l => sis.v[l.b]).join('');
    if (s.isub && sis.aspirada) v = v.replace(/ː?$/, 'ː');            // ᾳ ῃ ῳ: vocal larga (la iota ya no sonaba)
    return v;
  }
  function pronunciar(palabra, clave) {
    const sis = SISTEMAS[clave], S = segmentos(palabra), sil = silabas(S), ac = acento(sil);
    const flat = sil.flat();
    const sonidos = new Map();
    flat.forEach((s, i) => { if (s.t === 'v') sonidos.set(s, vocal(s, sis, flat[i + 1])); });
    const out = sil.map((silaba, si) => {
      let t = '';
      for (const s of silaba) {
        const i = flat.indexOf(s), ant = flat[i - 1], sig = flat[i + 1];
        if (s.t === 'v') {
          t += (s.aspero && sis.aspirada ? 'h' : '') + sonidos.get(s);
          continue;
        }
        const g = s.g;
        if (!sis.geminadas && ant && ant.t === 'c' && ant.g === g && g !== 'γ') continue;   // λλ, σσ, ττ… ya no son dobles
        const vsig = sig && sig.t === 'v' ? sonidos.get(sig) : '';
        let c = sis.c[g];
        if (g === 'ρ' && s.aspero && sis.aspirada) c = 'rʰ';
        if (g === 'γ' && sig && /^[γκξχ]/.test(sig.g)) c = 'ŋ';
        else if (g === 'γ' && ant?.g === 'γ') c = 'g';                                  // γγ = [ŋg]
        else if (!sis.aspirada) {
          if (g === 'γ' && FRONTAL.test(vsig)) c = 'ʝ';
          if (g === 'χ' && FRONTAL.test(vsig)) c = 'ç';
          if (g === 'σ' && sig && /^[βγδμ]/.test(sig.g)) c = 'z';
        }
        if (sis.moderna) {
          const ini = i === 0;
          if (g === 'μ' && sig?.g === 'π') c = ini ? '' : 'm';
          if (g === 'π' && ant?.g === 'μ') c = 'b';
          if (g === 'ν' && sig?.g === 'τ') c = ini ? '' : 'n';
          if (g === 'τ' && ant?.g === 'ν') c = 'd';
          if (g === 'κ' && ant?.g === 'γ') c = 'g';
          if (g === 'γ' && sig?.g === 'κ' && ini) c = '';
        }
        t += c;
      }
      return (ac && ac.i === si && sil.length > 1 ? 'ˈ' : '') + t;
    }).join('.');
    return out.replace(/\.ˈ/g, 'ˈ');
  }
  // texto que pueda leer una voz griega moderna del sistema: sin espíritus, sólo acento agudo (monotónico)
  function monotonico(s) {
    return String(s).normalize('NFD').replace(/[̓̔̓̄̆ͅ]/g, '').replace(/[̀͂̀]/g, '́').normalize('NFC');
  }

  function fonetica(palabraBruta) {
    const palabra = String(palabraBruta).normalize('NFC').replace(/[^\p{L}\p{M}]/gu, '');
    const S = segmentos(palabra);
    if (!S.some(s => s.t === 'v')) return null;
    const sil = silabas(S), ac = acento(sil);
    // las sílabas con la grafía original (con sus diacríticos)
    const ls = letras(palabra), N = [...palabra.normalize('NFD')];
    let pos = 0; const trozos = [];
    for (const silaba of sil) {
      const n = silaba.reduce((a, s) => a + s.ls.length, 0);
      let k = 0, txt = '';
      while (pos < N.length && (k < n || /[̀-ͯ]/.test(N[pos]))) { if (!/[̀-ͯ]/.test(N[pos])) k++; txt += N[pos++]; }
      trozos.push(txt.normalize('NFC'));
    }
    if (pos < N.length) trozos[trozos.length - 1] += N.slice(pos).join('');
    const notas = [];
    const ini = S[0];
    if (ini.aspero) notas.push('Espíritu áspero (῾): en época clásica se pronunciaba [h]; en la koiné ya no sonaba, aunque se siguió escribiendo (y explica cambios como ἐπί → ἐφ᾿ ἡμᾶς).');
    else if (ini.suave) notas.push('Espíritu suave (᾿): no se pronuncia; sólo indica que la palabra empieza por vocal sin [h].');
    if (S.some(s => s.isub)) notas.push('Iota suscrita (ᾳ ῃ ῳ): un antiguo diptongo largo; la iota dejó de pronunciarse hacia el s. II a. C. Los papiros la escriben al lado (adscrita) o la omiten.');
    if (S.some(s => s.dier)) notas.push('Diéresis (¨): las dos vocales no forman diptongo; se pronuncian por separado.');
    if (S.some(s => s.g === 'η' || s.g === 'ει' || s.g === 'οι' || s.g === 'υ')) notas.push('Itacismo: en la koiné η, ει, ι (y más tarde υ, οι) acabaron sonando todas [i]. Por eso los papiros confunden su ortografía: εἰ por ἰ, η por ει…');
    if (ls.length && S.some(s => s.g === 'αι')) notas.push('αι ya sonaba [e] en la koiné: los copistas escriben a veces ε por αι y al revés.');
    if (sil.filter(x => x.some(s => s.t === 'v' && (s.agudo || s.circ))).length > 1)
      notas.push('Dos acentos: la palabra recibe un segundo acento agudo de la enclítica que la sigue (ἄνθρωπός τις, Ἵλαθί μοι).');
    if (!ac) notas.push('Sin acento: proclítica (se apoya en la palabra siguiente, como ὁ, ἐν, εἰ, οὐ) o enclítica (en la anterior, como τε, μου, ἐστι).');
    return {
      silabas: trozos, tonica: ac ? ac.i : -1, acento: ac, transliteracion: transliterar(palabra),
      sistemas: Object.entries(SISTEMAS).map(([k, s]) => ({ clave: k, nombre: s.nombre, nota: s.nota, afi: pronunciar(palabra, k) })),
      notas, monotonico: monotonico(palabra),
    };
  }

  // ================================================================ análisis morfológico
  const ABREV = {
    'pres.': ['tiempo', 'pres'], 'impf.': ['tiempo', 'impf'], 'fut.': ['tiempo', 'fut'], 'aor.': ['tiempo', 'aor'],
    'perf.': ['tiempo', 'perf'], 'pf.': ['tiempo', 'perf'], 'plpf.': ['tiempo', 'plpf'],
    'ind.': ['modo', 'ind'], 'subj.': ['modo', 'subj'], 'opt.': ['modo', 'opt'], 'imper.': ['modo', 'imper'], 'inf.': ['modo', 'inf'], 'part.': ['modo', 'part'],
    'act.': ['voz', 'act'], 'med.': ['voz', 'med'], 'pas.': ['voz', 'pas'], 'med.-pas.': ['voz', 'mp'],
    '1': ['persona', 1], '2': ['persona', 2], '3': ['persona', 3], 'sg.': ['numero', 'sg'], 'pl.': ['numero', 'pl'],
    'art.': ['cat', 'articulo'], 'sust.': ['cat', 'sustantivo'], 'adj.': ['cat', 'adjetivo'], 'pron.': ['cat', 'pronombre'], 'conj.': ['cat', 'conjuncion'],
    'prep.': ['cat', 'preposicion'], 'adv.': ['cat', 'adverbio'], 'partíc.': ['cat', 'particula'], 'neg.': ['cat', 'negacion'], 'interj.': ['cat', 'interjeccion'],
    'num.': ['cat', 'numeral'], 'nombre': ['cat', 'nombre'], 'verbo': ['cat', 'verbo'],
    'compar.': ['grado', 'compar'], 'comp.': ['grado', 'compar'], 'superl.': ['grado', 'superl'],
    'pers.': ['sub', 'personal'], 'dem.': ['sub', 'demostrativo'], 'rel.': ['sub', 'relativo'], 'refl.': ['sub', 'reflexivo'], 'indef.': ['sub', 'indefinido'],
    'pos.': ['sub', 'posesivo'], 'ord.': ['sub', 'ordinal'], 'impers.': ['sub', 'impersonal'],
    'final': ['sub', 'final'], 'causal': ['sub', 'causal'], 'consec.': ['sub', 'consecutiva'], 'consecutiva': ['sub', 'consecutiva'], 'condic.': ['sub', 'condicional'],
    'temp.': ['sub', 'temporal'], 'completiva': ['sub', 'completiva'],
  };
  const CASOS = { 'nom.': 'nom', 'gen.': 'gen', 'dat.': 'dat', 'ac.': 'ac', 'voc.': 'voc' };
  const GENEROS = { 'm.': 'm', 'f.': 'f', 'n.': 'n' };
  function morfologia(an) {
    const r = { lema: '', cat: null, tiempo: null, modo: null, voz: null, persona: null, numero: [], caso: [], genero: [], grado: null, sub: null, rige: null, notas: [], vm: false };
    const i = an.indexOf(';');
    r.lema = (i < 0 ? an : an.slice(0, i)).trim();
    if (/^vo(x|ces) magic/.test(an)) { r.vm = true; r.cat = 'vm'; }
    let resto = i < 0 ? '' : an.slice(i + 1);
    resto = resto.replace(/\(((?:[^()]|\([^()]*\))*)\)/g, (_, x) => { r.notas.push(x.trim()); return ' '; });
    const toks = resto.split(/[\s,]+/).filter(Boolean);
    for (let k = 0; k < toks.length; k++) {
      const t = toks[k];
      if (t === '+') { r.rige = toks[++k]; continue; }
      const a = ABREV[t];
      if (a) { if (Array.isArray(r[a[0]])) r[a[0]].push(a[1]); else if (!r[a[0]] || a[0] !== 'cat') r[a[0]] = a[1]; continue; }
      const partes = t.split('/');
      if (partes.every(p => CASOS[p])) { r.caso.push(...partes.map(p => CASOS[p])); continue; }
      if (partes.every(p => GENEROS[p])) { r.genero.push(...partes.map(p => GENEROS[p])); continue; }
      if (partes.every(p => ABREV[p]?.[0] === 'cat')) { r.cat = r.cat || ABREV[partes[0]][1]; continue; }
    }
    if (r.modo && !r.cat) r.cat = 'verbo';
    if (!r.cat && /^numeral/.test(r.lema)) r.cat = 'numeral';
    if (!r.cat && /^nombre (divino|propio)/.test(r.lema)) r.cat = 'nombre';
    if (!r.cat && r.caso.length) r.cat = 'sustantivo';
    if (r.cat === 'nombre' && /propio/.test(an)) r.sub = 'propio';
    return r;
  }

  const NOMBRES = {
    tiempo: { pres: 'presente', impf: 'imperfecto', fut: 'futuro', aor: 'aoristo', perf: 'perfecto', plpf: 'pluscuamperfecto' },
    modo: { ind: 'indicativo', subj: 'subjuntivo', opt: 'optativo', imper: 'imperativo', inf: 'infinitivo', part: 'participio' },
    voz: { act: 'activa', med: 'media', pas: 'pasiva', mp: 'media-pasiva' },
    caso: { nom: 'nominativo', gen: 'genitivo', dat: 'dativo', ac: 'acusativo', voc: 'vocativo' },
    numero: { sg: 'singular', pl: 'plural' },
    genero: { m: 'masculino', f: 'femenino', n: 'neutro' },
    persona: { 1: '1.ª persona', 2: '2.ª persona', 3: '3.ª persona' },
    grado: { compar: 'comparativo', superl: 'superlativo' },
    cat: { articulo: 'artículo', sustantivo: 'sustantivo', adjetivo: 'adjetivo', pronombre: 'pronombre', verbo: 'verbo', preposicion: 'preposición',
      conjuncion: 'conjunción', adverbio: 'adverbio', particula: 'partícula', negacion: 'negación', interjeccion: 'interjección', numeral: 'numeral',
      nombre: 'nombre propio', vm: 'voz mágica' },
  };

  const EXPL = {
    tiempo: {
      pres: 'Aspecto <b>imperfectivo</b>: la acción vista en su desarrollo, repetida o habitual («estar desatando», «desatar una y otra vez»). Sólo en indicativo es tiempo presente; en los demás modos indica únicamente el aspecto. Tema de presente + vocal temática ο/ε + desinencias primarias (-ω, -εις, -ει…).',
      impf: 'Pasado <b>imperfectivo</b>: acción en curso, repetida o intentada en el pasado («desataba»). Sólo existe en indicativo. Aumento (ἐ-) + tema de presente + desinencias secundarias (-ον, -ες, -ε…).',
      fut: 'Tiempo futuro (indicativo, infinitivo y participio). Casi siempre lleva <b>-σ-</b> antes de las desinencias del presente (λύ-σ-ω). Muchos verbos tienen futuro <i>medio</i> con sentido activo: ὄψομαι «veré», ἔσομαι «seré». El futuro pasivo lleva <b>-θησ-</b> (λυθήσομαι).',
      aor: 'Aspecto <b>perfectivo</b>: la acción vista como un todo, como un hecho, sin atender a su duración. Sólo en indicativo es pasado y lleva aumento (ἔ-λυσα «desaté»); en imperativo, subjuntivo, infinitivo y participio indica aspecto, no tiempo: λῦσον «¡desata!» (ahora, una vez). Tipos: <b>sigmático</b> o primer aoristo (-σα-: ἔλυσα), <b>temático</b> o segundo aoristo (sin σ, con desinencias de imperfecto: ἔλαβον, εἶπον), <b>radical</b> (ἔστην, ἔβην) y <b>pasivo</b> (-θη-: ἐλύθην). En estas oraciones el imperativo de aoristo es constante: órdenes concretas al dios o al practicante.',
      perf: '<b>Estado presente</b> resultado de una acción pasada («he desatado y queda desatado»; γέγονα «he llegado a ser, soy»). Rasgos: <b>reduplicación</b> (λέ-λυκα, γέ-γονα; si el verbo empieza por vocal, ésta se alarga), <b>-κα</b> en la activa (perfecto débil) o -α sin κ (perfecto fuerte), y en la media-pasiva desinencias pegadas al tema, sin vocal de unión (λέλυ-μαι, λέλυ-ται). En la koiné tardía el perfecto se va confundiendo con el aoristo.',
      plpf: '<b>Estado en el pasado</b> («había desatado»). Aumento + reduplicación (ἐ-λε-λύκειν). Raro en koiné; algunos verbos lo usan como imperfecto (ᾔδειν «sabía», de οἶδα).',
    },
    modo: {
      ind: 'El modo de lo real: afirma o pregunta hechos. Es el único modo en que el tema expresa tiempo (presente, pasado, futuro); los tiempos pasados (imperfecto, aoristo, pluscuamperfecto) llevan <b>aumento</b>.',
      subj: 'Se reconoce por la <b>vocal temática alargada</b>: ω/η en lugar de ο/ε (λύωμεν, λύητε, λύῃ). No lleva aumento, ni siquiera en aoristo. Usos: final (<i>ἵνα, ὅπως</i> + subj. «para que…»), condicional con <i>ἐάν</i>, temporal con <i>ὅταν</i>, exhortativo («desatemos»), deliberativo y prohibición con <i>μή</i> + subjuntivo aoristo («¡no desates!»). En koiné <i>ἵνα</i> + subjuntivo ocupa el terreno del infinitivo.',
      opt: 'Marcas <b>-οι-, -αι-, -ιη-</b>. Deseo (εἴη «¡ojalá sea!», μὴ γένοιτο «¡no lo quiera Dios!») o posibilidad con ἄν. En la koiné está casi extinguido: sobrevive en fórmulas y en el estilo elevado.',
      imper: 'Órdenes y súplicas; 2.ª y 3.ª persona («¡desata!», «que desate»). El <b>presente</b> ordena una acción continua o general; el <b>aoristo</b>, una acción concreta (λῦσον). Prohibición: μή + imperativo presente o μή + subjuntivo aoristo. En las invocaciones de estos papiros abundan los imperativos dirigidos al dios.',
      inf: 'Sustantivo verbal: sin persona ni número, pero con tiempo-aspecto y voz. Terminaciones: <b>-ειν</b> (pres. y fut. act.), <b>-σαι</b> (aor. act.), <b>-σθαι</b> (media y medio-pasiva), <b>-ναι</b> (aor. pas., perf. act., verbos en -μι). Puede llevar artículo (τὸ λέγειν «el decir») y sujeto en acusativo. En las recetas mágicas, a veces vale por un imperativo.',
      part: 'Adjetivo verbal: se declina en caso, género y número como un adjetivo y conserva tiempo-aspecto y voz. Marcas: <b>-ντ-</b> en la activa (λύ-ων, λύ-οντ-ος), <b>-μεν-</b> en la media y pasiva (λυό-μεν-ος), <b>-θε(ι)ντ-</b> en el aoristo pasivo (λυθ-είς, λυθ-έντ-ος). Usos: atributivo (ὁ λύων «el que desata»), circunstancial («al desatar», «cuando hubo desatado») y <b>genitivo absoluto</b> (participio y sujeto en genitivo, independientes de la oración principal).',
    },
    voz: {
      act: 'El sujeto realiza la acción.',
      med: 'El sujeto está implicado en la acción: la hace para sí, sobre sí mismo o con interés propio (λούομαι «me baño», λύομαι «rescato, hago desatar para mí»). Muchos verbos sólo tienen formas medias con sentido activo (<b>deponentes</b>: γίγνομαι, ἔρχομαι, θεάομαι).',
      pas: 'El sujeto recibe la acción; el agente va con ὑπό + genitivo. Sólo el aoristo (<b>-θη-</b>) y el futuro (<b>-θησ-</b>) tienen formas pasivas propias.',
      mp: 'En presente, imperfecto, perfecto y pluscuamperfecto la voz media y la pasiva comparten formas; decide el contexto (si hay agente con ὑπό + genitivo, es pasiva).',
    },
    caso: {
      nom: 'Sujeto y atributo («el dios es grande»). En estos textos a veces hace de vocativo.',
      gen: '«De»: posesión, parte de un todo (partitivo), materia, separación, comparación (μείζων τούτου «mayor que esto»), tiempo dentro del cual. Lo rigen preposiciones (ἐκ, ἀπό, διά «a través de», ὑπό «por» con agente, ἐπί, περί) y verbos como ἀκούω «oír». <b>Genitivo absoluto</b>: participio + nombre en genitivo como oración subordinada.',
      dat: '«A, para» (objeto indirecto), instrumento o medio («con»), lugar y momento («en»), compañía. Lo rigen ἐν, σύν y verbos como πείθομαι, χράομαι. En koiné va perdiendo terreno frente a preposiciones con acusativo.',
      ac: 'Objeto directo, dirección («hacia», con εἰς, πρός), extensión en el espacio y en el tiempo («durante siete días»), relación («en cuanto a…»), objeto interno (μέγαν συριγμόν «un gran silbido») y sujeto del infinitivo.',
      voc: 'Invocación directa («¡oh dios!»), a menudo con ὦ. En estas oraciones es omnipresente: las letanías de epítetos están en vocativo. Muchas veces coincide con el nominativo; en la 2.ª declinación termina en <b>-ε</b> (κύριε, λόγε).',
    },
    numero: { sg: 'Singular.', pl: 'Plural. (El griego clásico tenía además dual, para pares; en la koiné ya no se usa.) Un sujeto <b>neutro plural</b> lleva normalmente el verbo en singular.' },
    genero: {
      m: 'Masculino.', f: 'Femenino.',
      n: 'Neutro: nominativo, acusativo y vocativo son siempre iguales, y en plural terminan en <b>-α</b> (o -η en contractos: γένη).',
    },
    grado: {
      compar: 'Comparativo («más…»): -τερος (νεώτερος) o -ιων/-ων (μείζων, κρείσσων). El segundo término va en genitivo o con ἤ.',
      superl: 'Superlativo («el más…», «muy…»): -τατος (στερεώτατος) o -ιστος (μέγιστος). Valor relativo o absoluto (elativo).',
    },
    cat: {
      articulo: 'ὁ, ἡ, τό concuerda con su nombre en caso, género y número, y convierte en sustantivo lo que toca (τὸ λέγειν «el hablar», οἱ ἐν οὐρανῷ «los del cielo»). No hay artículo indefinido: θεός «un dios», ὁ θεός «el dios». En época temprana también fue demostrativo y relativo (ὁ μέν… ὁ δέ «uno… otro»).',
      sustantivo: 'Se declina en caso y número; tiene un género fijo. Para saber su declinación mira el genitivo del diccionario: -ης/-ας → 1.ª; -ου → 2.ª; -ος, -ους, -εως → 3.ª.',
      adjetivo: 'Concuerda con su nombre en caso, género y número. Los de tres terminaciones (ἀγαθός, -ή, -όν) cambian para cada género; los de dos (ἀθάνατος, -ον) usan la misma forma para masculino y femenino.',
      pronombre: 'Sustituye o señala a un nombre y concuerda con él. Personales: ἐγώ, σύ; αὐτός «él/mismo»; demostrativos οὗτος «este», ὅδε «este (que sigue)», ἐκεῖνος «aquel»; relativo ὅς, ἥ, ὅ «que, el cual».',
      verbo: 'Forma personal del verbo: tiempo-aspecto, modo, voz, persona y número.',
      preposicion: 'Rige un caso (a veces varios, con significados distintos: διά + gen. «a través de», + ac. «a causa de»). Muchas también funcionan como prefijo de verbos compuestos (μετα-παρα-λαμβάνω).',
      conjuncion: 'Une palabras u oraciones. Las subordinantes deciden el modo: ἵνα/ὅπως (final) + subjuntivo, ἐάν + subjuntivo, ὅτι + indicativo.',
      adverbio: 'Invariable. Muchos se forman con -ως sobre el adjetivo (καλῶς «bien», de καλός); el neutro del adjetivo también funciona como adverbio (πρῶτον «primero»).',
      particula: 'Palabra breve que matiza o enlaza: δέ «y, pero», γάρ «pues», μέν… δέ «por un lado… por otro», οὖν «así pues», τε «y». Las pospositivas nunca van primeras en su frase.',
      negacion: 'οὐ (οὐκ, οὐχ ante vocal) niega hechos; μή niega en órdenes, deseos, condiciones y con subjuntivo, imperativo, infinitivo y participio (salvo excepciones).',
      interjeccion: 'Exclamación (ὦ con vocativo: «¡oh!»).',
      numeral: 'Los números del papiro se escriben a menudo con letras y una tilde: αʹ = 1, βʹ = 2, ζʹ = 7, ιʹ = 10. Sólo εἷς, δύο, τρεῖς, τέσσαρες y las centenas se declinan.',
      nombre: 'Nombre propio: de dioses, lugares, meses… Los no griegos (egipcios, hebreos) suelen ser indeclinables.',
      vm: 'Voz mágica (<i>vox magica</i>): secuencia de sonidos sin sentido griego, a veces de origen egipcio, hebreo o persa, o series de vocales. Lo importante es cómo suena: la pronunciación de abajo (sobre todo la de la koiné) es la que tenía el practicante.',
    },
  };
  const EXPL_NOTAS = [
    [/gen\.? abs|genitivo absoluto/, 'Genitivo absoluto: un participio con su sujeto, ambos en genitivo, forma una oración subordinada independiente de la principal («habiéndolo dicho tú…», «mientras el dios aparece…»).'],
    [/contracto/, 'Verbo contracto: tema en -α, -ε u -ο que se contrae con la desinencia en presente e imperfecto (ποιέ-ω → ποιῶ, τιμά-ω → τιμῶ, ἀξιό-ω → ἀξιῶ). Abajo están los tres modelos.'],
    [/hápax/, 'Hápax (legómenon): palabra documentada una sola vez, en este corpus o en toda la literatura griega.'],
    [/crasis/, 'Crasis: dos palabras se funden y pierden una vocal; se marca con coronis (᾿): κἄν = καὶ ἐάν, τοὔνομα = τὸ ὄνομα.'],
    [/sin aumento/, 'En la koiné y en los papiros el aumento se omite a veces, sobre todo en verbos compuestos.'],
    [/ac\. de relación/, 'Acusativo de relación: «en cuanto a…» (τὸ ὄνομα «de nombre»).'],
    [/ac\. de extensión/, 'Acusativo de extensión: cuánto dura o cuánto mide algo («durante siete días»).'],
    [/acusativo interno/, 'Acusativo interno: el objeto repite la idea del verbo («silbar un silbido»).'],
    [/sujeto del inf/, 'El sujeto de un infinitivo va en acusativo (y los atributos que concuerdan con él, también).'],
    [/aor\. radical/, 'Aoristo radical: sin σ ni vocal temática; la desinencia se une a la raíz con vocal larga (ἔστην, ἔβην, ἔγνων).'],
    [/épic|poétic/, 'Forma épica o poética: estas oraciones imitan el estilo de los himnos homéricos.'],
    [/iota adscrita/, 'La iota suscrita (ᾳ, ῃ, ῳ) se escribía en los papiros al lado (adscrita) o se omitía, porque ya no se pronunciaba.'],
    [/sustantivad/, 'Adjetivo, participio o infinitivo usado como sustantivo, casi siempre con artículo (οἱ θνητοί «los mortales»).'],
    [/gen\. de comparación/, 'Genitivo de comparación: el segundo término de la comparación va en genitivo («mayor que esto»).'],
    [/partitivo/, 'Genitivo partitivo: el todo del que se toma una parte.'],
    [/dos terminaciones/, 'Adjetivo de dos terminaciones: una forma para masculino y femenino, otra para el neutro (típico de los compuestos: ἀ-θάνατος).'],
    [/valor imperativo/, 'Infinitivo con valor de imperativo: frecuente en recetas e instrucciones rituales.'],
    [/prohibi/, 'μή + subjuntivo aoristo: prohibición de una acción concreta («¡no lo hagas!»).'],
    [/ad sensum/, 'Concordancia «ad sensum»: según el sentido y no según la gramática.'],
    [/adverbial|\(adv\.\)/, 'Forma usada como adverbio (muchas veces el acusativo neutro de un adjetivo o pronombre).'],
    [/koiné/, 'Forma de la koiné, distinta de la del griego clásico.'],
    [/pap\./, '«pap.» es lo que se lee en el papiro cuando la edición lo corrige. Las diferencias suelen ser ortográficas y muestran cómo se pronunciaba: ει por ι, αι por ε, ο por ω (el itacismo y la pérdida de la cantidad vocálica).'],
    [/elisi/, 'Elisión: la vocal final breve se pierde ante otra vocal y se marca con apóstrofo (δ’ por δέ, ἀπ’ por ἀπό; ante espíritu áspero la consonante se aspira: ἀφ’ ἡμῶν).'],
  ];

  // ================================================================ paradigmas
  const PERS = ['1.ª sg.', '2.ª sg.', '3.ª sg.', '1.ª pl.', '2.ª pl.', '3.ª pl.'];
  const LYO = {
    pres: {
      act: { ind: ['λύω', 'λύεις', 'λύει', 'λύομεν', 'λύετε', 'λύουσι(ν)'], subj: ['λύω', 'λύῃς', 'λύῃ', 'λύωμεν', 'λύητε', 'λύωσι(ν)'],
        opt: ['λύοιμι', 'λύοις', 'λύοι', 'λύοιμεν', 'λύοιτε', 'λύοιεν'], imper: [null, 'λῦε', 'λυέτω', null, 'λύετε', 'λυόντων'], inf: 'λύειν', part: 'λύων, λύουσα, λῦον' },
      mp: { ind: ['λύομαι', 'λύῃ (λύει)', 'λύεται', 'λυόμεθα', 'λύεσθε', 'λύονται'], subj: ['λύωμαι', 'λύῃ', 'λύηται', 'λυώμεθα', 'λύησθε', 'λύωνται'],
        opt: ['λυοίμην', 'λύοιο', 'λύοιτο', 'λυοίμεθα', 'λύοισθε', 'λύοιντο'], imper: [null, 'λύου', 'λυέσθω', null, 'λύεσθε', 'λυέσθων'], inf: 'λύεσθαι', part: 'λυόμενος, -η, -ον' },
    },
    impf: {
      act: { ind: ['ἔλυον', 'ἔλυες', 'ἔλυε(ν)', 'ἐλύομεν', 'ἐλύετε', 'ἔλυον'] },
      mp: { ind: ['ἐλυόμην', 'ἐλύου', 'ἐλύετο', 'ἐλυόμεθα', 'ἐλύεσθε', 'ἐλύοντο'] },
    },
    fut: {
      act: { ind: ['λύσω', 'λύσεις', 'λύσει', 'λύσομεν', 'λύσετε', 'λύσουσι(ν)'], inf: 'λύσειν', part: 'λύσων, λύσουσα, λῦσον' },
      med: { ind: ['λύσομαι', 'λύσῃ', 'λύσεται', 'λυσόμεθα', 'λύσεσθε', 'λύσονται'], inf: 'λύσεσθαι', part: 'λυσόμενος, -η, -ον' },
      pas: { ind: ['λυθήσομαι', 'λυθήσῃ', 'λυθήσεται', 'λυθησόμεθα', 'λυθήσεσθε', 'λυθήσονται'], inf: 'λυθήσεσθαι', part: 'λυθησόμενος, -η, -ον' },
    },
    aor: {
      act: { ind: ['ἔλυσα', 'ἔλυσας', 'ἔλυσε(ν)', 'ἐλύσαμεν', 'ἐλύσατε', 'ἔλυσαν'], subj: ['λύσω', 'λύσῃς', 'λύσῃ', 'λύσωμεν', 'λύσητε', 'λύσωσι(ν)'],
        opt: ['λύσαιμι', 'λύσαις', 'λύσαι', 'λύσαιμεν', 'λύσαιτε', 'λύσαιεν'], imper: [null, 'λῦσον', 'λυσάτω', null, 'λύσατε', 'λυσάντων'], inf: 'λῦσαι', part: 'λύσας, λύσασα, λῦσαν' },
      med: { ind: ['ἐλυσάμην', 'ἐλύσω', 'ἐλύσατο', 'ἐλυσάμεθα', 'ἐλύσασθε', 'ἐλύσαντο'], subj: ['λύσωμαι', 'λύσῃ', 'λύσηται', 'λυσώμεθα', 'λύσησθε', 'λύσωνται'],
        opt: ['λυσαίμην', 'λύσαιο', 'λύσαιτο', 'λυσαίμεθα', 'λύσαισθε', 'λύσαιντο'], imper: [null, 'λῦσαι', 'λυσάσθω', null, 'λύσασθε', 'λυσάσθων'], inf: 'λύσασθαι', part: 'λυσάμενος, -η, -ον' },
      pas: { ind: ['ἐλύθην', 'ἐλύθης', 'ἐλύθη', 'ἐλύθημεν', 'ἐλύθητε', 'ἐλύθησαν'], subj: ['λυθῶ', 'λυθῇς', 'λυθῇ', 'λυθῶμεν', 'λυθῆτε', 'λυθῶσι(ν)'],
        opt: ['λυθείην', 'λυθείης', 'λυθείη', 'λυθεῖμεν', 'λυθεῖτε', 'λυθεῖεν'], imper: [null, 'λύθητι', 'λυθήτω', null, 'λύθητε', 'λυθέντων'], inf: 'λυθῆναι', part: 'λυθείς, λυθεῖσα, λυθέν' },
    },
    perf: {
      act: { ind: ['λέλυκα', 'λέλυκας', 'λέλυκε(ν)', 'λελύκαμεν', 'λελύκατε', 'λελύκασι(ν)'], inf: 'λελυκέναι', part: 'λελυκώς, λελυκυῖα, λελυκός' },
      mp: { ind: ['λέλυμαι', 'λέλυσαι', 'λέλυται', 'λελύμεθα', 'λέλυσθε', 'λέλυνται'], imper: [null, 'λέλυσο', 'λελύσθω', null, 'λέλυσθε', 'λελύσθων'], inf: 'λελύσθαι', part: 'λελυμένος, -η, -ον' },
    },
    plpf: {
      act: { ind: ['ἐλελύκειν', 'ἐλελύκεις', 'ἐλελύκει', 'ἐλελύκεμεν', 'ἐλελύκετε', 'ἐλελύκεσαν'] },
      mp: { ind: ['ἐλελύμην', 'ἐλέλυσο', 'ἐλέλυτο', 'ἐλελύμεθα', 'ἐλέλυσθε', 'ἐλέλυντο'] },
    },
  };
  const EIMI = {
    pres: { act: { ind: ['εἰμί', 'εἶ', 'ἐστί(ν)', 'ἐσμέν', 'ἐστέ', 'εἰσί(ν)'], subj: ['ὦ', 'ᾖς', 'ᾖ', 'ὦμεν', 'ἦτε', 'ὦσι(ν)'],
      opt: ['εἴην', 'εἴης', 'εἴη', 'εἴημεν', 'εἴητε', 'εἴησαν'], imper: [null, 'ἴσθι', 'ἔστω', null, 'ἔστε', 'ἔστωσαν'], inf: 'εἶναι', part: 'ὤν, οὖσα, ὄν' } },
    impf: { act: { ind: ['ἤμην (ἦν)', 'ἦς (ἦσθα)', 'ἦν', 'ἦμεν', 'ἦτε', 'ἦσαν'] } },
    fut: { med: { ind: ['ἔσομαι', 'ἔσῃ', 'ἔσται', 'ἐσόμεθα', 'ἔσεσθε', 'ἔσονται'], inf: 'ἔσεσθαι', part: 'ἐσόμενος, -η, -ον' } },
  };
  const CONTRACTOS = {
    titulo: 'Verbos contractos: presente activo', filas: PERS.concat(['infinitivo', 'participio']),
    cols: { 'τιμάω (-α-)': ['τιμῶ', 'τιμᾷς', 'τιμᾷ', 'τιμῶμεν', 'τιμᾶτε', 'τιμῶσι(ν)', 'τιμᾶν', 'τιμῶν'],
      'ποιέω (-ε-)': ['ποιῶ', 'ποιεῖς', 'ποιεῖ', 'ποιοῦμεν', 'ποιεῖτε', 'ποιοῦσι(ν)', 'ποιεῖν', 'ποιῶν'],
      'δηλόω (-ο-)': ['δηλῶ', 'δηλοῖς', 'δηλοῖ', 'δηλοῦμεν', 'δηλοῦτε', 'δηλοῦσι(ν)', 'δηλοῦν', 'δηλῶν'] },
  };
  const VERBOS_MI = {
    titulo: 'Verbos en -μι: presente activo', filas: PERS.concat(['infinitivo', 'participio']),
    cols: { 'δίδωμι': ['δίδωμι', 'δίδως', 'δίδωσι(ν)', 'δίδομεν', 'δίδοτε', 'διδόασι(ν)', 'διδόναι', 'διδούς'],
      'τίθημι': ['τίθημι', 'τίθης', 'τίθησι(ν)', 'τίθεμεν', 'τίθετε', 'τιθέασι(ν)', 'τιθέναι', 'τιθείς'],
      'ἵστημι': ['ἵστημι', 'ἵστης', 'ἵστησι(ν)', 'ἵσταμεν', 'ἵστατε', 'ἱστᾶσι(ν)', 'ἱστάναι', 'ἱστάς'] },
    nota: 'Las desinencias se unen al tema sin vocal temática (-μι, -ς, -σι). El presente reduplica con ι (δί-δω-μι). Aoristos: ἔδωκα, ἔθηκα (activos en -κα) y ἔστην (radical, «me puse en pie»).',
  };

  // declinaciones: [nom, gen, dat, ac, voc] en singular y luego en plural
  const D = (s, p) => s.split(' ').concat(p.split(' ')).map(x => x === '-' ? null : x);
  const NOMBRES_MODELO = {
    logos: { t: 'λόγος, -ου, ὁ (2.ª declinación, masculino)', f: D('λόγος λόγου λόγῳ λόγον λόγε', 'λόγοι λόγων λόγοις λόγους λόγοι') },
    hodos: { t: 'ὁδός, -οῦ, ἡ (2.ª declinación, femenino: se declina como λόγος)', f: D('ὁδός ὁδοῦ ὁδῷ ὁδόν ὁδέ', 'ὁδοί ὁδῶν ὁδοῖς ὁδούς ὁδοί') },
    doron: { t: 'δῶρον, -ου, τό (2.ª declinación, neutro)', f: D('δῶρον δώρου δώρῳ δῶρον δῶρον', 'δῶρα δώρων δώροις δῶρα δῶρα') },
    chora: { t: 'χώρα, -ας, ἡ (1.ª declinación, -α tras ε, ι, ρ)', f: D('χώρα χώρας χώρᾳ χώραν χώρα', 'χῶραι χωρῶν χώραις χώρας χῶραι') },
    doxa: { t: 'δόξα, -ης, ἡ (1.ª declinación, -α tras otra consonante)', f: D('δόξα δόξης δόξῃ δόξαν δόξα', 'δόξαι δοξῶν δόξαις δόξας δόξαι') },
    time: { t: 'τιμή, -ῆς, ἡ (1.ª declinación, -η)', f: D('τιμή τιμῆς τιμῇ τιμήν τιμή', 'τιμαί τιμῶν τιμαῖς τιμάς τιμαί') },
    neanias: { t: 'νεανίας, -ου, ὁ (1.ª declinación, masculino en -ας)', f: D('νεανίας νεανίου νεανίᾳ νεανίαν νεανία', 'νεανίαι νεανιῶν νεανίαις νεανίας νεανίαι') },
    polites: { t: 'πολίτης, -ου, ὁ (1.ª declinación, masculino en -ης)', f: D('πολίτης πολίτου πολίτῃ πολίτην πολῖτα', 'πολῖται πολιτῶν πολίταις πολίτας πολῖται') },
    phylax: { t: 'φύλαξ, -ακος, ὁ (3.ª declinación, tema en consonante)', f: D('φύλαξ φύλακος φύλακι φύλακα φύλαξ', 'φύλακες φυλάκων φύλαξι(ν) φύλακας φύλακες'),
      nota: 'En la 3.ª declinación el tema se ve en el genitivo (φύλακ-ος); las terminaciones son las mismas para todos los temas en consonante: -ος, -ι, -α | -ες, -ων, -σι(ν), -ας.' },
    soma: { t: 'σῶμα, -ατος, τό (3.ª declinación, neutro en -μα)', f: D('σῶμα σώματος σώματι σῶμα σῶμα', 'σώματα σωμάτων σώμασι(ν) σώματα σώματα') },
    polis: { t: 'πόλις, -εως, ἡ (3.ª declinación, tema en -ι/-ε)', f: D('πόλις πόλεως πόλει πόλιν πόλι', 'πόλεις πόλεων πόλεσι(ν) πόλεις πόλεις') },
    genos: { t: 'γένος, -ους, τό (3.ª declinación, neutro en -ος, tema en -εσ-)', f: D('γένος γένους γένει γένος γένος', 'γένη γενῶν γένεσι(ν) γένη γένη') },
    basileus: { t: 'βασιλεύς, -έως, ὁ (3.ª declinación, tema en -ευ-)', f: D('βασιλεύς βασιλέως βασιλεῖ βασιλέα βασιλεῦ', 'βασιλεῖς βασιλέων βασιλεῦσι(ν) βασιλέας βασιλεῖς') },
    pater: { t: 'πατήρ, πατρός, ὁ (3.ª declinación, tema en -ερ-)', f: D('πατήρ πατρός πατρί πατέρα πάτερ', 'πατέρες πατέρων πατράσι(ν) πατέρας πατέρες') },
  };
  // [m, f, n], cada uno con 10 formas como arriba
  const T = (m, f, n) => ({ m: m.split(' | ').flatMap(x => x.split(' ')).map(x => x === '-' ? null : x),
    f: f.split(' | ').flatMap(x => x.split(' ')).map(x => x === '-' ? null : x), n: n.split(' | ').flatMap(x => x.split(' ')).map(x => x === '-' ? null : x) });
  const TRES = {
    articulo: { t: 'El artículo ὁ, ἡ, τό', g: T('ὁ τοῦ τῷ τόν - | οἱ τῶν τοῖς τούς -', 'ἡ τῆς τῇ τήν - | αἱ τῶν ταῖς τάς -', 'τό τοῦ τῷ τό - | τά τῶν τοῖς τά -') },
    agathos: { t: 'ἀγαθός, -ή, -όν (adjetivo de tres terminaciones)', g: T('ἀγαθός ἀγαθοῦ ἀγαθῷ ἀγαθόν ἀγαθέ | ἀγαθοί ἀγαθῶν ἀγαθοῖς ἀγαθούς ἀγαθοί',
      'ἀγαθή ἀγαθῆς ἀγαθῇ ἀγαθήν ἀγαθή | ἀγαθαί ἀγαθῶν ἀγαθαῖς ἀγαθάς ἀγαθαί', 'ἀγαθόν ἀγαθοῦ ἀγαθῷ ἀγαθόν ἀγαθόν | ἀγαθά ἀγαθῶν ἀγαθοῖς ἀγαθά ἀγαθά') },
    dikaios: { t: 'δίκαιος, -α, -ον (femenino en -α tras ε, ι, ρ)', g: T('δίκαιος δικαίου δικαίῳ δίκαιον δίκαιε | δίκαιοι δικαίων δικαίοις δικαίους δίκαιοι',
      'δικαία δικαίας δικαίᾳ δικαίαν δικαία | δίκαιαι δικαίων δικαίαις δικαίας δίκαιαι', 'δίκαιον δικαίου δικαίῳ δίκαιον δίκαιον | δίκαια δικαίων δικαίοις δίκαια δίκαια') },
    athanatos: { t: 'ἀθάνατος, -ον (adjetivo de dos terminaciones: masculino = femenino)', g: T('ἀθάνατος ἀθανάτου ἀθανάτῳ ἀθάνατον ἀθάνατε | ἀθάνατοι ἀθανάτων ἀθανάτοις ἀθανάτους ἀθάνατοι',
      'ἀθάνατος ἀθανάτου ἀθανάτῳ ἀθάνατον ἀθάνατε | ἀθάνατοι ἀθανάτων ἀθανάτοις ἀθανάτους ἀθάνατοι', 'ἀθάνατον ἀθανάτου ἀθανάτῳ ἀθάνατον ἀθάνατον | ἀθάνατα ἀθανάτων ἀθανάτοις ἀθάνατα ἀθάνατα') },
    alethes: { t: 'ἀληθής, -ές (3.ª declinación, tema en -εσ-)', g: T('ἀληθής ἀληθοῦς ἀληθεῖ ἀληθῆ ἀληθές | ἀληθεῖς ἀληθῶν ἀληθέσι(ν) ἀληθεῖς ἀληθεῖς',
      'ἀληθής ἀληθοῦς ἀληθεῖ ἀληθῆ ἀληθές | ἀληθεῖς ἀληθῶν ἀληθέσι(ν) ἀληθεῖς ἀληθεῖς', 'ἀληθές ἀληθοῦς ἀληθεῖ ἀληθές ἀληθές | ἀληθῆ ἀληθῶν ἀληθέσι(ν) ἀληθῆ ἀληθῆ') },
    pas: { t: 'πᾶς, πᾶσα, πᾶν «todo» (3.ª y 1.ª declinación)', g: T('πᾶς παντός παντί πάντα - | πάντες πάντων πᾶσι(ν) πάντας -',
      'πᾶσα πάσης πάσῃ πᾶσαν - | πᾶσαι πασῶν πάσαις πάσας -', 'πᾶν παντός παντί πᾶν - | πάντα πάντων πᾶσι(ν) πάντα -') },
    megas: { t: 'μέγας, μεγάλη, μέγα «grande» (irregular)', g: T('μέγας μεγάλου μεγάλῳ μέγαν μεγάλε | μεγάλοι μεγάλων μεγάλοις μεγάλους μεγάλοι',
      'μεγάλη μεγάλης μεγάλῃ μεγάλην μεγάλη | μεγάλαι μεγάλων μεγάλαις μεγάλας μεγάλαι', 'μέγα μεγάλου μεγάλῳ μέγα μέγα | μεγάλα μεγάλων μεγάλοις μεγάλα μεγάλα') },
    polys: { t: 'πολύς, πολλή, πολύ «mucho» (irregular)', g: T('πολύς πολλοῦ πολλῷ πολύν - | πολλοί πολλῶν πολλοῖς πολλούς -',
      'πολλή πολλῆς πολλῇ πολλήν - | πολλαί πολλῶν πολλαῖς πολλάς -', 'πολύ πολλοῦ πολλῷ πολύ - | πολλά πολλῶν πολλοῖς πολλά -') },
    autos: { t: 'αὐτός, -ή, -ό «él, ella, ello; mismo»', g: T('αὐτός αὐτοῦ αὐτῷ αὐτόν - | αὐτοί αὐτῶν αὐτοῖς αὐτούς -',
      'αὐτή αὐτῆς αὐτῇ αὐτήν - | αὐταί αὐτῶν αὐταῖς αὐτάς -', 'αὐτό αὐτοῦ αὐτῷ αὐτό - | αὐτά αὐτῶν αὐτοῖς αὐτά -') },
    houtos: { t: 'οὗτος, αὕτη, τοῦτο «este»', g: T('οὗτος τούτου τούτῳ τοῦτον - | οὗτοι τούτων τούτοις τούτους -',
      'αὕτη ταύτης ταύτῃ ταύτην - | αὗται τούτων ταύταις ταύτας -', 'τοῦτο τούτου τούτῳ τοῦτο - | ταῦτα τούτων τούτοις ταῦτα -') },
    hode: { t: 'ὅδε, ἥδε, τόδε «este (que aquí está, que sigue)»: artículo + -δε', g: T('ὅδε τοῦδε τῷδε τόνδε - | οἵδε τῶνδε τοῖσδε τούσδε -',
      'ἥδε τῆσδε τῇδε τήνδε - | αἵδε τῶνδε ταῖσδε τάσδε -', 'τόδε τοῦδε τῷδε τόδε - | τάδε τῶνδε τοῖσδε τάδε -') },
    ekeinos: { t: 'ἐκεῖνος, -η, -ο «aquel»', g: T('ἐκεῖνος ἐκείνου ἐκείνῳ ἐκεῖνον - | ἐκεῖνοι ἐκείνων ἐκείνοις ἐκείνους -',
      'ἐκείνη ἐκείνης ἐκείνῃ ἐκείνην - | ἐκεῖναι ἐκείνων ἐκείναις ἐκείνας -', 'ἐκεῖνο ἐκείνου ἐκείνῳ ἐκεῖνο - | ἐκεῖνα ἐκείνων ἐκείνοις ἐκεῖνα -') },
    hos: { t: 'ὅς, ἥ, ὅ «que, el cual» (relativo)', g: T('ὅς οὗ ᾧ ὅν - | οἵ ὧν οἷς οὕς -', 'ἥ ἧς ᾗ ἥν - | αἵ ὧν αἷς ἅς -', 'ὅ οὗ ᾧ ὅ - | ἅ ὧν οἷς ἅ -') },
    // participios
    'pres-act': { t: 'Participio presente activo: λύων, λύουσα, λῦον', g: T('λύων λύοντος λύοντι λύοντα - | λύοντες λυόντων λύουσι(ν) λύοντας -',
      'λύουσα λυούσης λυούσῃ λύουσαν - | λύουσαι λυουσῶν λυούσαις λυούσας -', 'λῦον λύοντος λύοντι λῦον - | λύοντα λυόντων λύουσι(ν) λύοντα -') },
    'aor-act': { t: 'Participio aoristo activo: λύσας, λύσασα, λῦσαν', g: T('λύσας λύσαντος λύσαντι λύσαντα - | λύσαντες λυσάντων λύσασι(ν) λύσαντας -',
      'λύσασα λυσάσης λυσάσῃ λύσασαν - | λύσασαι λυσασῶν λυσάσαις λυσάσας -', 'λῦσαν λύσαντος λύσαντι λῦσαν - | λύσαντα λυσάντων λύσασι(ν) λύσαντα -') },
    'aor-pas': { t: 'Participio aoristo pasivo: λυθείς, λυθεῖσα, λυθέν', g: T('λυθείς λυθέντος λυθέντι λυθέντα - | λυθέντες λυθέντων λυθεῖσι(ν) λυθέντας -',
      'λυθεῖσα λυθείσης λυθείσῃ λυθεῖσαν - | λυθεῖσαι λυθεισῶν λυθείσαις λυθείσας -', 'λυθέν λυθέντος λυθέντι λυθέν - | λυθέντα λυθέντων λυθεῖσι(ν) λυθέντα -') },
    'perf-act': { t: 'Participio perfecto activo: λελυκώς, λελυκυῖα, λελυκός', g: T('λελυκώς λελυκότος λελυκότι λελυκότα - | λελυκότες λελυκότων λελυκόσι(ν) λελυκότας -',
      'λελυκυῖα λελυκυίας λελυκυίᾳ λελυκυῖαν - | λελυκυῖαι λελυκυιῶν λελυκυίαις λελυκυίας -', 'λελυκός λελυκότος λελυκότι λελυκός - | λελυκότα λελυκότων λελυκόσι(ν) λελυκότα -') },
    'pres-mp': { t: 'Participio presente medio-pasivo: λυόμενος, -η, -ον', g: T('λυόμενος λυομένου λυομένῳ λυόμενον - | λυόμενοι λυομένων λυομένοις λυομένους -',
      'λυομένη λυομένης λυομένῃ λυομένην - | λυόμεναι λυομένων λυομέναις λυομένας -', 'λυόμενον λυομένου λυομένῳ λυόμενον - | λυόμενα λυομένων λυομένοις λυόμενα -') },
    'perf-mp': { t: 'Participio perfecto medio-pasivo: λελυμένος, -η, -ον', g: T('λελυμένος λελυμένου λελυμένῳ λελυμένον - | λελυμένοι λελυμένων λελυμένοις λελυμένους -',
      'λελυμένη λελυμένης λελυμένῃ λελυμένην - | λελυμέναι λελυμένων λελυμέναις λελυμένας -', 'λελυμένον λελυμένου λελυμένῳ λελυμένον - | λελυμένα λελυμένων λελυμένοις λελυμένα -') },
    on: { t: 'Participio de εἰμί: ὤν, οὖσα, ὄν «siendo, que es»', g: T('ὤν ὄντος ὄντι ὄντα - | ὄντες ὄντων οὖσι(ν) ὄντας -',
      'οὖσα οὔσης οὔσῃ οὖσαν - | οὖσαι οὐσῶν οὔσαις οὔσας -', 'ὄν ὄντος ὄντι ὄν - | ὄντα ὄντων οὖσι(ν) ὄντα -') },
  };
  // los demás participios se derivan de los modelos cambiando el tema
  const derivar = (base, de, a, titulo) => ({ t: titulo, g: Object.fromEntries(Object.entries(TRES[base].g).map(([k, v]) => [k, v.map(x => x && de.reduce((s, d, i) => s.split(d).join(a[i]), x))])) });
  TRES['fut-act'] = derivar('pres-act', ['λύ', 'λυ', 'λῦ'], ['λύσ', 'λυσ', 'λῦσ'], 'Participio futuro activo: λύσων, λύσουσα, λῦσον');
  TRES['aor-med'] = derivar('pres-mp', ['λυόμεν', 'λυομέν'], ['λυσάμεν', 'λυσαμέν'], 'Participio aoristo medio: λυσάμενος, -η, -ον');
  TRES['fut-med'] = derivar('pres-mp', ['λυόμεν', 'λυομέν'], ['λυσόμεν', 'λυσομέν'], 'Participio futuro medio: λυσόμενος, -η, -ον');
  TRES['fut-pas'] = derivar('pres-mp', ['λυόμεν', 'λυομέν'], ['λυθησόμεν', 'λυθησομέν'], 'Participio futuro pasivo: λυθησόμενος, -η, -ον');
  const PERSONALES = {
    t: 'Pronombres personales (las formas sin acento son enclíticas)',
    cols: { 'ἐγώ «yo»': D('ἐγώ ἐμοῦ/μου ἐμοί/μοι ἐμέ/με -', 'ἡμεῖς ἡμῶν ἡμῖν ἡμᾶς -'), 'σύ «tú»': D('σύ σοῦ/σου σοί/σοι σέ/σε σύ', 'ὑμεῖς ὑμῶν ὑμῖν ὑμᾶς ὑμεῖς') },
  };

  const CASO_I = { nom: 0, gen: 1, dat: 2, ac: 3, voc: 4 }, CASO_N = ['nom.', 'gen.', 'dat.', 'ac.', 'voc.'];
  const TERMINACIONES = {
    'nom-sg': '-ος (2.ª: λόγος), -ον (2.ª n.: δῶρον), -η/-α (1.ª: τιμή, χώρα), -ης/-ας (1.ª m.: πολίτης), varias en 3.ª (φύλαξ, σῶμα, πόλις)',
    'gen-sg': '-ου (2.ª y 1.ª m.), -ης/-ας (1.ª f.), -ος (3.ª: φύλακος, σώματος), -ους (3.ª en -εσ-: γένους), -εως (3.ª: πόλεως)',
    'dat-sg': '-ῳ (2.ª), -ῃ/-ᾳ (1.ª), -ι (3.ª: φύλακι, πόλει). la iota suscrita es la marca del dativo singular de 1.ª y 2.ª',
    'ac-sg': '-ον (2.ª), -ην/-αν (1.ª), -α (3.ª tema en consonante: φύλακα), -ιν/-υν (3.ª en vocal: πόλιν); en neutros = nominativo',
    'voc-sg': '-ε (2.ª: κύριε), -α (1.ª m. en -της: πολῖτα); en lo demás suele ser igual al nominativo o el tema puro (πάτερ, βασιλεῦ)',
    'nom-pl': '-οι (2.ª), -αι (1.ª), -ες (3.ª), -α (neutros de todas las declinaciones), -εις (3.ª en -ι/-ευ)',
    'gen-pl': '-ων en todas las declinaciones (1.ª siempre -ῶν)',
    'dat-pl': '-οις (2.ª), -αις (1.ª), -σι(ν) (3.ª: φύλαξι, σώμασι)',
    'ac-pl': '-ους (2.ª), -ας (1.ª y 3.ª), -εις (3.ª en -ι), -α (neutros)',
    'voc-pl': 'igual al nominativo plural',
  };

  function tablaUna(titulo, formas, m, nota) {
    const caso = m.caso || [], num = m.numero || [];
    let t = `<table class="parad"><caption>${h(titulo)}</caption><tr><th></th><th>sg.</th><th>pl.</th></tr>`;
    for (let c = 0; c < 5; c++) {
      if (formas[c] === null && formas[c + 5] === null) continue;
      const k = Object.keys(CASO_I)[c];
      t += `<tr><th>${CASO_N[c]}</th>` + [0, 5].map((o, j) => {
        const marca = caso.includes(k) && (!num.length || num.includes(j ? 'pl' : 'sg'));
        return `<td${marca ? ' class="aqui"' : ''}>${terminacion(formas, c + o)}</td>`;
      }).join('') + '</tr>';
    }
    return t + '</table>' + (nota ? `<p class="nota">${nota}</p>` : '');
  }
  function tablaTres(titulo, g, m, nota) {
    const caso = m.caso || [], num = m.numero || [], gen = m.genero || [];
    const todas = [...g.m, ...g.f, ...g.n];
    let t = `<p class="titP">${h(titulo)}</p><div class="tablas">`;
    for (const [n, o] of [['sg', 0], ['pl', 5]]) {
      t += `<table class="parad"><tr><th>${n === 'sg' ? 'sg.' : 'pl.'}</th><th>m.</th><th>f.</th><th>n.</th></tr>`;
      for (let c = 0; c < 5; c++) {
        if (['m', 'f', 'n'].every(x => g[x][c + o] === null)) continue;
        const k = Object.keys(CASO_I)[c];
        t += `<tr><th>${CASO_N[c]}</th>` + ['m', 'f', 'n'].map(x => {
          const marca = caso.includes(k) && (!num.length || num.includes(n)) && (!gen.length || gen.includes(x));
          return `<td${marca ? ' class="aqui"' : ''}>${terminacion(g[x], c + o, todas)}</td>`;
        }).join('') + '</tr>';
      }
      t += '</table>';
    }
    return t + '</div>' + (nota ? `<p class="nota">${nota}</p>` : '');
  }
  // resalta la terminación: lo que sigue al tema común de todas las formas
  function terminacion(formas, i, grupo = formas) {
    const f = formas[i]; if (!f) return '—';
    const llanas = grupo.filter(Boolean).map(x => sinMarcas(x.replace(/\(.*?\)|\/.*/g, '')));
    let p = 0; const a = llanas[0];
    while (p < a.length && llanas.every(x => x[p] === a[p])) p++;
    if (p < 2 || f.includes('/')) return h(f);
    // p letras base del tema → posición en la forma con diacríticos
    const N = [...f.normalize('NFD')]; let k = 0, j = 0;
    while (j < N.length && (k < p || /[̀-ͯ]/.test(N[j]))) { if (!/[̀-ͯ]/.test(N[j])) k++; j++; }
    return h(N.slice(0, j).join('').normalize('NFC')) + '<b>' + h(N.slice(j).join('').normalize('NFC')) + '</b>';
  }
  function tablaVerbo(titulo, datos, m, nota) {
    const modos = ['ind', 'subj', 'opt', 'imper'].filter(x => datos[x]);
    const fila = m.persona && m.numero.length ? (m.persona - 1) + (m.numero.includes('pl') ? 3 : 0) : -1;
    let t = `<table class="parad"><caption>${h(titulo)}</caption><tr><th></th>${modos.map(x => `<th>${{ ind: 'indic.', subj: 'subj.', opt: 'opt.', imper: 'imper.' }[x]}</th>`).join('')}</tr>`;
    PERS.forEach((p, i) => {
      if (modos.every(x => !datos[x][i])) return;
      t += `<tr><th>${p}</th>` + modos.map(x => `<td${x === m.modo && i === fila ? ' class="aqui"' : ''}>${h(datos[x][i] || '—')}</td>`).join('') + '</tr>';
    });
    t += '</table>';
    const extra = [['inf', 'infinitivo'], ['part', 'participio']].filter(([k]) => datos[k])
      .map(([k, n]) => `<span${m.modo === k ? ' class="aqui"' : ''}>${n}: <span lang="grc">${h(datos[k])}</span></span>`).join(' · ');
    return t + (extra ? `<p class="infpart">${extra}</p>` : '') + (nota ? `<p class="nota">${nota}</p>` : '');
  }
  function tablaCols(def, resaltar) {
    const ks = Object.keys(def.cols);
    let t = `<table class="parad"><caption>${h(def.titulo)}</caption><tr><th></th>${ks.map(k => `<th lang="grc">${h(k)}</th>`).join('')}</tr>`;
    def.filas.forEach((f, i) => { t += `<tr><th>${h(f)}</th>${ks.map(k => `<td${resaltar === k ? ' class="col"' : ''}>${h(def.cols[k][i])}</td>`).join('')}</tr>`; });
    return t + '</table>' + (def.nota ? `<p class="nota">${def.nota}</p>` : '');
  }

  const primera = lema => (String(lema).split(/[\s,(/]/)[0] || '').trim();
  function vozModelo(tiempo, voz, forma) {
    if (['pres', 'impf', 'perf', 'plpf'].includes(tiempo)) return voz === 'act' || !voz ? 'act' : 'mp';
    if (voz === 'mp') return /θη|θε|θει/.test(sinMarcas(forma)) ? 'pas' : 'med';
    return voz || 'act';
  }
  // Paradigma modelo para la forma analizada. cabeza: encabezado del léxico («ἀήρ, ἀέρος, ὁ»), si lo hay.
  function paradigma(forma, m, cabeza) {
    const lema = primera(m.lema), L = sinMarcas(lema), extra = [];
    const cab = String(cabeza || m.lema || '');
    // segunda parte del encabezado: el genitivo («ἀήρ, ἀέρος, ὁ»), salvo que sea sólo el artículo («ψυχή, ἡ»)
    const seg2 = (cab.split(',')[1] || '').trim(), gen2 = /^(ὁ|ἡ|τό|οἱ|αἱ|τά)$/.test(seg2) ? '' : sinMarcas(seg2);
    // ----- verbos
    if (m.modo) {
      const esEimi = L === 'ειμι' && !/ιεναι|ιων/.test(sinMarcas(forma));
      const tiempo = m.tiempo || 'pres', voz = vozModelo(tiempo, m.voz, forma);
      const fuente = esEimi ? EIMI : LYO, nombre = esEimi ? 'εἰμί' : 'λύω';
      const datosT = fuente[tiempo]; let datos = datosT && (datosT[voz] || datosT[Object.keys(datosT)[0]]);
      let html = '';
      if (m.modo === 'part' && !esEimi) {
        const k = `${tiempo}-${voz === 'med' && ['pres', 'perf'].includes(tiempo) ? 'mp' : voz}`;
        const p = TRES[k] || TRES[`${tiempo}-mp`];
        if (p) html += tablaTres(p.t, p.g, m, 'El participio se declina como un adjetivo: el de activa en -ντ- sigue la 3.ª declinación en masculino y neutro y la 1.ª en femenino; el de -μενος, como ἀγαθός.');
      } else if (m.modo === 'part' && esEimi && tiempo === 'pres') html += tablaTres(TRES.on.t, TRES.on.g, m);
      if (datos) {
        const tit = `${nombre}: ${NOMBRES.tiempo[tiempo]} ${NOMBRES.voz[voz === 'mp' ? 'mp' : voz]}`;
        const nota = esEimi ? 'εἰμί «ser, estar» es irregular y no tiene voz; su futuro es medio (ἔσομαι). En koiné la 1.ª sg. del imperfecto es ἤμην y la 3.ª pl. del imperativo, ἔστωσαν.'
          : `Modelo regular: λύω «desatar». Busca la casilla resaltada y compárala con tu forma (<span lang="grc">${h(forma)}</span>): las desinencias son las mismas; cambian el tema${tiempo === 'aor' && voz !== 'pas' ? ' y, en aoristos temáticos (ἔλαβον, εἶπον), el sufijo: en vez de -σα- llevan las desinencias del imperfecto' : ''}.`;
        html += tablaVerbo(tit, datos, m, nota);
      } else html += `<p class="nota">No hay ${NOMBRES.tiempo[tiempo] || 'ese tiempo'} ${NOMBRES.voz[voz] || ''} en el modelo de ${nombre}.</p>`;
      if (/[αεο]ω$/.test(L) && ['pres', 'impf'].includes(tiempo)) extra.push(tablaCols(CONTRACTOS, Object.keys(CONTRACTOS.cols)[{ α: 0, ε: 1, ο: 2 }[L.at(-2)]]));
      if (/μι$/.test(L) && !esEimi) extra.push(tablaCols(VERBOS_MI, Object.keys(VERBOS_MI.cols).find(k => L.endsWith(sinMarcas(k).slice(-5)))));
      return html + extra.join('');
    }
    // ----- artículo y pronombres
    if (m.cat === 'articulo') return tablaTres(TRES.articulo.t, TRES.articulo.g, m);
    if (m.cat === 'pronombre' || m.cat === 'adjetivo' || m.cat === 'numeral') {
      const pr = { εγω: 'p', συ: 'p', ημεισ: 'p', υμεισ: 'p', αυτοσ: 'autos', ουτοσ: 'houtos', οδε: 'hode', εκεινοσ: 'ekeinos', οσ: 'hos', πασ: 'pas', μεγασ: 'megas', πολυσ: 'polys' }[L];
      if (pr === 'p') {
        const cols = PERSONALES.cols, k = L === 'συ' || L === 'υμεισ' ? 'σύ «tú»' : 'ἐγώ «yo»';
        return tablaUna(`${k}: ${PERSONALES.t}`, cols[k], m) + `<p class="nota">El otro: ${h(Object.keys(cols).find(x => x !== k))} → ${h(cols[Object.keys(cols).find(x => x !== k)].filter(Boolean).join(', '))}.</p>`;
      }
      if (pr) return tablaTres(TRES[pr].t, TRES[pr].g, m);
      if (m.cat !== 'adjetivo') return '';
      // adjetivos regulares
      if (/ησ$/.test(L) && /ουσ|εσ/.test(sinMarcas(cab))) return tablaTres(TRES.alethes.t, TRES.alethes.g, m);
      if (/οσ$/.test(L)) {
        const terms = sinMarcas(cab).split(',').map(x => x.trim());
        if (terms.length === 2 && /^-?ον$/.test(terms[1]) || m.notas.some(n => /dos terminaciones/.test(n)))
          return tablaTres(TRES.athanatos.t, TRES.athanatos.g, m, 'Muchos compuestos (sobre todo con ἀ- privativa) tienen la misma forma para masculino y femenino.');
        const pura = /[ειρ]οσ$/.test(L) || terms.some(t => /^-?α$/.test(t));
        const md = pura ? TRES.dikaios : TRES.agathos;
        return tablaTres(md.t, md.g, m, 'Modelo para las terminaciones. El acento de cada adjetivo es el de su lema y tiende a quedarse en la misma sílaba.');
      }
      return '';
    }
    // ----- sustantivos y nombres propios
    if (m.cat === 'sustantivo' || m.cat === 'nombre') {
      const g = m.genero[0];
      let k;
      if (/ματοσ$/.test(gen2) || (/μα$/.test(L) && g === 'n')) k = 'soma';
      else if (/ευσ$/.test(L)) k = 'basileus';
      else if (/^(πατηρ|μητηρ|θυγατηρ|γαστηρ)$/.test(L) || /τροσ$/.test(gen2)) k = 'pater';
      else if (/ισ$/.test(L) && (/εωσ$/.test(gen2) || !gen2) && g === 'f') k = 'polis';
      else if (/οσ$/.test(L) && g === 'n') k = 'genos';
      else if (/η$/.test(L)) k = 'time';
      else if (/α$/.test(L) && g !== 'n') k = /[ειρ]α$/.test(L) ? 'chora' : 'doxa';
      else if (/ασ$/.test(L) && g === 'm' && (!gen2 || /ου$/.test(gen2))) k = 'neanias';
      else if (/ησ$/.test(L) && g === 'm' && (!gen2 || /ου$/.test(gen2))) k = 'polites';
      else if (/οσ$/.test(L) && (!gen2 || /ου$/.test(gen2))) k = g === 'f' ? 'hodos' : 'logos';
      else if (/ον$/.test(L) && g === 'n') k = 'doron';
      else k = 'phylax';
      const md = NOMBRES_MODELO[k];
      let nota = md.nota || '';
      if (k === 'phylax') nota = (gen2 ? `El genitivo de <span lang="grc">${h(lema)}</span> es <span lang="grc">${h(seg2)}</span>: ahí se ve su tema. ` : '') + nota;
      return tablaUna(md.t, md.f, m, nota);
    }
    return '';
  }

  // ================================================================ pistas en la forma
  function pistas(forma, m) {
    const F = sinMarcas(forma.replace(/[^\p{L}\p{M}]/gu, '')), L = sinMarcas(primera(m.lema)), p = [];
    if (m.cat === 'verbo' || m.modo) {
      if (m.modo === 'ind' && ['aor', 'impf', 'plpf'].includes(m.tiempo)) {
        if (F[0] === 'ε' && L[0] !== 'ε') p.push('<b>Aumento</b> ἐ- al principio: marca de pasado en indicativo.');
        else if (F[0] === 'η' && /^[αε]/.test(L)) p.push('<b>Aumento temporal</b>: la vocal inicial se alarga (α, ε → η).');
        else p.push('Debería llevar <b>aumento</b> (ἐ- o vocal inicial alargada). Si es un compuesto, búscalo después de la preposición (ἀπ-έ-λυσα, κατ-έ-βην).');
      }
      if (m.tiempo === 'aor' && m.voz !== 'pas' && m.voz !== 'mp') {
        const conS = /[σψξ]/.test(F.slice(1)) && !/[σψξ]/.test(L.slice(0, -1));
        if (conS) p.push('<b>-σ-</b> (o ψ = π/β/φ + σ, ξ = κ/γ/χ + σ): aoristo <b>sigmático</b>.');
        else if (/[λμνρ]ω$/.test(L)) p.push('Sin -σ-: puede ser un aoristo <b>líquido</b> (verbos con tema en λ, μ, ν, ρ pierden la σ y alargan la vocal: μένω → ἔμεινα).');
        else p.push('Sin -σ-: aoristo <b>temático</b> (segundo aoristo) o <b>radical</b>; el tema cambia respecto del presente (λαμβάνω → ἔλαβον, λέγω → εἶπον). Apréndelo como parte del verbo.');
      }
      if ((m.tiempo === 'aor' || m.tiempo === 'fut') && (m.voz === 'pas' || /θη|θε|θει|θω/.test(F))) {
        if (/θη|θε|θει|θω/.test(F)) p.push(`<b>-θη-/-θε-</b>: marca de la ${m.tiempo === 'fut' ? 'pasiva de futuro (-θησ-)' : 'pasiva de aoristo'}.`);
        else if (m.voz === 'pas') p.push('Pasiva sin θ: aoristo pasivo <b>segundo</b> (-η-: ἐγράφην).');
      }
      if (m.tiempo === 'fut' && m.voz !== 'pas' && /[σψξ]/.test(F.slice(1))) p.push('<b>-σ-</b> antes de la desinencia: futuro.');
      if (['perf', 'plpf'].includes(m.tiempo)) {
        const G = F.replace(/^ε(?=[^αεηιουω]ε)/, '');
        const asp = { φ: 'π', θ: 'τ', χ: 'κ' };
        if (G[1] === 'ε' && (G[2] === G[0] || asp[G[2]] === G[0])) p.push(`<b>Reduplicación</b> <span lang="grc">${h(G.slice(0, 2))}-</span>: la consonante inicial se repite con ε (si es aspirada, se repite sin aspirar: φ → πε-).`);
        else p.push('El perfecto lleva <b>reduplicación</b> (λέ-λυκα) o, si el verbo empieza por vocal o por dos consonantes, vocal alargada o ἐ-.');
        if (m.voz === 'act' && /κ[αεο]|κ$/.test(F.slice(2))) p.push('<b>-κ-</b>: perfecto activo débil (-κα).');
        else if (m.voz === 'act') p.push('Sin -κ-: perfecto <b>fuerte</b> (-α pegada a la raíz: γέγονα, οἶδα).');
        if (m.voz === 'mp') p.push('Medio-pasivo: desinencias pegadas al tema, sin vocal de unión (-μαι, -σαι, -ται, -μενος).');
      }
      if (/[αεο]ω$/.test(L) && ['pres', 'impf'].includes(m.tiempo)) p.push(`Verbo <b>contracto</b> (tema en -${L.at(-2)}-): esa vocal se funde con la de la desinencia (${{ α: 'α + ω → ω, α + ει → ᾳ', ε: 'ε + ω → ω, ε + ει → ει, ε + ο → ου', ο: 'ο + ω → ω, ο + ει → οι, ο + ο → ου' }[L.at(-2)]}). Abajo, los tres modelos.`);
      if (m.modo === 'subj') p.push('Vocal <b>larga</b> ω/η ante la desinencia: subjuntivo.');
      if (m.modo === 'opt' && /οι|αι|ειη|ιη/.test(F.slice(1))) p.push('<b>-οι-/-αι-/-ιη-</b>: marca del optativo.');
      if (m.modo === 'part') {
        if (/ντ|ουσ|ων$|ασ$|εισ$|ωσ$/.test(F) && !/μεν/.test(F)) p.push('<b>-ντ-</b> (o su resultado: -ων, -ουσα, -ας, -εις): participio <b>activo</b> (o aoristo pasivo, si hay -θε-).');
        if (/μεν/.test(F)) p.push('<b>-μεν-</b>: participio <b>medio o pasivo</b>; se declina como ἀγαθός.');
      }
      if (m.modo === 'inf') {
        const t = [['σθαι', '-σθαι: infinitivo medio o medio-pasivo'], ['ναι', '-ναι: aoristo pasivo, perfecto activo o verbo en -μι'], ['σαι', '-σαι: aoristo activo'], ['ειν', '-ειν: presente o futuro activo (o aoristo temático: λαβεῖν)'], ['ουν', '-οῦν: presente de verbo contracto en -ο'], ['αν', '-ᾶν: presente de verbo contracto en -α']].find(([e]) => F.endsWith(e));
        if (t) p.push(`<b>${t[1].split(':')[0]}</b>:${t[1].split(':')[1]}.`);
      }
      if (m.modo === 'imper' && m.persona === 2 && m.numero.includes('sg')) {
        const t = [['θητι', 'aoristo pasivo'], ['ηθι', 'aoristo pasivo segundo o radical'], ['σον', 'aoristo activo'], ['σαι', 'aoristo medio'], ['ου', 'presente medio (o aoristo temático medio)'], ['ε', 'presente activo o aoristo temático (λαβέ, εἰπέ)'], ['θι', 'atemático (ἴσθι, στῆθι)']].find(([e]) => F.endsWith(e));
        if (t) p.push(`Imperativo en <b>-${t[0]}</b>: típico del ${t[1]}.`);
      }
    } else if (m.caso.length) {
      for (const c of m.caso) for (const n of (m.numero.length ? m.numero : ['sg'])) {
        const t = TERMINACIONES[`${c}-${n}`];
        if (t) p.push(`<b>${NOMBRES.caso[c]} ${NOMBRES.numero[n]}</b>: ${t}.`);
      }
    }
    return p;
  }

  return { fonetica, morfologia, NOMBRES, EXPL, EXPL_NOTAS, paradigma, pistas, sinMarcas, primera, transliterar, monotonico };
})();
