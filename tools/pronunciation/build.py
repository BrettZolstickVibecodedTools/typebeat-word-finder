"""Build type!beat spellings and a per-word audit trail. See README.md for inputs."""
from collections import defaultdict, Counter
from functools import lru_cache
from pathlib import Path
from align import align, usable, cost
from flite import pronounce
from onsets import adjust
import csv
import json
import re
import sys

here = Path(__file__).resolve().parent
root = here.parents[1]
if len(sys.argv) != 3:
    raise SystemExit("Usage: python3 tools/pronunciation/build.py RAW_DIRECTORY OUTPUT_DIRECTORY")
raw = Path(sys.argv[1])
output = Path(sys.argv[2])
output.mkdir(exist_ok=True, parents=True)
words = [line.replace('|', '') for line in (root / 'data/words.txt').read_text().splitlines()]
assert len(set(words)) == len(words)
vocabulary = set(words)

# One symbol per sound, including diphthongs. Preserve syllabic consonants.
common = dict(zip('b d f g h j k l m n p s t v w z ɹ ŋ ʃ ʒ ð θ ɵ ɾ ɡ ʔ'.split(),
                  'B D F G HH Y K L M N P S T V W Z R NG SH ZH DH TH TH DX G T'.split()))
common.update(dict(zip('ɑ æ ɛ ə i ɪ u ʊ ɔ ʌ ɜ ɚ ɝ'.split(), 'AA AE EH AH IY IH UW UH AO AH ER ER ER'.split())))
isle_key = {**common, 'tʃ': 'CH', 'dʒ': 'JH', 'l̩': 'EL', 'n̩': 'EN',
            'ei': 'EY', 'oʊ': 'OW', 'ɑɪ': 'AY', 'aʊ': 'AW', 'ɔi': 'OY'}
mis_key = {**common, 'ʧ': 'CH', 'ʤ': 'JH', 'ᵊ': 'AH', 'ᵻ': 'IH',
           'A': 'EY', 'O': 'OW', 'I': 'AY', 'W': 'AW', 'Y': 'OY'}
vowels = set('AA AE AH AO AW AY EH ER EY IH IY OW OY UH UW EL EN'.split())
nuclei = {c + level for c in vowels for level in '012'}


def transcribe(seq, table):
    phones = []
    stress = '0'
    for item in seq:
        if 'ˈ' in item:
            stress = '1'
        if 'ˌ' in item:
            stress = '2'
        item = item.strip('ˈˌ')
        if not item:
            continue
        phone = table.get(item)
        if not phone:
            return ()
        if phone in vowels:
            phone += stress
            stress = '0'
        phones.append(phone)
    return tuple(phones)


def count(phones):
    return sum(p in nuclei for p in phones)


def sound(p):
    return p.rstrip('012')


def squash(phones):
    # Normalize flaps and syllabic consonants only when comparing transcriptions.
    merged = []
    for p in phones:
        p = sound(p)
        if p in ('EN', 'EL'):
            merged.extend(['AH', p[1]])
        elif p == 'DX':
            merged.append('T')
        elif p == 'ER':
            merged.extend(['AH', 'R'])
        else:
            merged.append(p)
    return tuple(merged)

cmu = defaultdict(list)
for line in (raw / 'cmudict.dict').read_text().splitlines():
    spelling, *pron = line.partition('#')[0].split()
    spelling = spelling.partition('(')[0]
    if spelling in vocabulary and count(pron):
        cmu[spelling].append(tuple(pron))

isle = defaultdict(list)
for line in (raw / 'ISLEdict.txt').read_text().splitlines():
    w = line.partition('(')[0]
    if w not in vocabulary or '#' not in line:
        continue
    parts = [transcribe(s.split(), isle_key) for s in re.split(r'[.#]', line.partition('#')[2].strip(' #'))]
    if not all(count(part) == 1 for part in parts):
        continue
    isle[w].append(tuple(parts))


def misaki(tier):
    lex = {}
    for key, val in json.loads((raw / ('us_' + tier + '.json')).read_text()).items():
        w = key.lower()
        if w not in vocabulary or (w in lex and key != w):
            continue
        if isinstance(val, dict):
            val = val.get('DEFAULT')
        if isinstance(val, str):
            pron = transcribe(val, mis_key)
            if count(pron):
                lex[w] = pron
    return lex

gold = misaki('gold')
silver = misaki('silver')
hyphens = defaultdict(list)
for line in (raw / 'mobyhyph').read_bytes().splitlines():
    # The original file uses byte A5 as its division mark.
    original = line.decode('latin1').replace('¥', '|')
    form = original.lower()
    w = form.replace('|', '')
    if w in vocabulary and re.fullmatch('[a-z]+(?:[|][a-z]+)*', form):
        # Prefer a common word over a surname with the same spelling (begin).
        hyphens[w].append((not original.islower(), form))

