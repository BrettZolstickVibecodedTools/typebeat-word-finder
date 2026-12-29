"""Constraints for turning projected phone edges into playable letter boundaries."""
import re
from pathlib import Path

ROOTS = set()
TAILS = set((Path(__file__).parent / 'compounds.txt').read_text().split())
ENDING = re.compile(r'(.{3,})(ing|ings|ness|less|ment|ful|hood|ship|able|like)$')


def anchored(word, form):
    """Protect transparent syllables such as book|let or work|ing."""
    cuts, offset = [], 0
    for part in form.split('|')[:-1]:
        offset += len(part)
        cuts.append(offset)
    for i, pos in enumerate(cuts):
        left, right = word[:pos], word[pos:]
        # Keep a spelling cluster that cannot begin the next spoken syllable.
        # A reduced consonant, as in cen(t)er, cannot start a group 'nt'.
        if right.startswith(('nt', 'nd')) and left[-1] in 'aeiouy':
            cuts[i] += 1
        elif right.startswith(('ck', 'tch')):
            cuts[i] += 2 if right.startswith('ck') else 3
        elif left.endswith('t') and right.startswith('ch'):
            cuts[i] += 2
        elif right.startswith('ng') and not left.endswith('i'):
            cuts[i] += 2
        elif right.startswith('str') and left.endswith('s'):
            continue
        elif right in ('le','les','led') and left[-1] not in 'aeiouy' and left[-2:] not in ('ss','tt','dd','pp','ll'):
            if left[-2:] not in ('ck','ct','th','ch','sh','gh') and len(left) >= 2 and left[-2] != left[-1]:
                cuts[i] -= 1
        elif left.endswith('i') and right.startswith('ng') and (left[:-1] in ROOTS or len(left) > 3):
            cuts[i] -= 1
    # A compound seam must be close to a sound boundary, with known words on
    # both sides. This avoids treating arbitrary substrings as syllables.
    for i, pos in enumerate(cuts):
        for j in (pos, pos+1, pos-1, pos+2):
            if j < 3 or j >= len(word)-2:
                continue
            root, tail = word[:j], word[j:]
            # Do not borrow a neighbour's cut (check|er|board), or mistake
            # the last letters of de|pend and at|tend for the noun 'end'.
            if (i and j <= cuts[i-1]) or (i+1 < len(cuts) and j >= cuts[i+1]):
                continue
            if tail in ('end', 'ends') and root not in ('week','book','dead','east','west','back','front'):
                continue
            if root in ROOTS and tail in TAILS and (len(tail) >= 4 or tail in ('let','dom','out','day','way','man','men','end')):
                cuts[i] = j
                break
    if word.startswith(('misunder', 'inter','under','over','super')) and word != 'interest':
        for prefix, idx in [('misunder',3), ('misunder',5), ('misunder',8),
                            ('inter',2),('under',2),('inter',5),('under',5),('over',4),('super',5)]:
            if word.startswith(prefix) and idx < len(word)-1:
                nearest = min(range(len(cuts)), key=lambda i: abs(cuts[i]-idx))
                if abs(cuts[nearest]-idx) == 1:
                    cuts[nearest] = idx
    return cuts


def preferred_ending(word, form):
    """Suggest a stem-preserving variant only for a pronounced suffix."""
    match = ENDING.fullmatch(word)
    if not match or match[1] not in ROOTS:
        return None
    root, tail = match.groups()
    # Preserve all earlier syllables, changing just the last seam.
    ending = 'a|ble' if tail == 'able' else tail
    groups = form.split('|')
    n = ending.count('|')+1
    if len(groups) <= n:
        return None
    start = sum(map(len, groups[:-n-1]))
    if start >= len(root) or abs(len(''.join(groups[-n:])) - len(tail)) > 2:
        return None
    return '|'.join(groups[:-n-1]+[root[start:], ending])
