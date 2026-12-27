# Word finder for type!beat

Find words that match the hand or finger pattern of a QWERTY sequence. The site uses native JavaScript modules, local fonts and a plain-text dictionary. There is no install step for the website.

## Run it locally

Open a terminal in the folder containing this README and start a local server.

```sh
python3 -m http.server --bind 127.0.0.1 8000  # Serve this folder only on your own computer.
```

Open [http://127.0.0.1:8000/](http://127.0.0.1:8000/) and refresh after editing. Press Ctrl+C to stop the server. The `-m` option runs Python’s built-in server module. The project needs HTTP to load the JavaScript modules and word list. For double-click use, see the offline export below.

On NixOS you can get Python and Node.js in a temporary shell with `nix shell nixpkgs#python3 nixpkgs#nodejs` if you use flakes.

## Where to edit

| Change | File |
| --- | --- |
| Page structure, labels, icons and in-app help | [index.html](index.html) |
| Fonts, colors and common buttons | [css/base.css](css/base.css) |
| Keyboard, rule controls and word cards | [css/finder.css](css/finder.css) |
| List dialogs and mobile layout | [css/dialogs.css](css/dialogs.css), [css/responsive.css](css/responsive.css) |
| Built-in words and syllable breaks | [data/words.txt](data/words.txt) |
| QWERTY fingering, fuzzy scoring and copied text | [js/matcher.js](js/matcher.js) |
| Dictionary indexes, ordering and shuffle | [js/dictionary.js](js/dictionary.js) |
| Keyboard input, mode switch and strength slider | [js/controls.js](js/controls.js) |
| Result count, pages, copy all and empty states | [js/results.js](js/results.js) |
| List storage, deduplication and backup format | [js/lists.js](js/lists.js) |
| My dictionary, favorites and import/export buttons | [js/collections.js](js/collections.js) |
| Shared word tiles, dialogs and clipboard fallback | [js/ui.js](js/ui.js) |
| Startup, loading files and connecting the views | [js/main.js](js/main.js) |

Start in `js/main.js` to trace a search. The controls supply the query. The dictionary selects the right group of words, the matcher scores them, and the results view sorts and displays them.

## Edit the public dictionary

Use lowercase A–Z with one spelling per line. Separate syllables with `|`. The first few examples below are ordinary words without breaks.

```text
risk
wish
corn
ex|am|ple
to|morr|ow
yest|er|day
```

- A word without bars counts as one syllable in the file. An unmarked search for a known word uses its stored breaks.
- To correct a split, edit that line in place. The original order breaks ties, so keep the familiar words near the top.
- Built-in syllable marks are estimates. Users can override one in **My dictionary** without changing the public list.
- Keep [CREDITS.txt](CREDITS.txt) with the site. It contains notices for the dictionary, pronunciation data and bundled fonts.

## Check your changes

The tests and optional export use Node.js 20 or newer. They use built-in modules and have no npm dependencies.

```sh
node --test  # Run the tests in the tests folder, including the word-list checks.
```

For a quick check in the browser, try these steps.

1. In **Letters**, enter `fj|fj` with hand matching at 100%. The tile shows `risk` and clicking it copies `ri|sk`.
2. In **Syllables**, enter `f|j|j`. Hand matching accepts `to|morr|ow`. Turn off the hand and finger rules to search by syllable count alone.
3. Enable **Avoid same-finger repeats**. The double R in `tomorrow` excludes it at every strength, including 0%.
4. Add a custom entry and a favorite. Export a backup and import it again. Both should still appear once.

## Publish with GitHub Pages

Upload the **contents of this folder** to the root of the publishing branch. Keep `index.html` next to `css/`, `js/`, `data/`, `fonts/` and `CREDITS.txt`. The included `.nojekyll` file lets GitHub Pages serve the static files directly.

In the repository, open **Settings → Pages**. Choose **Deploy from a branch**, select `main` and `/(root)`, then save. No bundling is needed. See [GitHub’s publishing guide](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

Favorites and custom words stay in each visitor’s browser. Moving to a new site address or browser creates a separate storage area. Use **Export backup** before the move and **Import backup** afterward. Keep personal backups out of the public repository.

## Make a single offline file

```sh
node tools/build-offline.js  # Write build/word-finder.html for offline sharing. (opt.)
```

The [export tool](tools/build-offline.js) embeds the local styles, fonts, dictionary, credits and JavaScript. It supports this project’s static relative imports. Edit the source files and rerun the command whenever you want a fresh copy. The output is ignored by Git and includes no personal lists.