# All local exceptions are spelling decisions or pronunciations of mapping terms.
manual = {}
manual_phones = {}
for line in (here / 'reviewed.txt').read_text().splitlines():
    for form in line.partition('#')[0].split():
        w = form.replace('|', '')
        assert w not in manual, w
        if w in vocabulary:
            manual[w] = form
for line in (here / 'readings.txt').read_text().splitlines():
    if not line or line.startswith('#'):
        continue
    word, *phones = line.split()
    if word in vocabulary:
        assert word not in manual_phones and count(phones), word
        manual_phones[word] = tuple(phones)

# Pick one General American reading. Prefer an explicitly syllabified matching
# pronunciation. Matching the full sound sequence avoids selecting a namesake.


def lookup(w):
    expected = manual[w].count('|') + 1 if w in manual else None
    if w in manual_phones:
        return manual_phones[w], 'reviewed', ()
    cmus = cmu.get(w, ())
    options = isle.get(w, ())
    # A pronounced schwa can disappear in -ling and -ler. Use the recorded
    # short variant when available so that doubling has two playable syllables.
    if not expected and re.search(r'l(?:ing|ers?|ings|ists?)$', w):
        def reduced(pron):
            return 'AH0 L ' not in ' '.join(pron) and 'EL0' not in pron
        cmus = sorted(cmus, key=reduced, reverse=True)
        options = sorted(options, key=lambda parts: reduced(sum(parts, ())), reverse=True)
    for p in cmus:
        if expected and count(p) != expected:
            continue
        for parts in options:
            if len(parts) == count(p) and squash(sum(parts, ())) == squash(p):
                return p, 'CMUdict', parts
        return p, 'CMUdict', ()
    for parts in options:
        if not expected or len(parts) == expected:
            return sum(parts, ()), 'ISLE', parts
    for lex, source in ((gold, 'Misaki gold'), (silver, 'Misaki silver')):
        if w in lex and (not expected or count(lex[w]) == expected):
            return lex[w], source, ()
    if expected:
        # Detect an unsupported override rather than change a pronunciation silently.
        if cmus:
            return cmus[0], 'CMUdict', ()
        if options:
            return sum(options[0], ()), 'ISLE', options[0]
        if w in gold:
            return gold[w], 'Misaki gold', ()
        if w in silver:
            return silver[w], 'Misaki silver', ()
    return (), '', ()

readings = {w:lookup(w) for w in words}
est_source = {'Misaki silver', 'Flite', 'inflected', 'compound', 'unresolved'}
# Fallback uses the sound of the base word, including the syllabic allomorphs
# of plural -es and past -ed. A derived pronunciation is always marked.


def stems(w):
    for tail in ('ies', 'ied', 'es', 's', 'ed', 'ing', 'er', 'est', 'ly', 'ness', 'less', 'ful', 'ment', 'able'):
        if len(w) <= len(tail) + 1 or not w.endswith(tail):
            continue
        base = w[:-len(tail)]
        if tail in ('ies', 'ied'):
            yield base + 'y', tail
        else:
            if tail == 'es':
                yield w[:-1], 's'
            if tail in ('ed', 'ing', 'er', 'est', 'able'):
                yield base + 'e', tail
            if tail in ('ed', 'ing', 'er', 'est') and base[-1] == base[-2]:
                yield base[:-1], tail
            if tail in ('er', 'est', 'ly', 'ness') and base.endswith('i'):
                yield base[:-1] + 'y', tail
            yield base, tail


def ending(p, tail):
    last = sound(p[-1])
    if tail in ('es', 's', 'ies'):
        if last in ('CH', 'JH', 'SH', 'ZH', 'S', 'Z'):
            return ('IH0', 'Z')
        return ('S',) if last in ('P', 'K', 'T', 'F', 'TH') else ('Z',)
    if tail in ('ed', 'ied'):
        if last in ('T', 'D', 'DX'):
            return ('IH0', 'D')
        return ('T',) if last in ('P', 'K', 'F', 'S', 'CH', 'SH', 'TH') else ('D',)
    return tuple({'ing': 'IH0 NG', 'er': 'ER0', 'est': 'IH0 S T', 'ly': 'L IY0', 'ness': 'N AH0 S',
                  'less': 'L AH0 S', 'ful': 'F AH0 L', 'ment': 'M AH0 N T', 'able': 'AH0 B AH0 L'}[tail].split())


def listed(w):
    return w in readings and readings[w][1] and readings[w][1] not in est_source


