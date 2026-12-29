"""Resolve differences between written divisions and spoken onsets."""
import re

# Single consonant sounds whose spelling can move intact with the next vowel.
ONSETS = {
    'B': 'b', 'D': 'd', 'F': 'f ph', 'G': 'g', 'HH': 'h', 'JH': 'j g',
    'K': 'k c', 'L': 'l', 'M': 'm', 'N': 'n', 'P': 'p', 'S': 's c',
    'T': 't', 'V': 'v', 'Z': 's z', 'SH': 'sh', 'TH': 'th', 'DH': 'th',
    'CH': 'ch', 'DX': 't d',
}
SHORT = {'AE', 'AH', 'EH', 'IH', 'UH', 'AA'}
PREFIXES = {'in', 'im', 'un', 'en', 'em', 'up', 'dis', 'mis', 'non', 'sub', 'ex', 'out'}


def adjust(marked, parts, vocabulary):
    """Keep a clearly pronounced onset with its vowel, as in ea|sy and ta|ken."""
    if not parts:
        return marked
    groups = marked.split('|')
    for i, (left, right) in enumerate(zip(parts, parts[1:])):
        # Ambiguous short stressed vowels and doubled letters favor the written split.
        if not left[-1][-1].isdigit() or left[-1].startswith(('ER', 'EL', 'EN')):
            continue
        if left[-1][:-1] in SHORT and not left[-1].endswith('0'):
            continue
        if len(right) < 2 or not right[1][-1].isdigit():
            continue
        if groups[i] in PREFIXES or not re.match('[aeiouy]', groups[i+1]):
            continue
        if groups[i].endswith(('ion', 'ian', 'ean', 'tion', 'sion', 'cian')):
            continue
        if groups[i+1] in {'es', 'ed'} or groups[i+1].startswith(('ize','iz','ist','ism')):
            continue
        # Keep a pronounced stem whole in words such as feel|ing.
        if groups[i+1] in {'er', 'ers', 'est', 'ing', 'ings', 'ed', 'es'}:
            if ''.join(groups[:i+1]) in vocabulary:
                continue
        for onset in ONSETS.get(right[0], '').split():
            if groups[i].endswith(onset):
                stem = groups[i][:-len(onset)]
                if stem and stem[-1] in 'aeiouy':
                    groups[i], groups[i+1] = stem, onset + groups[i+1]
                    break
    return '|'.join(groups)
