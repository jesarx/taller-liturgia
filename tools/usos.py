#!/usr/bin/env python3
"""Historia de cada palabra de los textos en el griego antiguo, a partir del corpus GLAUx.

GLAUx (Keersmaekers, KU Leuven) es un corpus lematizado automáticamente de unos 20 millones de
palabras, de Homero al siglo IV d. C., con la Septuaginta, el Nuevo Testamento, Filón, el Corpus
Hermeticum, los Oráculos caldeos, Plotino, Porfirio, Jámblico, Clemente y Orígenes, entre otros.
https://github.com/alekkeersmaekers/glaux · https://glaux.be

Para cada lema de lexico.md y cada lema del análisis de los dos textos (datos/analisis.json)
calcula cuántas veces aparece en cada etapa (y por cada 10 000 palabras), en qué autores, la primera
atestiguación del corpus, y elige pasajes con su referencia exacta (una muestra al azar, reproducible,
por autor). Escribe datos/usos.json.gz, que el servidor (main.go) sirve palabra por palabra en
/api/usos.

    git clone --depth 1 https://github.com/alekkeersmaekers/glaux ../glaux
    python3 tools/usos.py ../glaux                # → datos/usos.json.gz  (tarda unos minutos)
"""
import gzip, html, json, random, re, sys, unicodedata, collections, pathlib

RAIZ = pathlib.Path(__file__).resolve().parent.parent
GLAUX = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else RAIZ.parent / 'glaux')
SALIDA = RAIZ / 'datos' / 'usos.json.gz'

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

# ------------------------------------------------------------------ lemas del léxico y de los textos
def nfc(s): return unicodedata.normalize('NFC', s)
def llano(s): return ''.join(c for c in unicodedata.normalize('NFD', s.lower()) if not unicodedata.combining(c)).replace('ς', 'σ')
def normG(s): return re.sub('[^α-ω]', '', llano(s))          # igual que normG() de app.js
ARTICULOS = {'ὁ', 'ἡ', 'τό', 'οἱ', 'αἱ', 'τά'}
GRIEGO = re.compile(r'[Ͱ-Ͽἀ-῿]+')
SIN_LEMA = ('vox', 'voces', 'abreviatura', 'glosa', 'nombre divino')

# GLAUx lematiza algunas palabras con otra forma (la no contracta, la ática…): se suman.
ALIAS = {'νοῦς': ['νόος'], 'φῶς': ['φάος', 'φόως'], 'χράομαι': ['χράω'], 'ζωογόνος': ['ζῳογόνος'],
         'ὡρονόμος': ['ὡρόνομος'], 'αἰετός': ['ἀετός'], 'κορκόδειλος': ['κροκόδειλος'], 'πνοή': ['πνόη'],
         # GLAUx pone los adverbios en -ως bajo su adjetivo, y algunos verbos bajo la forma activa
         'αὐτομάτως': ['αὐτόματος'], 'εὐθέως': ['εὐθύς'], 'εὐμενῶς': ['εὐμενής'], 'πρώτως': ['πρῶτος'], 'τελείως': ['τέλειος'],
         'ἀκριβῶς': ['ἀκριβής'], 'ἀσφαλῶς': ['ἀσφαλής'], 'ἀπαραβάτως': ['ἀπαράβατος'], 'ἀκατασχέτως': ['ἀκατάσχετος'],
         'κερατοειδῶς': ['κερατοειδής'], 'δεύτερον': ['δεύτερος'], 'δεῖ': ['δέω'], 'πορεύομαι': ['πορεύω'],
         'κρέμαμαι': ['κρεμάννυμι'], 'χρυσοῦς': ['χρύσεος'], 'ἀμφότεροι': ['ἀμφότερος'], 'ἀσπάραγος': ['ἀσφάραγος'],
         'ἐνδοξάζω': ['ἐνδοξάζομαι']}

def lemas_lexico():
    out = collections.OrderedDict()
    for linea in (RAIZ / 'lexico.md').read_text(encoding='utf-8').splitlines():
        if not linea.startswith('## '): continue
        head = linea[3:].split(' — ')[0].strip()
        clave = head.split(',')[0].split('(')[0].split()[0]
        cand = [w for w in GRIEGO.findall(head) if w not in ARTICULOS and not re.search(r'-\s*' + re.escape(w), head)]
        cand += ALIAS.get(clave, [])
        out[clave] = [nfc(w).lower() for w in dict.fromkeys(cand)]
    return out

