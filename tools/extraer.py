#!/usr/bin/env python3
"""Extrae del .docx de la edición de trabajo los datos del sitio.

Uso (sólo hace falta para regenerar los datos desde cero):
    pip install python-docx
    python3 tools/extraer.py tools/Liturgia-de-Mithra-traduccion.docx tools/sonido_kosmopoiia.txt .

    Si existe tools/analisis_kosmopoiia_B.txt (análisis de la versión B, XIII.472–566, que el
    documento no trae), se añade al análisis de la Kosmopoiia.

Genera:
    datos/textos.json        griego por bloques, tokens enlazados al análisis, notas
    datos/analisis.json      análisis palabra por palabra (forma, lema, análisis, glosa)
    lexico.md                léxico comentado (editable)
    traduccion/*.md          traducción por bloques (editable; NO se sobrescribe si existe)
    capa-sonora/*.md         acontecimientos sonoros por bloque (editable; ídem)
    original/*.md            copia de la traducción tal como salió del documento
"""
import json, os, re, sys, unicodedata
import docx
from docx.oxml.ns import qn

DOCX, SONK, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
D = docx.Document(DOCX)
B = list(D.element.body.iterchildren())


def txt(e):
    return ''.join(x.text or '' for x in e.iter(qn('w:t')))


def style(p):
    s = p.find('.//' + qn('w:pStyle'))
    return s.get(qn('w:val')) if s is not None else ''


def idx(label, start=0):
    for i in range(start, len(B)):
        if B[i].tag.endswith('}p') and txt(B[i]).strip() == label:
            return i
    raise SystemExit('no encuentro: ' + label)


# ---------------------------------------------------------------- notas al pie
fnx = D.part.package.part_related_by  # noqa (sólo para documentar)
foot = {}
for rel in D.part.rels.values():
    if rel.reltype.endswith('/footnotes'):
        from lxml import etree
        root = etree.fromstring(rel.target_part.blob)
        for fn in root.findall(qn('w:footnote')):
            fid = fn.get(qn('w:id'))
            paras = []
            for p in fn.findall('.//' + qn('w:p')):
                t = ''
                for r in p.iter(qn('w:r')):
                    if r.find(qn('w:footnoteRef')) is not None:
                        continue
                    rt = ''.join(x.text or '' for x in r.findall(qn('w:t')))
                    rp = r.find(qn('w:rPr'))
                    if rt and rp is not None and rp.find(qn('w:i')) is not None and rt.strip():
                        rt = '*' + rt + '*' if not rt.startswith(' ') else ' *' + rt.lstrip() + '*'
                    t += rt
                t = re.sub(r'\*\s*\*', '', t).strip()
                if t:
                    paras.append(t)
            if paras:
                foot[fid] = '\n\n'.join(paras)


def runs(p):
    """(texto, gris, nota) de cada run de un párrafo."""
    out = []
    for r in p.iter(qn('w:r')):
        fr = r.find(qn('w:footnoteReference'))
        if fr is not None:
            out.append(('', False, fr.get(qn('w:id'))))
            continue
        t = ''.join((x.text or '') for x in r.findall(qn('w:t')))
        if r.find(qn('w:tab')) is not None:
            t = '\t' + t
        if not t:
            continue
        col = r.find('.//' + qn('w:color'))
        gray = col is not None and col.get(qn('w:val')) == '8A8A8A'
        out.append((t, gray, None))
    return out


# ---------------------------------------------------------------- griego
def greek(a, b, subhead=None):
    blocks, cur, sec = [], None, None
    for p in B[a:b]:
        if not p.tag.endswith('}p'):
            continue
        t = txt(p)
        if not t.strip():
            continue
        if subhead and re.match(subhead, t):
            sec = t.strip()
            continue
        joined = ''.join(x for x, _, _ in runs(p))
        m = re.match(r'^(\d+)?\t(.*)$', joined, re.S)
        num, body = (m.group(1) or '', m.group(2)) if m else ('', joined)
        if num:
            cur = {'n': int(num), 'lines': [], 'sec': sec}
            blocks.append(cur)
            sec = None
        if cur is None:
            cur = {'n': 0, 'lines': [], 'sec': sec}
            blocks.append(cur)
        cur['lines'].append(body.strip())
    return blocks


