"""Align a full phone stream to its spelling, then project spoken boundaries."""
from functools import lru_cache
from refine import anchored

# The first spellings are common. Later ones include less frequent realizations.
SPELL = {
    'AA': 'o a al au ar ah ea aa',
    'AE': 'a ai au e',
    'AH': 'a u o e i ou y oo io eo ia oa ei oi',
    'AO': 'o a aw au al ough ou augh oa',
    'AY': 'i y ie igh eye ei uy ai is ye eigh',
    'AW': 'ou ow au',
    'EH': 'e ea a ai ie ei eo ue',
    'ER': 'er or ar ir ur ear our yr re eur err r',
    'EY': 'a ay ai ey ei ea eigh et e',
    'IH': 'i e y a u ui ie o ia',
    'IY': 'e y i ee ea ie ey ei eo oe ae',
    'OW': 'o ow oa ou oe eau oh ough',
    'OY': 'oy oi',
    'UH': 'u oo ou o',
    'UW': 'u oo ew ou o ue ui eu ough iew',
    'EN': 'en on an in ain un n ein',
    'EL': 'le el al il ol ul l yl',
    'B': 'b bb',
    'CH': 'ch tch t tu ti c',
    'D': 'd dd ed',
    'DH': 'th',
    'DX': 't d tt dd',
    'F': 'f ff ph gh',
    'G': 'g gg gu gh',
    'HH': 'h wh',
    'JH': 'j g dg d ge gi',
    'K': 'k c ck ch q cc qu x kh que',
    'L': 'l ll le al',
    'M': 'm mm mb mn',
    'N': 'n nn kn gn pn ne',
    'NG': 'ng n',
    'P': 'p pp',
    'R': 'r rr wr rh',
    'S': 's c ss ce sc x ps se',
    'SH': 'sh ti ci si ch s t ss c sci sch',
    'T': 't tt ed te th bt pt',
    'TH': 'th',
    'V': 'v ve f',
    'W': 'w u wh o',
    'Y': 'y i j e',
    'Z': 's z zz se ze x',
    'ZH': 's si g z j ti su',
    'EM': 'um om em am m im',
}
# Alignment does not look at hyphenation. Keep a position in the original
# word for every sound, even when one letter encodes two sounds (x, u).
GRAPHEMES = {phone: {chunk: min(i * 0.16, 1.3) for i, chunk in enumerate(choices.split())}
             for phone, choices in SPELL.items()}
VOWELS = frozenset('aeiouy')
VOICE = frozenset('AA AE AH AO AW AY EH ER EY IH IY OW OY UH UW EL EN EM'.split())
SHORT = frozenset('AA AE AH EH IH UH'.split())
ONSETS = set("""
P B T D K G F V TH DH S Z SH ZH HH CH JH M N L R W Y DX
PR BR TR DR KR GR FR THR SHR PL BL KL GL FL SL SP ST SK SM SN SW TW DW KW GW SHW
PY BY TY DY KY GY FY VY THY SY ZY HY MY NY LY STR SPR SKR SKW SPL SKY SPY STY
""".split())


@lru_cache(maxsize=240000)
def edges(phone, letters):
    """Cost and length of each plausible grapheme for this sound."""
    options = GRAPHEMES[phone]
    result = []
    for size in range(1, len(letters) + 1):
        part = letters[:size]
        if part in options:
            result.append((options[part], size))
        elif size == 1:
            matches = (phone in VOICE) == (part in VOWELS)
            result.append((3.1 if matches else 5.8, 1))
    # A few glides, reductions and letters like x need a zero-width alignment.
    result.append((0.5 if phone == 'Y' else 1.7 if phone in ('R', 'W') else 4.4, 0))
    return result


@lru_cache(maxsize=40000)
def positions(word, sounds):
    """Shortest path through (phones consumed, letters consumed)."""
    n = len(word)
    row = {0: (0, ())}
    windows = [word[i:i+4] for i in range(n+1)]
    for i, phone in enumerate(sounds):
        following = {}
        # Permit a silent letter anywhere, especially e at a morpheme boundary.
        for j in range(n+1):
            if j not in row:
                continue
            loss, trace = row[j]
            if j < n:
                silent = 1.0 if word[j] == 'e' else 1.5 if j and word[j] == word[j-1] else 3.4
                if j+1 not in row or loss + silent < row[j+1][0]:
                    row[j+1] = (loss + silent, trace)
            if loss > 5 + 2.0*i and following:
                continue
            for penalty, width in edges(phone, windows[j]):
                end = j + width
                if width == 0 and j and word[j-1] == 'x' and phone in ('S','Z','SH'):
                    penalty = 0.25
                if width == 0 and phone == 'W' and j and word[j-1] == 'q':
                    penalty = 1.3
                if end not in following or loss + penalty < following[end][0]:
                    following[end] = (loss + penalty, trace + (j,))
        row = following
    # A final silent e attaches to the last syllable.
    return min((loss + sum(0.9 if c == 'e' else 3.4 for c in word[j:]), trace)
               for j, (loss, trace) in row.items())


