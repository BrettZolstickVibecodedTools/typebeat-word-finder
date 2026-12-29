"""Generate one byte per built-in word, in dictionary order. Requires Python msgpack."""
import base64
import gzip
import hashlib
import sys
from pathlib import Path

import msgpack

SOURCE = 'dffae8066b78dce0a6667cf5f58e567054f902674667090a7ac8a8a44628b05c'


def build(source, data):
    raw = source.read_bytes()
    if hashlib.sha256(raw).hexdigest() != SOURCE:
        raise ValueError('Use the pinned English wordfreq file in the build instructions.')
    header, *groups = msgpack.unpackb(gzip.decompress(raw), raw=False)
    assert header == {'format': 'cB', 'version': 1}
    # Consecutive wordfreq bins differ by 0.01 on the logarithmic Zipf scale.
    # The most common bin scores 100 and the least common listed bin scores 1.
    first = next(i for i, group in enumerate(groups) if group)
    last = len(groups) - 1
    scores = {}
    for i, group in enumerate(groups):
        score = 1 + round(99 * (last - i) / (last - first))
        for word in group:
            if word.isascii() and word.isalpha():
                scores[word] = score

    estimates = set((data / 'estimates.txt').read_text().split())
    ratings = bytearray()
    for row in (data / 'words.txt').read_text().splitlines():
        word = row.partition(' ')[0].replace('|', '')
        # One high bit for the pronunciation warning. Zero means no recorded frequency.
        ratings.append(scores.get(word, 0) | (128 if word in estimates else 0))
        estimates.discard(word)
    if estimates:
        raise ValueError('Some estimates are missing from the dictionary.')
    (data / 'ratings.txt').write_bytes(base64.b64encode(ratings) + b'\n')
    print(len(ratings), 'spellings,', sum(bool(x & 127) for x in ratings), 'with recorded frequencies')


if __name__ == '__main__':
    build(Path(sys.argv[1]), Path(sys.argv[2]))