# ---------------------------------------------------------------- español
def spanish(a, b, subhead=None):
    toks = []
    for p in B[a:b]:
        if not p.tag.endswith('}p'):
            continue
        t = txt(p)
        if not t.strip():
            continue
        if style(p) == 'Heading2' or (subhead and re.match(subhead, t)):
            toks.append({'h': t.strip()})
            continue
        seg = []
        for x, g, note in runs(p):
            if note:
                seg.append({'f': note})
            elif g and re.fullmatch(r'\s*\d{2,3}\s*', x):
                seg.append({'m': int(x)})
            else:
                parts = re.split(r'\{(\d{2,3})\}', x)
                for k, pp in enumerate(parts):
                    if k % 2:
                        seg.append({'m': int(pp)})
                    elif pp:
                        seg.append({'t': pp})
        toks.append({'p': seg})
    return toks


def assign_spanish(G, S):
    nums = [b['n'] for b in G]
    Gset = set(nums)
    byn = {b['n']: b for b in G}
    for b in G:
        b['es'] = []   # párrafos (str) y encabezados ('### ...')
        b['notes'] = []
    cur = None
    pend = None
    for tk in S:
        if 'h' in tk:
            pend = tk['h']
            continue
        para = None
        first = True
        for sg in tk['p']:
            if 'm' in sg and sg['m'] in Gset:
                cur = byn[sg['m']]
                if pend:
                    cur['es'].append('### ' + pend)
                    pend = None
                para = []
                cur['es'].append(para)
                first = False
                continue
            if cur is None:
                cur = byn[nums[0]]
            if pend:
                cur['es'].append('### ' + pend)
                pend = None
            if para is None:
                para = []
                cur['es'].append(para)
            if 'f' in sg:
                if sg['f'] in foot:
                    cur['notes'].append(foot[sg['f']])
                continue
            if 'm' in sg:          # marca que no corresponde a un bloque (502, 208)
                para.append(' ')
                continue
            para.append(sg['t'])
            first = False
    for b in G:
        out = []
        for p in b['es']:
            if isinstance(p, str):
                out.append(p)
            else:
                s = re.sub(r'[ \t]+', ' ', ''.join(p)).strip()
                if s:
                    out.append(s)
        b['es'] = out
    return G


# ---------------------------------------------------------------- análisis palabra por palabra
def wbw(a, b):
    rows, line = [], None
    for tb in B[a:b]:
        if not tb.tag.endswith('tbl'):
            continue
        for r in tb.findall(qn('w:tr')):
            c = [txt(x) for x in r.findall(qn('w:tc'))]
            if len(c) == 1:
                m = re.search(r'(\d+)', c[0])
                line = int(m.group(1)) if m else line
            elif len(c) == 3 and c[0] != 'FORMA':
                lem = c[1].split(';')[0].strip()
                star = lem.endswith('*')
                lem = lem.rstrip('*').strip()
                rows.append({'line': line, 'form': c[0], 'an': c[1].replace('*', ''), 'gl': c[2],
                             'lemma': lem, 'lex': star})
    return rows


def norm(s):
    s = unicodedata.normalize('NFD', s)
    s = ''.join(c for c in s if not unicodedata.combining(c))
    s = s.lower().replace('ς', 'σ').replace('ϲ', 'σ')
    return ''.join(c for c in s if 'α' <= c <= 'ω' or c == 'ϛ')


def tokenize(line):
    """Separa una línea en palabras y signos, conservando el texto exacto."""
    return re.findall(r'\S+|\s+', line)


def close(a, b):
    """Iguales, o con una sola letra distinta en palabras largas (p. ej. τετραλιζ-/τετραριζ-)."""
    if a == b:
        return True
    if len(a) != len(b) or len(a) < 7:
        return False
    return sum(x != y for x, y in zip(a, b)) == 1


def link_tokens(G, rows, j0=0):
    """Enlaza cada palabra griega con su fila del análisis (en orden), desde la fila j0."""
    j, part = j0, 0
    total = hit = 0
    for b in G:
        b['tok'] = []
        for line in b['lines']:
            tl = []
            for tok in tokenize(line):
                if tok.isspace():
                    tl.append([tok, None])
                    continue
                k = norm(tok)
                if not k:
                    tl.append([tok, None])
                    continue
                total += 1
                got = None
                # 1) continuación de una fila de varias palabras
                if j < len(rows):
                    parts = [norm(w) for w in rows[j]['form'].split() if norm(w)]
                    if part < len(parts) and (parts[part] == k or (len(k) > 1 and parts[part].startswith(k)) or (len(parts[part]) > 1 and k.startswith(parts[part]))):
                        got = j
                        part += 1
                        if part >= len(parts):
                            j, part = j + 1, 0
                # 2) buscar adelante
                if got is None:
                    for d in range(0, 14):
                        jj = j + d
                        if jj >= len(rows):
                            break
                        parts = [norm(w) for w in rows[jj]['form'].split() if norm(w)]
                        if parts and (close(parts[0], k) or (len(k) > 2 and parts[0].startswith(k)) or (len(parts[0]) > 2 and k.startswith(parts[0]))):
                            got = jj
                            if len(parts) > 1:
                                j, part = jj, 1
                            else:
                                j, part = jj + 1, 0
                            break
                if got is not None:
                    hit += 1
                tl.append([tok, got])
            b['tok'].append(tl)
    return hit, total