def derive(w):
    for base, tail in stems(w):
        if listed(base):
            p = readings[base][0]
            return p + ending(p, tail), 'inflected', ()
    return (), '', ()

# Apply only defensible compound seams. Do not treat every pair of short
# substrings that happen to be words as a compound.
tails = set((here / 'compounds.txt').read_text().split())


def compounds(w):
    for i in range(3, len(w) - 2):
        a, b = w[:i], w[i:]
        if b in tails and listed(a) and listed(b):
            yield a, b

for w in words:
    if readings[w][0]:
        continue
    derived = derive(w)
    if derived[0]:
        readings[w] = derived
        continue
    pair = next(compounds(w), None)
    if pair:
        a, b = pair
        readings[w] = readings[a][0] + readings[b][0], 'compound', ()
        continue
    p = pronounce(w)
    readings[w] = (p, 'Flite', ()) if count(p) else ((), 'unresolved', ())

# For transcriptions without boundaries, use permissible English onsets,
# leaving a consonant after a stressed short vowel in a closed syllable.
onsets = set('''P B T D K G F V TH DH S Z SH ZH HH CH JH M N L R W Y DX
PR BR TR DR KR GR FR THR SHR PL BL KL GL FL SL SP ST SK SM SN SW TW DW KW GW SHW
PY BY TY DY KY GY FY VY THY SY ZY HY MY NY LY STR SPR SKR SKW SPL SKY SPY STY'''.split())


def syllabify(seq):
    pos = [i for i, p in enumerate(seq) if p in nuclei]
    cuts = [0]
    for left, right in zip(pos, pos[1:]):
        i = right
        for j in range(max(left + 1, right - 3), right):
            if ''.join(map(sound, seq[j:right])) in onsets:
                i = j
                break
        if i == left + 1 < right and seq[left] in ('AE1', 'EH1', 'IH1', 'UH1', 'AH1') and seq[right].endswith('0'):
            if seq[i] not in ('HH', 'Y', 'W', 'CH', 'SH', 'JH', 'TH', 'DH'):
                i += 1
        cuts.append(i)
    return tuple(seq[a:b] for a, b in zip(cuts, cuts[1:] + [len(seq)]))


# Spell out unknown initialisms as a visible estimate, keeping their individual keys.
letters = dict(zip('abcdefghijklmnopqrstuvwxyz',
    'EY1|B IY1|S IY1|D IY1|IY1|EH1 F|JH IY1|EY1 CH|AY1|JH EY1|K EY1|EH1 L|EH1 M|EH1 N|OW1|P IY1|K Y UW1|AA1 R|EH1 S|T IY1|Y UW1|V IY1|D AH1 B AH0 L Y UW0|EH1 K S|W AY1|Z IY1'.split('|')))
noises = {'hmm': 'M', 'shh': 'SH', 'ssh': 'SH', 'psst': 'P S T', 'brr': 'B R'}
for w, (p, src, parts) in readings.items():
    if not p and w in noises:
        readings[w] = tuple(noises[w].split()), 'interjection', ()
    elif not p:
        readings[w] = tuple(' '.join(letters[ch] for ch in w).split()), 'initials', ()
est_source.update(('initials', 'interjection'))


def best_hyphen(w, n):
    choices = [(proper, form) for proper, form in hyphens.get(w, ())
               if form.count('|') + 1 == n and usable(form)]
    if not choices:
        return None
    if len(choices) == 1:
        return choices[0][1]
    # Compare same-count alternatives against spoken sounds. This distinguishes
    # pairs like the noun min|ute and the adjective mi|nute.
    units = syllabify(readings[w][0])
    def penalty(choice):
        proper, form = choice
        return proper, sum(cost(group, unit) for group, unit in zip(form.split('|'), units))
    return min(choices, key=penalty)[1]


def inflection(w, n):
    for base, tail in stems(w):
        if base not in vocabulary or len(base) < 3:
            continue
        p, origin, _ = readings[base]
        if not p or origin in ('initials', 'interjection'):
            continue
        extra = count(ending(p, tail))
        base_n = count(p)
        if base_n + extra != n:
            continue
        marked, basis = segment(base)
        if basis in ('initials', 'uncertain', 'interjection', 'alignment'):
            continue
        if marked.count('|') + 1 != base_n:
            continue
        common = 0
        while common < len(base) and common < len(w) and base[common] == w[common]:
            common += 1
        # Retain root breaks through spelling changes such as city -> cities.
        cuts = []
        for part in marked.split('|')[:-1]:
            pos = (cuts[-1] if cuts else 0) + len(part)
            if pos < common or (pos == common and base.endswith('y')):
                cuts.append(pos)
        if extra == 2 and tail == 'able':
            cuts.extend([len(w) - 4, len(w) - 3])
        elif extra == 1:
            final = len(w) - len(tail)
            if w[final - 1] == w[final - 2] and base == w[:final - 1] and w[final - 1] not in 'aeiouy':
                final -= 1
            if tail == 's':
                final -= 1
            if final < 1 or (cuts and final <= cuts[-1]):
                continue
            cuts.append(final)
        if len(cuts) + 1 != n:
            continue
        form = '|'.join(w[l:r] for l, r in zip([0] + cuts, cuts + [len(w)]))
        if usable(form):
            return form
    return None


