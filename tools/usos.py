#!/usr/bin/env python3
"""Historia de cada palabra del léxico en el griego antiguo, a partir del corpus GLAUx.

GLAUx (Keersmaekers, KU Leuven) es un corpus lematizado automáticamente de unos 20 millones de
palabras, de Homero al siglo IV d. C., con la Septuaginta, el Nuevo Testamento, Filón, el Corpus
Hermeticum, los Oráculos caldeos, Plotino, Porfirio, Jámblico, Clemente y Orígenes, entre otros.
https://github.com/alekkeersmaekers/glaux · https://glaux.be

Para cada lema de lexico.md calcula cuántas veces aparece en cada etapa (y por cada 10 000 palabras),
en qué autores, la primera atestiguación del corpus, y elige pasajes con su referencia exacta.
Escribe datos/usos.json, que el sitio carga al abrir el léxico de una palabra.

    git clone --depth 1 https://github.com/alekkeersmaekers/glaux ../glaux
    python3 tools/usos.py ../glaux                # → datos/usos.json  (tarda unos minutos)
"""
import html, json, re, sys, unicodedata, collections, pathlib

RAIZ = pathlib.Path(__file__).resolve().parent.parent
GLAUX = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else RAIZ.parent / 'glaux')
SALIDA = RAIZ / 'datos' / 'usos.json'

# ------------------------------------------------------------------ etapas
ETAPAS = [
    ('arcaica', 'Época arcaica', 'Homero, Hesíodo, himnos homéricos, lírica (s. VIII–VI a. C.)'),
    ('clasica', 'Época clásica', 'Tragedia y comedia, historiadores, Platón, Aristóteles, oradores (s. V–IV a. C.)'),
    ('helenistica', 'Época helenística', 'Poesía alejandrina, Polibio, ciencia y filosofía helenísticas (s. III–I a. C.)'),
    ('lxx', 'Septuaginta', 'La Biblia griega judía (s. III–I a. C.)'),
    ('judaismo', 'Judaísmo helenístico', 'Filón de Alejandría, Flavio Josefo, pseudoepígrafos (s. I a. C. – II d. C.)'),
    ('nt', 'Nuevo Testamento', '(s. I d. C.)'),
    ('cristianos', 'Cristianismo antiguo', 'Padres apostólicos, apologistas, Clemente de Alejandría, Orígenes, Hipólito, Metodio (s. II–IV)'),
    ('filosofia', 'Filosofía y religión imperiales', 'Plutarco filósofo, estoicos, Corpus Hermeticum, Oráculos caldeos, Plotino, Porfirio, Jámblico (s. I–IV)'),
    ('imperial', 'Otra prosa y poesía imperial', 'Luciano, Galeno, Elio Arístides, historiadores, novela (s. I–IV)'),
]
JUDIOS = {'Philo Judaeus', 'Flavius Josephus', 'Aristeae Epistula', 'Josephus Et Aseneth', 'Testamentum Abrahae', 'Testamentum Jobi',
          'Testamentum Salomonis', 'Apocalypsis Sedrach', 'Apocalypsis Esdrae', 'Apocalypsis Adam', 'Liber Jubilaeorum',
          'Paraleipomena Jeremiou', 'Vitae Adam Et Evae', 'Aristeas'}
CRISTIANOS = {'Origenes', 'Clemens Alexandrinus', 'Methodius Episcopus', 'Hippolytus', 'Ignatius', 'Hermas', 'Polycarpus',
              'Barnabae Epistula', 'Didache Xii Apostolorum', 'Clemens Romanus et Clementina', 'Athenagoras', 'Tatianus', 'Theophilus',
              'Protevangelium Jacobi', 'Epistula Ad Diognetum', 'Gregorius Thaumaturgus', 'Seniores Apud Irenaeum',
              'Anonymus Ad Avircium Marcellum Contra Cataphrygas', 'Epitaphium Abercii', 'Acta Pauli', 'Pseudo-Clemens',
              'Sententiae Sexti', 'Acta Scillitanorum Martyrum', 'Acta Justini Et Septem Sodalium', 'Phileas'}