# ---------------------------------------------------------------- léxico
def lexicon(a, b):
    entries = []
    cur = None
    for p in B[a:b]:
        if not p.tag.endswith('}p'):
            continue
        t = txt(p).strip()
        if not t or len(t) == 1:
            continue
        rs = list(p.iter(qn('w:r')))
        first = rs[0] if rs else None
        bold = first is not None and first.find(qn('w:rPr')) is not None and first.find(qn('w:rPr')).find(qn('w:b')) is not None
        if bold:
            head = ''.join(x.text or '' for x in first.findall(qn('w:t'))).strip()
            gl = t[len(head):].strip()
            cur = {'head': head, 'gloss': gl, 'body': []}
            entries.append(cur)
        elif cur:
            cur['body'].append(t)
    return entries


def lemma_key(head):
    return re.split(r'[,(\s]', head.strip())[0]


# ---------------------------------------------------------------- sonido
VOW = set('αεηιουω')
DIPH = {'αι', 'ει', 'οι', 'υι', 'αυ', 'ευ', 'ου'}


def letters(s):
    return len(norm(s))


def syl(s):
    n = 0
    for w in re.split(r'\s+', s):
        w = unicodedata.normalize('NFD', w)
        seq = []
        for c in w:
            if c == '̈' and seq:
                seq[-1] = (seq[-1][0], True)
            elif unicodedata.combining(c):
                continue
            else:
                c = c.lower()
                if 'α' <= c <= 'ω' or c == 'ς':
                    seq.append((c, False))
        if not seq:
            continue
        if all(c in VOW for c, _ in seq):
            n += len(seq)
            continue
        i = 0
        while i < len(seq):
            c = seq[i][0]
            if c in VOW:
                n += 1
                if i + 1 < len(seq) and c + seq[i + 1][0] in DIPH and not seq[i + 1][1]:
                    i += 2
                    continue
            i += 1
    return n


MAC = {'α': 'A', 'β': 'B', 'γ': 'G', 'δ': 'D', 'ε': 'E', 'ζ': 'Z', 'η': 'Ē', 'θ': 'TH', 'ι': 'I', 'κ': 'K', 'λ': 'L', 'μ': 'M',
       'ν': 'N', 'ξ': 'X', 'ο': 'O', 'π': 'P', 'ρ': 'R', 'σ': 'S', 'ς': 'S', 'τ': 'T', 'υ': 'Y', 'φ': 'PH', 'χ': 'CH', 'ψ': 'PS', 'ω': 'Ō'}


def translit(s):
    t = unicodedata.normalize('NFD', s)
    t = ''.join(c for c in t if c == '̈' or not unicodedata.combining(c)).lower()
    out = ''
    for i, c in enumerate(t):
        if c == '̈':
            continue
        if c == 'γ' and i + 1 < len(t) and t[i + 1] in 'γκξχ':
            out += 'N'
            continue
        if c == 'υ' and i > 0 and t[i - 1] in 'αεο' and not (i + 1 < len(t) and t[i + 1] == '̈'):
            out += 'U'
            continue
        out += MAC.get(c, c.upper() if c.isalpha() else c)
    return re.sub(r'\s+', ' ', out).strip()


def tagA1(t):
    t = t.lower()
    for k, v in (('abrev', 'SON'), ('sonido', 'SON'), ('respir', 'RESP'), ('escucha', 'ESCUCHA'), ('gesto', 'GESTO'),
                 ('canto', 'VOC'), ('silencio', 'SIL'), ('escritura', 'ESCR')):
        if t.startswith(k):
            return v
    return 'VOZ'