def palabras_de_lema(l):
    """Las palabras griegas que nombra un lema del análisis: «ὁράω (εἶδον)» → ὁράω; «ψυχόω / ἐμψυχόω» → las dos;
    «ὁ, ἡ, τό» → ὁ; «ὁ δεῖνα» → δεῖνα; «numeral (τρίς)» → τρίς; las voces mágicas, nada."""
    if l.lower().startswith(SIN_LEMA): return []
    if l.startswith('numeral'): return GRIEGO.findall(l)[:1]
    base = l.split('(')[0]
    ws = GRIEGO.findall(base)
    if not ws: return []
    if ' / ' in base: return ws
    if ',' in base: return ws[:1]
    if len(ws) > 1 and ws[0] in ARTICULOS: return ws[1:2]
    return ws[:1]

def lemas():
    """clave → candidatos (formas de lema de GLAUx) y alias (cualquier forma que el sitio pueda preguntar → clave)."""
    grupos = lemas_lexico()
    alias = {}
    for k, cand in grupos.items():
        alias[k] = k
        for c in cand: alias.setdefault(c, k)
    a = json.loads((RAIZ / 'datos' / 'analisis.json').read_text(encoding='utf-8'))
    for l in sorted({f['lemma'] for filas in a.values() for f in filas if f.get('lemma')}):
        ws = [nfc(w).lower() for w in palabras_de_lema(l)]
        if not ws: continue
        ws += [nfc(w) for w in ALIAS.get(ws[0], []) if nfc(w) not in ws]
        k = next((alias[w] for w in ws if w in alias), None)
        if k is None:
            k = ws[0]; grupos[k] = ws
            for w in ws: alias.setdefault(w, k)
        alias[l] = k
    return grupos, alias

# ------------------------------------------------------------------ recorrido del corpus
MUESTRA = 3            # pasajes guardados por autor y etapa (muestreo de reservorio)
MAX_REFS = 400         # citas guardadas por etapa (LXX y NT)

class Acumulado:
    __slots__ = ('total', 'et', 'aut', 'uni', 'lemas', 'primera', 'res', 'refs', 'nrefs')
    def __init__(self):
        self.total = 0; self.et = collections.Counter(); self.aut = collections.defaultdict(collections.Counter)
        self.uni = collections.defaultdict(collections.Counter)   # unidad de muestreo: el autor, o el libro en la LXX y el NT
        self.lemas = set(); self.primera = None; self.res = {}; self.refs = collections.defaultdict(list); self.nrefs = collections.defaultdict(set)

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
    grupos, alias = lemas()
    exactos, llanos = {}, {}
    for k, cand in grupos.items():
        for c in cand:
            exactos.setdefault(c, set()).add(k); llanos.setdefault(llano(c), set()).add(k)
    print(f'{len(grupos)} lemas ({len(alias)} formas de consulta)', file=sys.stderr)

    tokens = collections.Counter()                # palabras por etapa
    acu = collections.defaultdict(Acumulado)      # (clave, exacto?) → Acumulado
    rnd = random.Random(20261209)
    cache = {}                                    # lema de GLAUx → [(clave, exacto?)]
    archivos = sorted((GLAUX / 'xml').glob('*.xml'))
    for n, ruta in enumerate(archivos):
        tid = ruta.stem
        m = meta.get(tid)
        if not m: continue
        m['obra'] = nombre_obra(m)
        if n % 100 == 0: print(f'  {n}/{len(archivos)} {m["autor"]}', file=sys.stderr)
        frase = []
        with open(ruta, encoding='utf-8') as fh:
            for linea in fh:
                if '<word ' in linea and 'artificial=' not in linea:
                    frase.append(dict(ATRIBS.findall(linea)))
                elif '</sentence>' in linea:
                    procesar(frase, m, tokens, acu, exactos, llanos, cache, rnd)
                    frase = []
        procesar(frase, m, tokens, acu, exactos, llanos, cache, rnd)

    total_et = {e: tokens[e] for e, _, _ in ETAPAS}
    datos = {'fuente': 'GLAUx (Keersmaekers, KU Leuven), https://glaux.be — lematización automática; CC BY-SA (algunos textos CC BY-NC)',
             'etapas': [{'k': e, 'n': nom, 'd': des, 'palabras': total_et[e]} for e, nom, des in ETAPAS],
             'lemas': {}, 'alias': alias, 'norm': {}}
    for k in grupos:
        a = acu.get((k, True)) or acu.get((k, False))
        if not a: datos['lemas'][k] = {'total': 0}; continue
        ent = {'total': a.total, 'lemaGlaux': sorted(a.lemas), 'primera': a.primera[-1], 'aprox': (k, True) not in acu, 'et': {}}
        for e, _, _ in ETAPAS:
            c = a.et.get(e)
            if not c: continue
            autores = a.aut[e]
            ent['et'][e] = {'c': c, 'por10k': round(10000 * c / max(1, total_et[e]), 2),
                            'autores': [[AUTORES.get(x, x), y] for x, y in autores.most_common(12)],
                            'ej': ejemplos(a.res, e, a.uni[e], 14 if e in ('lxx', 'nt', 'filosofia', 'cristianos') else 10)}
            if e in ('lxx', 'nt'):
                ent['et'][e]['refs'] = a.refs[e]; ent['et'][e]['masRefs'] = max(0, len(a.nrefs[e]) - len(a.refs[e]))
        datos['lemas'][k] = ent
    for f, k in alias.items():
        datos['norm'].setdefault(normG(f), k)
    with gzip.open(SALIDA, 'wt', encoding='utf-8', compresslevel=9) as fh:
        json.dump(datos, fh, ensure_ascii=False, separators=(',', ':'))
    print(f'→ {SALIDA} ({SALIDA.stat().st_size // 1024} KB comprimido); palabras por etapa: {total_et}', file=sys.stderr)
    sin = [k for k, v in datos['lemas'].items() if not v['total']]
    print(f'   sin ninguna aparición en GLAUx ({len(sin)}): {" ".join(sin)}', file=sys.stderr)