FILOSOFIA = {'Corpus Hermeticum', 'Oracula Chaldaica', 'Plotinus', 'Porphyrius', 'Iamblichus', 'Epictetus',
             'Marcus Aurelius Antoninus Imperator', 'Sextus Empiricus', 'Alexander', 'Nicomachus', 'Maximus', 'Cassius Longinus'}

# GLAUx fecha por el comienzo del intervalo: algunas fechas no sirven para ordenar etapas
# (Esquilo, o las cartas de los Siete Sabios y las fábulas esópicas, que son colecciones tardías).
FECHA = {'Aeschylus': -470, 'Aristoxenus': -330, 'Pythagoras': -100, 'Aesopus et Aesopica': 100, 'Septem Sapientes': 200,
         'Cleobuli Epistula': 200, 'Periander': 200, 'Pittacus': 200, 'Bias': 200, 'Cleobulus': 200, 'Thales': 200}
PRIORIDAD = {'Homerus': 0, 'Hesiodus': 1, 'Hymni Homerici': 2}    # a igual fecha, la primera atestiguación es la de Homero

def etapa(autor, fecha, genero):
    if autor == 'Septuaginta': return 'lxx'
    if autor == 'Novum Testamentum': return 'nt'
    if autor in JUDIOS: return 'judaismo'
    if autor in CRISTIANOS or autor.startswith(('Acta ', 'Vitae Sanct', 'Vitae Sancti')): return 'cristianos'
    if fecha < -500: return 'arcaica'
    if fecha < -300: return 'clasica'
    if fecha < -30: return 'helenistica'
    if autor in FILOSOFIA or genero in ('Philosophy', 'Philosophic Dialogue', 'Theology'): return 'filosofia'
    return 'imperial'

# ------------------------------------------------------------------ nombres y referencias
AUTORES = {
    'Homerus': 'Homero', 'Hesiodus': 'Hesíodo', 'Hymni Homerici': 'Himnos homéricos', 'Pindarus': 'Píndaro', 'Sappho': 'Safo',
    'Aeschylus': 'Esquilo', 'Sophocles': 'Sófocles', 'Euripides': 'Eurípides', 'Aristophanes': 'Aristófanes',
    'Herodotus': 'Heródoto', 'Thucydides': 'Tucídides', 'Xenophon': 'Jenofonte', 'Plato': 'Platón',
    'Aristoteles et Corpus Aristotelicum': 'Aristóteles', 'Demosthenes': 'Demóstenes', 'Isocrates': 'Isócrates', 'Lysias': 'Lisias',
    'Hippocrates et Corpus Hippocraticum': 'Corpus hipocrático', 'Heraclitus': 'Heráclito', 'Empedocles': 'Empédocles',
    'Theophrastus': 'Teofrasto', 'Callimachus': 'Calímaco', 'Theocritus': 'Teócrito', 'Apollonius Rhodius': 'Apolonio de Rodas',
    'Aratus': 'Arato', 'Polybius': 'Polibio', 'Diodorus Siculus': 'Diodoro Sículo', 'Strabo': 'Estrabón', 'Septuaginta': 'LXX',
    'Novum Testamentum': 'NT', 'Philo Judaeus': 'Filón', 'Flavius Josephus': 'Flavio Josefo', 'Plutarchus': 'Plutarco',
    'Lucianus': 'Luciano', 'Galenus': 'Galeno', 'Aelius Aristides': 'Elio Arístides', 'Epictetus': 'Epicteto',
    'Marcus Aurelius Antoninus Imperator': 'Marco Aurelio', 'Sextus Empiricus': 'Sexto Empírico', 'Diogenes Laertius': 'Diógenes Laercio',
    'Corpus Hermeticum': 'Corpus Hermeticum', 'Oracula Chaldaica': 'Oráculos caldeos', 'Plotinus': 'Plotino', 'Porphyrius': 'Porfirio',
    'Iamblichus': 'Jámblico', 'Origenes': 'Orígenes', 'Clemens Alexandrinus': 'Clemente de Alejandría', 'Hippolytus': 'Hipólito',
    'Methodius Episcopus': 'Metodio', 'Ignatius': 'Ignacio de Antioquía', 'Tatianus': 'Taciano', 'Theophilus': 'Teófilo de Antioquía',
    'Clemens Romanus et Clementina': 'Clemente Romano', 'Dio Chrysostomus': 'Dión de Prusa', 'Cassius Dio': 'Dión Casio',
    'Pausanias': 'Pausanias', 'Appianus': 'Apiano', 'Flavius Philostratus': 'Filóstrato', 'Artemidorus': 'Artemidoro',
    'Flavius Claudius Julianus Imperator': 'Juliano', 'Manetho': 'Manetón', 'Nicomachus': 'Nicómaco de Gerasa',
    'Dionysius Halicarnassensis': 'Dionisio de Halicarnaso', 'Flavius Arrianus': 'Arriano', 'Aesopus et Aesopica': 'Esopo',
}
NT = 'Mt Mc Lc Jn Hch Rm 1Co 2Co Gá Ef Flp Col 1Ts 2Ts 1Tm 2Tm Tit Flm Heb Sant 1Pe 2Pe 1Jn 2Jn 3Jn Jds Ap'.split()
LXX = {1: 'Gn', 2: 'Éx', 3: 'Lv', 4: 'Nm', 5: 'Dt', 6: 'Jos', 9: 'Jue', 10: 'Rt', 11: '1Sm', 12: '2Sm', 13: '1Re', 14: '2Re',
       15: '1Cr', 16: '2Cr', 17: '1Esd', 18: '2Esd', 19: 'Est', 20: 'Jdt', 21: 'Tob', 22: 'Tob (otra versión)', 23: '1Mac', 24: '2Mac',
       25: '3Mac', 26: '4Mac', 27: 'Sal', 28: 'Odas', 29: 'Prov', 30: 'Ecl', 31: 'Cant', 32: 'Job', 33: 'Sab', 34: 'Eclo',
       35: 'SalSl', 36: 'Os', 37: 'Am', 38: 'Miq', 39: 'Jl', 40: 'Abd', 41: 'Jon', 42: 'Nah', 43: 'Hab', 44: 'Sof', 45: 'Ag',
       46: 'Zac', 47: 'Mal', 48: 'Is', 49: 'Jr', 50: 'Bar', 51: 'Lam', 52: 'CtJr', 53: 'Ez', 54: 'Sus', 55: 'Sus (otra versión)',
       56: 'Dn', 57: 'Dn (otra versión)', 58: 'Bel', 59: 'Bel (otra versión)'}
