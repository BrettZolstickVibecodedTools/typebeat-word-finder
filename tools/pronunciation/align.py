"""Map spoken syllables back onto an intact sequence of English letters."""
from functools import lru_cache
import re

# The first spellings are common. Later ones include less frequent realizations.
SPELL = {
    'AA': 'o a al au ar ah ea', 'AE': 'a ai au', 'AH': 'a u o e i ou y oo io eo ia oa ei',
    'AO': 'o a aw au al ough ou augh oa', 'AY': 'i y ie igh eye ei uy ai is ye',
    'AW': 'ou ow au', 'EH': 'e ea a ai ie ei eo ue', 'ER': 'er or ar ir ur ear our yr re',
    'EY': 'a ay ai ey ei ea eigh et e', 'IH': 'i e y a u ui ie o ia', 'IY': 'e y i ee ea ie ey ei eo oe',
    'OW': 'o ow oa ou oe eau oh ough', 'OY': 'oy oi', 'UH': 'u oo ou o', 'UW': 'u oo ew ou o ue ui eu ough',
    'EN': 'en on an in n ion ian ain un', 'EL': 'le el al il ol l ul',
    'B': 'b bb', 'CH': 'ch tch t tu ti c', 'D': 'd dd ed', 'DH': 'th', 'DX': 't d tt dd',
    'F': 'f ff ph gh', 'G': 'g gg gu gh', 'HH': 'h wh', 'JH': 'j g dg d ge gi',
    'K': 'k c ck ch q cc qu x', 'L': 'l ll', 'M': 'm mm mb mn', 'N': 'n nn kn gn pn',
    'NG': 'ng n', 'P': 'p pp', 'R': 'r rr wr rh', 'S': 's c ss ce sc x ps se',
    'SH': 'sh ti ci si s ch ss sci', 'T': 't tt ed te', 'TH': 'th', 'V': 'v ve f',
    'W': 'w u wh o', 'Y': 'y i e', 'Z': 's z zz se ze x', 'ZH': 's si g z',
}
spelling = {k: {v: min(1.5, i * .22) for i, v in enumerate(group.split())}
            for k, group in SPELL.items()}
vowel = set('aeiouy')
pairs = {'sh', 'ph', 'ch', 'th', 'ck', 'wh', 'qu', 'gh', 'tch', 'dge'}


@lru_cache(maxsize=160000)
def cost(part, phones):
    # Viterbi alignment with silent letters and single letters producing multiple sounds.
    n = len(part)
    row = [0.0] + [4.0 * i for i in range(1, n + 1)]
    for phone in phones:
        p = phone.rstrip('012')
        options = spelling.get(p, {})
        gap = 1.25 if p in {'Y', 'W', 'R'} else 3.8
        temp = [row[0] + gap] + [0.0] * n
        for j, ch in enumerate(part, 1):
            silent = 1.0 if ch == 'e' and j == n else 1.4 if j > 1 and ch == part[j - 2] else 3.2
            value = min(row[j] + gap, temp[j - 1] + silent,
                        row[j - 1] + options.get(ch, 2.5 if phone[-1].isdigit() == (ch in vowel) else 5.2))
            for size in range(2, min(j, 4) + 1):
                value = min(value, row[j - size] + options.get(part[j - size:j], 20))
            temp[j] = value
        row = temp
    return row[-1]


def align(word, parts):
    # Work in syllables, retaining the cheapest alignment that reaches each letter.
    n = len(word)
    states = {0:(0.0, [])}
    for i, phones in enumerate(parts):
        following = len(parts) - i - 1
        updated = {}
        for start, (score, groups) in states.items():
            for stop in range(start + 1, n - following + 1) if following else [n]:
                group = word[start:stop]
                if following and len(group) > len(phones) + 4:
                    break
                if len(group) + 3 < len(phones):
                    continue
                penalty = 0
                if not vowel.intersection(group) and group not in ('sm', 'thm', 'thms', 'ms', 'm'):
                    penalty += 11
                if following:
                    if word[stop - 1:stop + 1] in pairs:
                        penalty += 4
                    if word[stop - 1] == word[stop] and word[stop] not in vowel:
                        penalty -= 4.2
                    if group.endswith('q'):
                        penalty += 8
                    if word[stop:stop + 2] in ('bb', 'cc', 'dd', 'ff', 'gg', 'll', 'mm', 'nn', 'pp', 'rr', 'ss', 'tt', 'zz'):
                        penalty += 2.2
                if stop in updated and score + penalty > updated[stop][0]:
                    continue
                loss = score + penalty + cost(group, phones)
                if stop not in updated or loss < updated[stop][0]:
                    updated[stop] = (loss, groups + [group])
        states = updated
    if n not in states:
        return '|'.join([*word[:len(parts) - 1], word[len(parts) - 1:]]), False
    score, groups = states[n]
    return '|'.join(groups), score < (4 + len(word) * .9)


def usable(form):
    return all(vowel.intersection(s) or re.fullmatch('(?:th|s)?ms?', s) for s in form.split('|'))
