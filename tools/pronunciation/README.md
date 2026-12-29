# Rebuilding the English dictionary

The website and the offline export use the generated files in `data/`. No Python, audio files or external services are needed by players.

The generator reads the spellings and order in `data/words.txt`. It removes all existing bars before starting. For a project-wide correction, put a marked spelling in `reviewed.txt`. If the intended reading is missing, add its sounds to `readings.txt` as well. For a change in one player's copy, use **My dictionary** in the app.

## Source files

Use Python 3.10 or later and the Flite 2.2 shared libraries for Linux. Download each raw file from its pinned revision. Save Moby as `mobyhyph` without converting its encoding or line endings. The other four files use their original names.

| Filename | Source | SHA-256 |
| --- | --- | --- |
| cmudict.dict | [CMUdict](https://raw.githubusercontent.com/cmusphinx/cmudict/74790861f652b15e4ac49015a90074ad62a27690/cmudict.dict) | `81917843c7f44ce2b094ac63873c2c7a4cf802040792c455ba3ca406891c3d22` |
| ISLEdict.txt | [ISLE via pysle](https://raw.githubusercontent.com/timmahrt/pysle/daa308d955d541679eefd48e327ca116b7605849/pysle/data/ISLEdict.txt) | `4d4d496540843eadede11420ed55efe53cfe97b58ff68fad4d7361dadccd39a4` |
| us_gold.json | [Misaki gold](https://raw.githubusercontent.com/hexgrad/misaki/fba1236595f2d2bf21d414ba6e57d25256afada3/misaki/data/us_gold.json) | `dc414872a49a28ae6c141463d502fd945f3b2fde040484fdc47d00cc4612686f` |
| us_silver.json | [Misaki silver](https://raw.githubusercontent.com/hexgrad/misaki/fba1236595f2d2bf21d414ba6e57d25256afada3/misaki/data/us_silver.json) | `de8f67be911bb6c659187b4a65fd966b6a30e56350e0f790d763210b053ac475` |
| mobyhyph | [Moby Hyphenator](https://raw.githubusercontent.com/Hyneman/moby-project/672f6bdca054c42d375f065ffee87e8ceba0c242/moby/mhyph/mhyph.txt) | `eeb30474c86b8af3469035ec1a0913e35905325ca885290db9dfed9881e230ac` |

See [CREDITS.txt](../../CREDITS.txt) for license terms and attribution.

## Generation

From the project root, with the five files in `raw/`, run the following in order. Review the output before copying it into the site.

```sh
python3 tools/pronunciation/build.py raw generated  # Write two lists and the full audit into generated.
cp generated/words.txt generated/estimates.txt data/  # Install both lists together.
node --test  # Check the data and search behaviour.
node tools/build-offline.js  # Regenerate the standalone HTML (opt.)
```

Only the two generated text files belong in the site's data directory. Give both URLs the same new cache version in the app when deploying a replacement.

## How breaks are chosen

1. Select one American English pronunciation for each spelling. Prefer CMUdict, then ISLE, then the Misaki US lexicons. Match ISLE syllables to the selected sound sequence when possible. Explicit local readings take precedence. A context-free lookup cannot choose between all senses of a word.
2. Count vowel nuclei, including syllabic consonants. For unfamiliar words, try pronounced stems with inflection endings, known compounds and Flite. Use letter names for otherwise unreadable abbreviations.
3. Map the spoken count onto intact letters. Reviewed examples take precedence. Compare same-count Moby divisions with the sounds, adjust clear ISLE onsets, and carry compatible stem breaks into inflections. For remaining words, align syllables to letter groups, accounting for silent letters and digraphs. When no recorded syllable boundaries exist, use an English onset model.
4. Mark lower-confidence readings, inferred pronunciations, unsupported alignments and uncertain splits as estimates. Some abbreviations have more spoken syllables than keys. For those, the app uses one beat per letter. Nonlexical sounds such as `psst` occupy one beat.
5. Verify the spelling, bar placement and count for every generated form. Syllables can share a sound or vary by singer, so even a dictionary-backed mapping can have alternatives.

## Reading the audit

Open `pronunciations.tsv` as UTF-8 tab-separated text. Each row gives the spelling, marked output, selected pronunciation, pronunciation source, placement method and estimate flag. The sounds use an ARPAbet-based transcription. A final 1 indicates primary stress, 2 secondary stress and 0 an unstressed or unmarked vowel. DX is a flap. EL and EN are syllabic L and N.

The source describes the sounds and the placement describes how they were mapped to letters. For example, a word can have a CMUdict reading and a reviewed spelling. An estimate flag of `no` does not imply human verification.