ROMANOS = 'I II III IV V VI VII VIII IX X XI XII XIII XIV XV XVI XVII XVIII'.split()
OBRAS = {'0012-001': 'Il.', '0012-002': 'Od.', '0020-001': 'Teogonía', '0020-002': 'Trabajos y días'}
ATRIBS = re.compile(r' (form|lemma|postag|line|div_[a-z_]+)="([^"]*)"')

def nombre_obra(m):
    tid, autor, titulo = m['tlg'], m['autor'], m['titulo']
    if autor == 'Novum Testamentum': return NT[int(tid[5:]) - 1]
    if autor == 'Septuaginta': return LXX.get(int(tid[5:]), titulo)
    if autor == 'Corpus Hermeticum': return 'CH ' + ROMANOS[int(tid[5:]) - 1]
    if autor == 'Plotinus': return 'Plotino, Enn.'
    if tid in OBRAS: return (AUTORES.get(autor, autor) + ', ' if not OBRAS[tid].endswith('.') else '') + OBRAS[tid]
    a = AUTORES.get(autor, autor)
    return a if titulo == a or autor == 'Oracula Chaldaica' else f'{a}, {titulo}'

def referencia(at, tid):
    """La cita más precisa que dan los atributos de la palabra."""
    for k in ('div_stephanus_section', 'div_stephpage', 'div_bekker_page'):
        if at.get(k): return at[k]
    partes = [at.get(k) for k in ('div_book', 'div_chapter', 'div_section', 'div_page', 'div_poem', 'div_fragment', 'div_letter', 'div_epistle') if at.get(k)]
    if tid.startswith('0018-'): partes = [at['div_section']] if at.get('div_section') else partes   # Filón: por §
    if at.get('line'):
        l = at['line']; partes = [p for p in partes if '.' not in l or not l.startswith(p + '.')] + [l]
    out = []
    for p in partes:                      # «1», «1.1», «1.1.1» → «1.1.1»
        if out and p.startswith(out[-1] + '.'): out[-1] = p
        elif p not in out: out.append(p)
    r = '.'.join(out)
    if tid.startswith(('0031-', '0527-')) and r.count('.') == 1: r = r.replace('.', ':')
    return r

