# Spoken syllables

Each row of `data/words.txt` holds one spelling. Spaces separate playable readings. The first supplies the default pattern. For example, `si|be|li|us si|bel|i|us` keeps two timings for one spelling. The second file, `data/estimates.txt`, lists plain spellings marked as estimates in the tooltip.

## Reviewing words

Look up the spelling in `generated/audit.tsv`. The columns `in_app` and `check_only` separate playable timings from candidates held for review. `reasons` marks multiple boundaries, count differences, weak alignments, abbreviations, inferred words and other uncertainties. Filter to nonempty reasons for the full review queue. The first rows include the mapper vocabulary, then general vocabulary, names and rarer words. Tiers track spelling sources.

For a correction, add or replace one row in [reviewed.txt](reviewed.txt). Include every accepted split, preferred first. Each must reconstruct exactly the same spelling without the bars. An explicit row replaces all automatic choices for that word. For an entirely new word, add the spelling to `priority.txt` or give it a US phoneme reading in `readings.txt`. Rebuild and add regression examples to the tests.

The `evidence` column lists phonetic input in a shared ARPAbet-like alphabet. A dot marks a syllable boundary present in ISLE. The digits 1, 2 and 0 indicate primary, secondary and no marked stress. `EL` and `EN` are syllabic consonants. These transcriptions give evidence for the number and placement of beats. They cannot decide every choice of where to type a consonant.

## How the build works

1. Take the union of US Hunspell forms, ENABLE, Moby single words, pronounceable dictionary headwords and the mapper vocabulary. The previous website files are never read. Use lowercase A–Z, at most 64 keys, with only A and I as single letters.
2. Keep different US sound sequences from the dictionaries. Use the lower-confidence silver lexicon only for gaps. For missing pronunciations, try a known stem plus a spoken inflection, then CMU Flite or a spelling read as letters. These readings stay searchable as estimates.
3. Align sound sequences to letters with a shortest-path search. Prefer recorded syllable boundaries when available. Otherwise assign a possible English onset to the next beat. Try open and closed readings after stressed short vowels and protect common spelling groups, affixes and compound seams. No print hyphenation is used.
4. Keep distinct supported timings together. Hold weaker conflicting options for review if a stronger result exists. Flag uncertain alignments and spellings too short to carry every spoken beat. Apply the explicit mapper choices last. The estimate flag is a warning about a source or projection, never a guarantee for other entries.

## Rebuilding

Use Linux with Python 3.10 or later, the CMU Flite 2.2 shared libraries and Node 20 or later. Place the eight original input files in `raw/` at the project root. Preserve exact line endings, including the Moby data. The Hunspell files come from `/usr/share/hunspell` in Debian's US English package.

| Filename | Source | SHA-256 |
| --- | --- | --- |
| cmudict.dict | [CMUdict](https://raw.githubusercontent.com/cmusphinx/cmudict/74790861f652b15e4ac49015a90074ad62a27690/cmudict.dict) | `81917843c7f44ce2b094ac63873c2c7a4cf802040792c455ba3ca406891c3d22` |
| ISLEdict.txt | [ISLE via pysle](https://raw.githubusercontent.com/timmahrt/pysle/daa308d955d541679eefd48e327ca116b7605849/pysle/data/ISLEdict.txt) | `4d4d496540843eadede11420ed55efe53cfe97b58ff68fad4d7361dadccd39a4` |
| us_gold.json | [Misaki gold](https://raw.githubusercontent.com/hexgrad/misaki/fba1236595f2d2bf21d414ba6e57d25256afada3/misaki/data/us_gold.json) | `dc414872a49a28ae6c141463d502fd945f3b2fde040484fdc47d00cc4612686f` |
| us_silver.json | [Misaki silver](https://raw.githubusercontent.com/hexgrad/misaki/fba1236595f2d2bf21d414ba6e57d25256afada3/misaki/data/us_silver.json) | `de8f67be911bb6c659187b4a65fd966b6a30e56350e0f790d763210b053ac475` |
| 354984si.ngl | [Moby Words II](https://raw.githubusercontent.com/Hyneman/moby-project/672f6bdca054c42d375f065ffee87e8ceba0c242/moby/mwords/354984si.ngl) | `c5db702b9396099d9a6e533b03594b8f9b233d67c9a395837173dc76b6e97e8d` |
| enable1.txt | [ENABLE](https://raw.githubusercontent.com/dolph/dictionary/233d25a56b9ac8bef906916ccf091a976995cce0/enable1.txt) | `3f16130220645692ed49c7134e24a18504c2ca55b3c012f7290e3e77c63b1a89` |
| en_US.aff | [US Hunspell](https://packages.debian.org/trixie/hunspell-en-us) | `70fe5778717d097ce2f3326baaa5c1e4d2206d81a5a81d3ea8e11c4770806dd5` |
| en_US.dic | [US Hunspell](https://packages.debian.org/trixie/hunspell-en-us) | `829a043cf078d1e80e886289a13823454977f442a239a859d2133ea61944aa60` |

From the repository root, run the following steps.

```sh
python3 tools/pronunciation/build.py raw generated --workers 4  # Build the vocabulary, alignments and audit.
cp generated/words.txt generated/estimates.txt data/  # Install the two matching lists together after review.
python3 tools/pronunciation/ratings.py raw/large_en.msgpack.gz data  # Align frequencies and estimate flags with the new rows.
node --test  # Validate all spellings, timings, matching and the offline build.
node tools/build-offline.js  # Write the standalone HTML into build/ (opt.)
```

Use `--reuse-phones` only when the input sources, vocabulary and phonetic transcription logic are unchanged. Keep `phones.tsv` and `audit.tsv` outside the published site. Update cache keys for changed modules and data together. See [CREDITS.txt](../../CREDITS.txt) for attribution and license terms.

## Frequency data

The ratings step requires Python's `msgpack` package and [Robyn Speer's English wordfreq data](https://raw.githubusercontent.com/rspeer/wordfreq/05bb72ed0b15bd76017456218eeac9fa845e4283/wordfreq/data/large_en.msgpack.gz) saved as `raw/large_en.msgpack.gz`. The script checks the SHA-256 of that compressed file. Run this step whenever either dictionary list changes. Deploy `ratings.txt` and `words.txt` with the same cache version.

The rating for each spelling is its relative position on wordfreq's logarithmic frequency scale. The most frequent bin scores 100 and the rarest recorded bin scores 1. Zero means the spelling has no frequency in this list. Each byte stores that score in the low seven bits and the estimate flag in the high bit. The site reads the Base64 version directly. See [CREDITS.txt](../../CREDITS.txt) for the data license.