def analyze(seq):
    # Collapse unstressed syllabic consonants such as the le in table.
    tokens, seams = [], []
    for i, p in enumerate(seq):
        if p == '.':
            seams.append(len(tokens))
            continue
        if p in ('L','N','M','R') and i and seq[i-1] == 'AH0':
            if i+1 == len(seq) or seq[i+1] == '.' or not seq[i+1][-1].isdigit():
                tokens[-1] = 'E' + p + '0'
                continue
        tokens.append(p)
    return tokens, seams


def boundaries(tokens, seams):
    """Return the recorded onset and a stress-sensitive alternative per beat."""
    positions = [i for i, p in enumerate(tokens) if p[-1].isdigit()]
    sounds = [p.rstrip('012') for p in tokens]
    open_cuts, closed_cuts = [], []
    for k, (a, b) in enumerate(zip(positions, positions[1:])):
        if seams:
            onset = seams[k]
        else:
            onset = b
            for start in range(max(a+1, b-3), b):
                if ''.join(sounds[start:b]) in ONSETS:
                    onset = start
                    break
        # R belongs with its preceding vowel in spellings such as purity.
        if (a + 1 < b and sounds[a+1] == 'R' and sounds[a] != 'ER'
                and not (tokens[a].endswith('0') and tokens[b].endswith('1'))):
            onset = max(onset, a+2)
        # An unstressed following vowel leaves the s in the previous beat.
        if not seams and onset == a+1 and b >= a+3 and sounds[onset] == 'S' and tokens[b].endswith('0'):
            onset += 1
        closed = onset
        if onset == a+1 and b == a+2 and sounds[a] in SHORT and not tokens[a].endswith('0') and not sounds[b] in ('EL','EM'):
            if sounds[onset] in {'JH','B','D','DX','F','G','K','L','M','N','P','S','T','V','Z'}:
                closed += 1
        open_cuts.append(onset)
        closed_cuts.append(closed)
    return tuple(sounds), open_cuts, closed_cuts


def place(word, trace, cuts):
    result = []
    for i in cuts:
        pos = trace[i]
        # Split doubled consonants between keys. Never split a vowel team here.
        if pos+1 < len(word) and word[pos] == word[pos+1] and word[pos] not in VOWELS:
            pos += 1
        elif (pos >= 2 and word[pos-2] == word[pos-1] and word[pos-1] not in VOWELS
              and not (word[pos-2:pos] == 'ss' and pos < len(word) and word[pos] not in VOWELS)):
            # Leave a complete -ss before a new consonant, as in business|like.
            pos -= 1
        result.append(pos)
    return result


def join(word, cuts):
    return '|'.join(word[a:b] for a, b in zip([0] + cuts, cuts + [len(word)]))


def plausible(form):
    # Some letters stand for a full spoken syllable without an orthographic vowel.
    return all(VOWELS.intersection(part) or part in ('thm','thms','m','sm','sms','mc','ms')
               for part in form.split('|'))


def repair(word, targets):
    """Constrain ambiguous or compressed readings to nonempty playable groups."""
    n = len(word)
    states = {0: (0, [])}
    for k, target in enumerate(targets):
        step = {}
        for pos in range(k+1, n-len(targets)+k+1):
            for prev, (score, cuts) in states.items():
                if pos <= prev:
                    continue
                cost = score + abs(pos-target)
                if not plausible(word[prev:pos]):
                    cost += 9
                if word[pos-1:pos+1] in ('ch','sh','th','ck','ph','gh','qu','wh','ng'):
                    cost += 3
                if k == len(targets)-1 and not plausible(word[pos:]):
                    cost += 9
                if pos not in step or cost < step[pos][0]:
                    step[pos] = (cost, cuts + [pos])
        states = step
    return join(word, min(states.values())[1])


def project(word, seq):
    tokens, seams = analyze(seq)
    sounds, opened, closed = boundaries(tokens, seams)
    loss, trace = positions(word, sounds)
    results = []
    for cuts in (closed, opened):
        keys = place(word, trace, cuts)
        # ER0 may represent an unstressed vowel followed by the next
        # stressed syllable's r, as in a|round or de|rive.
        for k, (idx, pos) in enumerate(zip(cuts, keys)):
            if (tokens[idx-1] == 'ER0' and tokens[idx].endswith('1') and pos >= 2
                    and word[pos-1] == 'r' and word[pos-2] in VOWELS and word[pos:pos+1] != 'r'):
                keys[k] -= 1
        form = join(word, keys)
        if form.replace('|','') != word or not plausible(form):
            continue
        revised = join(word, anchored(word, form))
        if plausible(revised) and revised.replace('|', '') == word:
            form = revised
        if form.replace('|','') != word or not plausible(form):
            continue
        if form not in results:
            results.append(form)
    if not results:
        return [repair(word, place(word, trace, opened))], 'alignment'
    return results, 'alignment' if loss > 2.8 + len(word)*0.44 else ''