# ------------------------------------------------------------------ lemas del léxico
def nfc(s): return unicodedata.normalize('NFC', s)
def llano(s): return ''.join(c for c in unicodedata.normalize('NFD', s.lower()) if not unicodedata.combining(c)).replace('ς', 'σ')
ARTICULOS = {'ὁ', 'ἡ', 'τό', 'οἱ', 'αἱ', 'τά'}
GRIEGO = re.compile(r'[Ͱ-Ͽἀ-῿]+')

def lemas_lexico():
    out = collections.OrderedDict()
    for linea in (RAIZ / 'lexico.md').read_text(encoding='utf-8').splitlines():
        if not linea.startswith('## '): continue
        head = linea[3:].split(' — ')[0].strip()
        clave = head.split(',')[0].split('(')[0].split()[0]
        cand = [w for w in GRIEGO.findall(head) if w not in ARTICULOS and not re.search(r'-\s*' + re.escape(w), head)]
        cand += ALIAS.get(clave, [])
        out[clave] = {'head': head, 'cand': [nfc(w).lower() for w in dict.fromkeys(cand)]}
    return out

# GLAUx lematiza algunas palabras con otra forma (la no contracta, la ática…): se suman.
ALIAS = {'νοῦς': ['νόος'], 'φῶς': ['φάος', 'φόως'], 'χράομαι': ['χράω'], 'ζωογόνος': ['ζῳογόνος'],
         'ὡρονόμος': ['ὡρόνομος'], 'αἰετός': ['ἀετός'], 'κορκόδειλος': ['κροκόδειλος'], 'πνοή': ['πνόη']}