def procesar(frase, m, tokens, acu, exactos, llanos, cache, rnd):
    if not frase: return
    e = m['etapa']
    tokens[e] += sum(1 for a in frase if not a.get('postag', '').startswith('u'))
    for i, at in enumerate(frase):
        lema = at.get('lemma', '')
        if not lema: continue
        ks = cache.get(lema)
        if ks is None:
            l = nfc(lema).lower()
            ks = cache[lema] = [(k, True) for k in exactos.get(l, ())] or [(k, False) for k in llanos.get(llano(l), ())]
        if not ks: continue
        ref = None
        for k in ks:
            a = acu[k]
            if ref is None: ref = f"{m['obra']} {referencia(at, m['tlg'])}".strip()
            a.total += 1; a.et[e] += 1; a.aut[e][m['autor']] += 1; a.lemas.add(nfc(lema))
            orden = (m['fecha'], PRIORIDAD.get(m['autor'], 9), m['tlg'])
            if a.primera is None or orden < a.primera[:3]: a.primera = orden + (ref,)
            if e in ('lxx', 'nt'):
                if ref not in a.nrefs[e]:
                    a.nrefs[e].add(ref)
                    if len(a.refs[e]) < MAX_REFS: a.refs[e].append(ref)
            unidad = m['obra'] if e in ('lxx', 'nt') else m['autor']
            a.uni[e][unidad] += 1
            r = a.res.get((e, unidad))
            if r is None: r = a.res[(e, unidad)] = [0, []]
            r[0] += 1
            if len(r[1]) < MUESTRA: r[1].append([ref, pasaje(frase, i)])
            else:
                j = rnd.randrange(r[0])
                if j < MUESTRA: r[1][j] = [ref, pasaje(frase, i)]

def pasaje(frase, i):
    ini, fin = max(0, i - 8), min(len(frase), i + 9)
    return ('… ' if ini else '') + contexto(frase, ini, fin, i) + (' …' if fin < len(frase) else '')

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

def ejemplos(res, e, unidades, n):
    """Un pasaje por autor (o por libro bíblico), empezando por los que más la usan; si sobran huecos, otro de cada uno."""
    filas = [res[(e, a)][1] for a, _ in unidades.most_common()]
    out = []
    for vuelta in range(MUESTRA):
        for f in filas:
            if len(out) >= n: return out
            if vuelta < len(f): out.append(f[vuelta])
    return out

if __name__ == '__main__':
    main()
