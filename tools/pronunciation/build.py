"""Generate a fresh vocabulary, all supported timings and a review queue."""
import argparse
import csv
import re
from collections import Counter, defaultdict
from multiprocessing import get_context
from pathlib import Path

from align import plausible, project
from refine import ROOTS, preferred_ending
from lexicon import HERE, count, vocabulary

ESTIMATED = {'silver', 'Flite', 'derived', 'letters', 'sound'}
SEPARATOR = re.compile('[a-z]+(?:[|][a-z]+)*')


def read_choices():
    choices = {}
    for line in (HERE / 'reviewed.txt').read_text().splitlines():
        forms = line.partition('#')[0].split()
        if not forms:
            continue
        word = forms[0].replace('|', '')
        assert word not in choices and len(forms) == len(set(forms)), word
        assert all(x.replace('|', '') == word and SEPARATOR.fullmatch(x) for x in forms), word
        choices[word] = forms
    return choices


CHOICES = read_choices()


def readings(word, records):
    """Preserve each distinct timing. Reject malformed entries and unplayable counts."""
    options = {}
    held = set()
    recorded = defaultdict(set)
    parsed = []
    for record in records:
        source, *seq = record.split()
        n = count(seq)
        parsed.append((source, seq, n))
        recorded[source].add(n)
    first_n = parsed[0][-1]
    for source, seq, n in parsed:
        if not n or n > len(word) or source == 'letters':
            held.add('spelling limit')
            continue
        # A rare second sense, a foreign name, or a transcription convention
        # can introduce spurious beats. Hold conflicting counts for review.
        conflict = n != first_n and n not in recorded['CMU'] and not (
            n in recorded['ISLE'] and n in recorded['gold'])
        if n == 1:
            forms, issue = [word], ''
        elif n == len(word):
            forms, issue = ['|'.join(word)], 'initials'
        else:
            forms, issue = project(word, tuple(seq))
        if conflict:
            issue = 'disputed count'
        for k, form in enumerate(forms):
            if form.count('|') != n-1:
                raise ValueError((word, form, source))
            weight = {'local': 0, 'ISLE': 1, 'CMU': 2, 'gold': 3}.get(source, 4)
            if issue:
                weight += 10
            if n != first_n:
                weight += 3
            score = (weight, k)
            if form not in options or score < options[form][0]:
                options[form] = (score, source, issue)
    if not options:
        form = word if records[0].startswith('sound ') else '|'.join(word)
        options[form] = ((20, 0), records[0].split()[0], 'spelling limit')
    return options, held


def classify(line):
    word, tier, *records = line.rstrip().split('\t')
    options, flags = readings(word, records)
    ordered = sorted(options, key=lambda f: options[f][0])
    best = ordered[0]
    first_source = records[0].split()[0]
    source = options[best][1]
    rejected = []
    if word in CHOICES:
        selected = CHOICES[word]
        flags.clear()
        source = 'reviewed'
        estimated = word in ('asap',)
    else:
        selected = []
        supported = {f.count('|') for f in ordered if options[f][1] == 'ISLE' and not options[f][2]}
        for form in ordered:
            score, src, issue = options[form]
            # A suspect projection is kept for review only if a better one exists.
            weak = src not in ('ISLE', 'local') and form.count('|') in supported
            if form != best and (issue or not plausible(form) or weak):
                rejected.append(form)
                continue
            selected.append(form)
        if '|' in best:
            preserved = preferred_ending(word, best)
            if preserved and plausible(preserved):
                if preserved in selected:
                    selected.remove(preserved)
                if preserved in rejected:
                    rejected.remove(preserved)
                selected.insert(0, preserved)
        # Preserve the pronounced -es ending after /aɪz/ and keep the
        # onset reading beside it. Neither spelling adds another beat.
        if word.endswith('izes'):
            variants = []
            for form in selected:
                if form.endswith('i|zes'):
                    variants.extend([form[:-5] + 'iz|es', form])
                elif form.endswith('iz|es'):
                    variants.extend([form, form[:-5] + 'i|zes'])
                else:
                    variants.append(form)
            selected = list(dict.fromkeys(variants))
            rejected = [form for form in rejected if form not in selected]
        if rejected:
            flags.add('check another reading')
        if options[best][2]:
            flags.add(options[best][2])
        if first_source in ESTIMATED:
            flags.add({'silver':'lower confidence', 'Flite':'unlisted', 'derived':'derived ending',
                       'letters':'initials', 'sound':'nonlexical sound'}[first_source])
        estimated = first_source in ESTIMATED or bool(options[best][2])
    if len({form.count('|') for form in selected}) > 1:
        flags.add('syllable count')
    if len(selected) > 1:
        flags.add('boundary')
    if estimated and not flags:
        flags.add('initials')
    assert selected and all(f.replace('|', '') == word and SEPARATOR.fullmatch(f) for f in selected)
    return word, int(tier), selected, rejected, sorted(flags), source, estimated, records


def build(raw, out, workers, reuse):
    out.mkdir(exist_ok=True, parents=True)
    phones = out / 'phones.tsv'
    if not reuse:
        vocabulary(raw, phones)
    # Fork the workers after building the read-only set of root spellings.
    ROOTS.clear()
    with phones.open() as stream:
        for line in stream:
            word, tier, _ = line.split('\t', 2)
            if int(tier) <= 2:
                ROOTS.add(word)
    counts = Counter()
    seen = set()
    with (phones.open() as stream, (out / 'words.txt').open('w') as words,
          (out / 'estimates.txt').open('w') as estimates,
          (out / 'audit.tsv').open('w', newline='') as audit, get_context('fork').Pool(workers) as pool):
        writer = csv.writer(audit, delimiter='\t', lineterminator='\n')
        writer.writerow(['word','tier','in_app','check_only','reasons','basis','estimated','evidence'])
        for w, tier, forms, other, flags, source, estimated, records in pool.imap(classify, stream, chunksize=512):
            if w in seen:
                raise ValueError('Duplicate spelling ' + w)
            seen.add(w)
            counts['spellings'] += 1
            counts['timings'] += len(forms)
            counts['alternatives'] += len(forms) > 1
            counts['review'] += bool(flags)
            if estimated:
                counts['estimated'] += 1
                print(w, file=estimates)
            print(*forms, file=words)
            writer.writerow([w, tier, ' '.join(forms), ' '.join(other), ', '.join(flags),
                             source, int(estimated), ' / '.join(records)])
    assert set(CHOICES) <= seen
    print(counts)


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('raw', type=Path)
    cli.add_argument('out', type=Path)
    cli.add_argument('--workers', type=int, default=4)
    cli.add_argument('--reuse-phones', action='store_true', help='Reuse the intermediate pronunciation table')
    args = cli.parse_args()
    build(args.raw, args.out, args.workers, args.reuse_phones)