# ------------------------------------------------------------------ recorrido del corpus
def main():
    meta = {}
    filas = (GLAUX / 'metadata.txt').read_text(encoding='utf-8').splitlines()
    cab = filas[0].split('\t')
    for f in filas[1:]:
        d = dict(zip(cab, f.split('\t')))
        try: fecha = FECHA.get(d['AUTHOR_STANDARD'], int(d['STARTDATE']))
        except ValueError: continue
        meta[d['TLG']] = {'tlg': d['TLG'], 'autor': d['AUTHOR_STANDARD'], 'titulo': d['TITLE_STANDARD'], 'fecha': fecha,
                          'etapa': etapa(d['AUTHOR_STANDARD'], fecha, d['GENRE_STANDARD'])}
    lex = lemas_lexico()
    exactos, llanos = {}, {}
    for k, v in lex.items():
        for c in v['cand']:
            exactos.setdefault(c, set()).add(k); llanos.setdefault(llano(c), set()).add(k)

    tokens = collections.Counter()                # palabras por etapa
    hall = collections.defaultdict(list)          # (clave, exacto?) → ocurrencias
    archivos = sorted((GLAUX / 'xml').glob('*.xml'))
    for n, ruta in enumerate(archivos):
        tid = ruta.stem
        m = meta.get(tid)
        if not m: continue
        if n % 100 == 0: print(f'  {n}/{len(archivos)} {m["autor"]}', file=sys.stderr)
        frase = []
        with open(ruta, encoding='utf-8') as fh:
            for linea in fh:
                if '<word ' in linea and 'artificial=' not in linea:
                    at = dict(ATRIBS.findall(linea))
                    frase.append(at)
                elif '</sentence>' in linea:
                    procesar(frase, m, tokens, hall, exactos, llanos)
                    frase = []
        procesar(frase, m, tokens, hall, exactos, llanos)

    total_et = {e: tokens[e] for e, _, _ in ETAPAS}
    datos = {'fuente': 'GLAUx (Keersmaekers, KU Leuven), https://glaux.be — lematización automática; CC BY-SA (algunos textos CC BY-NC)',
             'etapas': [{'k': e, 'n': nom, 'd': des, 'palabras': total_et[e]} for e, nom, des in ETAPAS], 'lemas': {}}
    for clave, v in lex.items():
        oc = hall.get((clave, True)) or hall.get((clave, False)) or []
        aprox = not hall.get((clave, True)) and bool(oc)
        if not oc: datos['lemas'][clave] = {'total': 0}; continue
        porEt = collections.defaultdict(list)
        for o in oc: porEt[o['etapa']].append(o)
        primera = min(oc, key=lambda o: (o['fecha'], PRIORIDAD.get(o['autor'], 9), o['tlg']))
        ent = {'total': len(oc), 'lemaGlaux': sorted({o['lema'] for o in oc}), 'primera': f"{primera['obra']} {primera['ref']}".strip(),
               'aprox': aprox, 'et': {}}
        for e, _, _ in ETAPAS:
            lst = porEt.get(e)
            if not lst: continue
            autores = collections.Counter(o['autor'] for o in lst)
            ent['et'][e] = {'c': len(lst), 'por10k': round(10000 * len(lst) / max(1, total_et[e]), 2),
                            'autores': [[AUTORES.get(a, a), c] for a, c in autores.most_common(6)],
                            'ej': ejemplos(lst, autores, 6 if e in ('lxx', 'nt', 'filosofia') else 4)}
            if e in ('lxx', 'nt'):
                refs = list(dict.fromkeys(f"{o['obra']} {o['ref']}" for o in lst))
                ent['et'][e]['refs'] = refs[:80]; ent['et'][e]['masRefs'] = max(0, len(refs) - 80)
        datos['lemas'][clave] = ent
    SALIDA.write_text(json.dumps(datos, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'→ {SALIDA} ({SALIDA.stat().st_size // 1024} KB); palabras por etapa: {total_et}', file=sys.stderr)
    sin = [k for k, v in datos['lemas'].items() if not v['total']]
    print(f'   sin ninguna aparición en GLAUx ({len(sin)}): {" ".join(sin)}', file=sys.stderr)

def procesar(frase, m, tokens, hall, exactos, llanos):
    if not frase: return
    tokens[m['etapa']] += sum(1 for a in frase if not a.get('postag', '').startswith('u'))
    for i, at in enumerate(frase):
        lema = nfc(at.get('lemma', '')).lower()
        if not lema: continue
        ks = [(k, True) for k in exactos.get(lema, ())] or [(k, False) for k in llanos.get(llano(lema), ())]
        if not ks: continue
        ini, fin = max(0, i - 8), min(len(frase), i + 9)
        ctx = contexto(frase, ini, fin, i)
        o = {'etapa': m['etapa'], 'autor': m['autor'], 'tlg': m['tlg'], 'fecha': m['fecha'], 'obra': nombre_obra(m), 'ref': referencia(at, m['tlg']),
             'lema': nfc(at.get('lemma', '')), 'ctx': ('… ' if ini else '') + ctx + (' …' if fin < len(frase) else '')}
        for k in ks: hall[k].append(o)

def contexto(frase, ini, fin, i):
    """El texto alrededor de la palabra, con la puntuación pegada y las partículas que GLAUx separa
    («οὔ -τε», «κα- κἂν») vueltas a unir."""
    out = ''
    for j in range(ini, fin):
        a = frase[j]; f = html.unescape(nfc(a.get('form', '')))
        if j == i: f = f'⟦{f}⟧'
        if f.startswith('-'):
            out += f[1:]; continue
        if f.endswith('-') and j + 1 < fin: continue                    # «κα-» antes de «κἂν»: se omite
        pegado = a.get('postag', '').startswith('u') and f not in ('«', '(', '[', '‘', '“')
        out += ('' if pegado or not out or out.endswith(('«', '(', '[', '‘', '“')) else ' ') + f
    return out.replace('"', '')

def ejemplos(lst, autores, n):
    """Un pasaje por autor, empezando por los que más la usan; si sobran huecos, más del mismo."""
    elegidos, usados = [], set()
    for a, _ in autores.most_common():
        cand = [o for o in lst if o['autor'] == a]
        o = cand[len(cand) // 3] if len(cand) > 2 else cand[0]          # no siempre el primero del libro
        elegidos.append(o); usados.add(id(o))
        if len(elegidos) >= n: break
    for o in lst[::max(1, len(lst) // n)]:
        if len(elegidos) >= n: break
        if id(o) not in usados: elegidos.append(o); usados.add(id(o))
    return [[f"{o['obra']} {o['ref']}".strip(), o['ctx']] for o in elegidos]

if __name__ == '__main__':
    main()