def ev_line(e):
    if e.get('tr'):
        s = f"{e['tag']} {e['line']} · {e['tr']} ({e['l']} l., ≈ {e['s']} síl."
        if e.get('decl'):
            s += f"; el texto declara {e['decl']}"
        s += ')'
        if e.get('desc'):
            s += ' — ' + e['desc']
        return s
    return f"{e['tag']} {e['line']} · {e['desc']}"


def blk_of(G, line):
    nums = [b['n'] for b in G]
    c = [x for x in nums if x <= line]
    return c[-1] if c else nums[0]


# ---------------------------------------------------------------- main
gI = idx('Texto griego'); gE = idx('Análisis palabra por palabra'); lI = idx('Léxico comentado')
tI = idx('Traducción anotada'); kV = idx('La Kosmopoiia de Leiden')
k6 = idx('6. Texto griego'); k7 = idx('7. Análisis palabra por palabra'); k8 = idx('8. Traducción anotada')
k9 = idx('9. Sinopsis de las dos versiones')
aI = idx('Inventario sonoro')

texts = {}
lit = greek(gI + 2, gE - 1)
assign_spanish(lit, spanish(tI + 2, kV - 1))
kos = greek(k6 + 2, k7, r'^[A-D]\. XIII\.')
assign_spanish(kos, spanish(k8 + 1, k9, r'^[A-D]\. '))
rows_l = wbw(gE, lI)
rows_k = wbw(k7, k8)
print('enlace griego-análisis liturgia: %d/%d' % link_tokens(lit, rows_l))


def wbw_txt(path):
    """Análisis suplementario en texto: «## n» y «forma | lema; análisis | glosa»."""
    rows, line = [], None
    for l in open(path, encoding='utf8'):
        l = l.strip()
        if not l or l.startswith('# '):
            continue
        m = re.match(r'^##\s*(\d+)', l)
        if m:
            line = int(m.group(1))
            continue
        p = [x.strip() for x in l.split('|')]
        if len(p) != 3:
            raise SystemExit('fila mal formada en %s: %s' % (path, l))
        rows.append({'line': line, 'form': p[0], 'an': p[1], 'gl': p[2],
                     'lemma': p[1].split(';')[0].strip(), 'lex': False})
    return rows


KB = os.path.join(os.path.dirname(SONK), 'analisis_kosmopoiia_B.txt')
kosA = [b for b in kos if b['n'] < 472]
kosB = [b for b in kos if b['n'] >= 472]
print('enlace griego-análisis kosmopoiia A/C: %d/%d' % link_tokens(kosA, rows_k))
if os.path.exists(KB):
    nA = len(rows_k)
    rows_k += wbw_txt(KB)
    print('enlace griego-análisis kosmopoiia B: %d/%d' % link_tokens(kosB, rows_k, nA))
else:
    link_tokens(kosB, [])

# sonidos de la Liturgia: A.1 + voces del análisis
ev_l = []
for tb in B[aI:]:
    if tb.tag.endswith('tbl'):
        rows = tb.findall(qn('w:tr'))
        h = [txt(c).upper() for c in rows[0].findall(qn('w:tc'))]
        if h == ['LÍNEA', 'GRIEGO', 'TRADUCCIÓN', 'TIPO']:
            for r in rows[1:]:
                c = [txt(x) for x in r.findall(qn('w:tc'))]
                ln = int(re.match(r'\d+', c[0]).group(0))
                det = c[3].split(':', 1)[1].strip() if ':' in c[3] else ''
                ev_l.append({'line': ln, 'tag': tagA1(c[3]), 'desc': c[2] + (' — ' + det if det else '')})
            break
for b in lit:
    for tl in b['tok']:
        for tok, w in tl:
            pass
seen = set()
for b in lit:
    for tl in b['tok']:
        for tok, w in tl:
            if w is None or w in seen:
                continue
            r = rows_l[w]
            if 'vox magica' in r['an']:
                seen.add(w)
                f = re.sub(r'[«»‘’\[\]<>.]', '', r['form'])
                allv = all(c in VOW for c in norm(f))
                ev_l.append({'line': max(r['line'] or b['n'], b['n']), 'tag': 'VOC' if allv else 'VM', 'tr': translit(f),
                             'l': letters(f), 's': syl(f), 'desc': ''})
ev_k = []
for l in open(SONK, encoding='utf8'):
    p = [x.strip() for x in l.split('|')]
    if len(p) < 3:
        continue
    e = {'line': int(p[0]), 'tag': p[1], 'desc': p[3] if len(p) > 3 else ''}
    if p[1] in ('VM', 'VOC'):
        e.update(tr=translit(p[2]), l=letters(p[2]), s=syl(p[2]))
        if len(p) > 4 and p[4]:
            e['decl'] = int(p[4])
    ev_k.append(e)

