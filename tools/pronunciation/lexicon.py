"""Load raw spellings and phonetic readings. This stage never reads the app dictionary."""
import json
import re
from collections import defaultdict
from pathlib import Path
from flite import pronounce

HERE = Path(__file__).resolve().parent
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


letters = dict(zip('abcdefghijklmnopqrstuvwxyz',
    'EY1|B IY1|S IY1|D IY1|IY1|EH1 F|JH IY1|EY1 CH|AY1|JH EY1|K EY1|EH1 L|EH1 M|EH1 N|OW1|P IY1|K Y UW1|AA1 R|EH1 S|T IY1|Y UW1|V IY1|D AH1 B AH0 L Y UW0|EH1 K S|W AY1|Z IY1'.split('|')))
noises = {'hmm': 'M', 'shh': 'SH', 'ssh': 'SH', 'psst': 'P S T', 'brr': 'B R'}

def valid(word):
    return word in ('i', 'a') or re.fullmatch('[a-z]{2,64}', word)


def scowl(raw):
    """Expand the simple prefix and suffix classes of the pinned US dictionary."""
    prefixes, suffixes = defaultdict(list), defaultdict(list)
    for rule in (raw / 'en_US.aff').read_text().splitlines():
        fields = rule.split()
        if len(fields) != 5:
            continue
        kind, flag, cut, add, pattern = fields
        if kind == 'PFX' and cut == '0' and pattern == '.':
            prefixes[flag].append(add)
        elif kind == 'SFX' and add.isalpha():
            suffixes[flag].append((0 if cut == '0' else len(cut), add, re.compile(pattern + '$')))
    for line in (raw / 'en_US.dic').read_text().splitlines()[1:]:
        stem, _, flags = line.partition('/')
        if '!' in flags or 'c' in flags or not valid(stem.lower()):
            continue
        yield stem.lower(), 3 if stem[0].isupper() else 0
        if not stem.islower():
            continue
        starts = [''] + [p for f in flags for p in prefixes[f]]
        for prefix in starts[1:]:
            yield prefix + stem, 1
        for flag in flags:
            for cut, add, pattern in suffixes[flag]:
                if pattern.search(stem):
                    base = stem[:len(stem) - cut] + add
                    for prefix in ([''] if flag in 'VHT' else starts):
                        yield prefix + base, 1


def listed(raw):
    """Yield every source reading. A dot denotes a recorded syllable boundary."""
    for line in (HERE / 'readings.txt').read_text().splitlines():
        if line and not line.startswith('#'):
            word, *seq = line.split()
            yield word, 'local', tuple(seq)
    for line in (raw / 'cmudict.dict').read_text().splitlines():
        head, *seq = line.partition('#')[0].split()
        yield head.partition('(')[0], 'CMU', tuple(seq)
    for line in (raw / 'ISLEdict.txt').read_text().splitlines():
        word = line.partition('(')[0]
        if not valid(word):
            continue
        body = line.partition('#')[2].strip(' #')
        parts = [transcribe(seg.split(), isle_key) for seg in re.split(r'[.#]', body)]
        if not parts or not all(count(part) == 1 for part in parts):
            continue
        # Some noun/verb entries carry a trailing part-of-speech marker.
        if (parts[-1][-1] in ('N', 'V') and len(parts[-1]) > 1
                and parts[-1][-2] in ('T', 'D', 'S', 'Z', 'P', 'K', 'F', 'DH', 'TH', 'SH')
                and not word.endswith(('n', 'ne', 'v', 've'))):
            parts[-1] = parts[-1][:-1]
        seq = []
        for part in parts:
            if seq:
                seq.append('.')
            seq.extend(part)
        yield word, 'ISLE', tuple(seq)
    for tier in ('gold', 'silver'):
        lex = json.loads((raw / ('us_' + tier + '.json')).read_text())
        for key, val in sorted(lex.items(), key=lambda pair: not pair[0].islower()):
            if isinstance(val, dict):
                choices = [val.get('DEFAULT'), *val.values()]
            else:
                choices = [val]
            for choice in choices:
                if isinstance(choice, str):
                    yield key.lower(), tier, transcribe(choice, mis_key)


def alternate_key(seq):
    # Keep variants that change possible timing. Collapse identical boundaries
    # that differ only in stress or vowel quality within the same category.
    return tuple('V' if p in nuclei and p not in ('EL0','EN0','ER0') and p.endswith('0')
                 else p for p in seq)


def vocabulary(raw, dest):
    tier = {}
    for word, rank in scowl(raw):
        tier[word] = min(tier.get(word, rank), rank)
    for filename, rank in (('enable1.txt', 2), ('354984si.ngl', 6)):
        for line in (raw / filename).read_bytes().splitlines():
            word = line.decode('latin1').strip().lower()
            if valid(word):
                tier[word] = min(rank, tier.get(word, rank))
    # The priority list only controls the front of the results.
    for i, word in enumerate((HERE / 'priority.txt').read_text().split()):
        tier[word] = min(tier.get(word, 0), i - 10000)
    tier.setdefault('ier', 6)  # Keep this rare suffix searchable as an estimate.
    readings = defaultdict(list)
    for word, src, seq in listed(raw):
        if not valid(word) or not count(seq):
            continue
        rank = 5 if src == 'silver' else 4
        tier[word] = min(rank, tier.get(word, rank))
        entry = (src, seq)
        if entry not in readings[word]:
            readings[word].append(entry)

    def fallback(word):
        for stem, ending_type in stems(word):
            if len(stem) < 3 or stem not in readings:
                continue
            src, base = readings[stem][0]
            if src != 'silver':
                root = tuple(p for p in base if p != '.')
                return 'derived', root + ending(root, ending_type)
        if word in noises:
            return 'sound', tuple(noises[word].split())
        seq = pronounce(word)
        if count(seq):
            return 'Flite', seq
        return 'letters', tuple(' '.join(letters[ch] for ch in word).split())

    with dest.open('w', encoding='utf8') as out:
        for word in sorted(tier, key=lambda w: (tier[w], w)):
            records = readings.get(word) or [fallback(word)]
            choices = {}
            for src, seq in records:
                if src == 'silver' and choices:
                    continue
                choices.setdefault(alternate_key(seq), src + ' ' + ' '.join(seq))
            print(word, tier[word], *choices.values(), sep='\t', file=out)


if __name__ == '__main__':
    import sys
    vocabulary(Path(sys.argv[1]), Path(sys.argv[2]))