@lru_cache(maxsize=None)
def segment(w):
    p, src, parts = readings[w]
    n = count(p)
    if w in manual:
        assert n == manual[w].count('|') + 1, (w, n, manual[w], src)
        return manual[w], 'reviewed'
    if src == 'interjection':
        return w, 'interjection'
    if src == 'initials' or n > len(w):
        return '|'.join(w), 'initials'
    if n == 1:
        return w, 'one'
    if w.startswith('mc') and p[:3] in (('M', 'AH0', 'K'), ('M', 'AH1', 'K'), ('M', 'IH0', 'K')):
        # Mc carries a spoken vowel that is absent from the spelling.
        if w[2:] in vocabulary and count(readings[w[2:]][0]) == n - 1 and segment(w[2:])[0].count('|') == n - 2:
            return 'mc|' + segment(w[2:])[0], 'compound'
        if n == 2:
            return 'mc|' + w[2:], 'compound'
        if len(parts) == n and len(w) > n:
            rest, ok = align(w[2:], parts[1:])
            return 'mc|' + rest, 'ISLE alignment' if ok else 'uncertain'
    # A non-syllabic plural ending leaves the spoken root intact.
    if w.endswith('s') and w[:-1] in vocabulary and p[-1] in ('S', 'Z'):
        if p[:-1] == readings[w[:-1]][0]:
            root_form, method = segment(w[:-1])
            if method not in ('initials', 'uncertain', 'interjection', 'alignment'):
                return root_form + 's', 'stem'
    known = best_hyphen(w, n)
    if known:
        spoken = adjust(known, parts, vocabulary)
        if spoken != known:
            return spoken, 'ISLE onset'
        return known, 'Moby'
    # A syllabic m in -ism often has no printed vowel. Preserve the stem.
    if w.endswith(('ism', 'isms')) and n >= 3 and sound(p[-1]) in ('M', 'Z'):
        base, end = w.rsplit('ism', 1)
        if base in vocabulary and count(readings[base][0]) == n - 2 and segment(base)[0].count('|') == n - 3:
            return segment(base)[0] + '|i|sm' + end, 'stem'
    inherited = inflection(w, n)
    if inherited:
        spoken = adjust(inherited, parts, vocabulary)
        if spoken != inherited:
            return spoken, 'ISLE onset'
        return inherited, 'stem'
    for a, b in compounds(w):
        if count(readings[a][0]) + count(readings[b][0]) != n:
            continue
        joined = segment(a)[0] + '|' + segment(b)[0]
        if joined.count('|') + 1 == n:
            return joined, 'compound'
    marked, confident = align(w, parts or syllabify(p))
    return marked, ('ISLE alignment' if parts else 'alignment') if confident and usable(marked) else 'uncertain'


def generate():
    methods, sources = Counter(), Counter()
    estimated = []
    forms = []
    with (output / 'pronunciations.tsv').open('w', newline='') as stream:
        writer = csv.writer(stream, delimiter='\t', lineterminator='\n')
        writer.writerow(['word', 'marked', 'pronunciation', 'source', 'placement', 'estimate'])
        for w in words:
            form, method = segment(w)
            p, src, parts = readings[w]
            assert p and src != 'unresolved', w
            assert form.replace('|', '') == w and re.fullmatch('[a-z]+(?:[|][a-z]+)*', form), form
            assert method in ('initials', 'interjection') or form.count('|') + 1 == count(p), (w, form, p)
            estimate = src in est_source or method in ('initials', 'uncertain', 'interjection', 'alignment')
            if estimate:
                estimated.append(w)
            forms.append(form)
            sources[src] += 1
            methods[method] += 1
            writer.writerow([w, form, ' '.join(p), src, method, 'yes' if estimate else 'no'])
    (output / 'words.txt').write_text('\n'.join(forms) + '\n')
    (output / 'estimates.txt').write_text('\n'.join(estimated) + '\n')
    print(sources, methods, len(estimated), 'estimates')

if __name__ == '__main__':
    generate()