lex = lexicon(lI + 2, tI - 1)
# en el análisis suplementario, marcar los lemas que tienen entrada en el léxico comentado
LEXK = {lemma_key(e['head']) for e in lex} - {'ὁ'}
for r in rows_k[nA if os.path.exists(KB) else len(rows_k):]:
    if 'vox magica' not in r['an'] and lemma_key(r['lemma']) in LEXK:
        r['lex'] = True
os.makedirs(os.path.join(OUT, 'datos'), exist_ok=True)
for d in ('traduccion', 'capa-sonora', 'original'):
    os.makedirs(os.path.join(OUT, d), exist_ok=True)

meta = {
    'kosmopoiia': {'titulo': 'Kosmopoiia de Leiden', 'sub': 'PGM XIII', 'G': kos, 'rows': rows_k, 'ev': ev_k},
    'liturgia': {'titulo': 'Liturgia de Mithra', 'sub': 'PGM IV.475–834', 'G': lit, 'rows': rows_l, 'ev': ev_l},
}
out_texts = []
for tid, m in meta.items():
    G = m['G']
    blocks = []
    sec = None
    for b in G:
        if b.get('sec'):
            sec = b['sec']
        blocks.append({'n': b['n'], 'sec': b.get('sec'), 'griego': b['tok'], 'notas': b['notes']})
    out_texts.append({'id': tid, 'titulo': m['titulo'], 'sub': m['sub'], 'bloques': blocks})
    # traducción
    md = [f"# {m['titulo']} ({m['sub']}) — traducción\n",
          '<!-- Un bloque por cada «## número» (línea del papiro donde empieza). Edita libremente el texto.\n'
          '     «### título» = título de sección.  {♪ ...} = marca musical en el texto.\n'
          '     Estado opcional tras el número: «## 485 · revisado» (también: «en curso»). -->\n']
    for b in G:
        md.append(f"## {b['n']}\n")
        md.append('\n\n'.join(b['es']) + '\n')
    tr_md = '\n'.join(md)
    open(os.path.join(OUT, 'original', tid + '.md'), 'w').write(tr_md)
    p = os.path.join(OUT, 'traduccion', tid + '.md')
    if not os.path.exists(p):
        open(p, 'w').write(tr_md)
    # capa sonora
    evs = {}
    for e in m['ev']:
        evs.setdefault(blk_of(G, e['line']), []).append(e)
    md = [f"# {m['titulo']} — capa sonora\n",
          '<!-- Acontecimientos sonoros de cada bloque: «- TIPO línea · descripción».\n'
          '     Tipos: VM (voz mágica), VOC (serie vocálica), SON (sonido), RESP (respiración), GESTO,\n'
          '     ESCUCHA, VOZ (modo de decir), SIL (silencio), RISA, ESCR (escritura). Puedes añadir los tuyos. -->\n']
    for b in G:
        md.append(f"## {b['n']}\n")
        for e in sorted(evs.get(b['n'], []), key=lambda e: e['line']):
            md.append('- ' + ev_line(e))
        md.append('')
    p = os.path.join(OUT, 'capa-sonora', tid + '.md')
    if not os.path.exists(p):
        open(p, 'w').write('\n'.join(md))

json.dump({'textos': out_texts}, open(os.path.join(OUT, 'datos', 'textos.json'), 'w'), ensure_ascii=False)
json.dump({'liturgia': rows_l, 'kosmopoiia': rows_k}, open(os.path.join(OUT, 'datos', 'analisis.json'), 'w'), ensure_ascii=False)
lx = ['# Léxico comentado\n',
      '<!-- Una entrada por «## lema — glosa». El cuerpo es texto libre (admite *cursiva*). Editable. -->\n']
for e in lex:
    lx.append(f"## {e['head']} — {e['gloss']}\n")
    lx.append('\n\n'.join(e['body']) + '\n')
p = os.path.join(OUT, 'lexico.md')
if not os.path.exists(p):
    open(p, 'w').write('\n'.join(lx))
print('bloques:', len(lit), len(kos), '· análisis:', len(rows_l), len(rows_k), '· léxico:', len(lex),
      '· notas:', sum(len(b['notes']) for b in lit + kos), '· sonidos:', len(ev_l), len(ev_k))
