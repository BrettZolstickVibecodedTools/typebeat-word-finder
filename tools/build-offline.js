// Optional standalone export. The website itself runs directly from the source files.
import { pathToFileURL } from 'node:url';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const dataURL = (type, data) => `data:${type};base64,${Buffer.from(data).toString('base64')}`;
const cache = new Map();

// Preserve native module scope and shared imports with data URLs. The app uses
// static relative imports and an acyclic module graph, so no package install is needed.
function embedModule(url, ancestors = []) {
  if (cache.has(url.href)) return cache.get(url.href);
  if (ancestors.includes(url.href)) throw new Error('Circular import in ' + url.pathname);
  const source = readFileSync(url, 'utf8').replace(
    /(\bfrom\s+)(['"])(\.\.?\/[^'"]+)\2/g,
    (_, prefix, quote, specifier) => {
      const child = new URL(specifier, url);
      return prefix + quote + embedModule(child, [...ancestors, url.href]) + quote;
    },
  );
  const result = dataURL('text/javascript', source);
  cache.set(url.href, result);
  return result;
}

function embedStyles(path) {
  const url = new URL(path, root);
  const css = readFileSync(url, 'utf8').replace(/url\(['"]?([^'")]+\.woff)['"]?\)/g, (_, file) => {
    const font = readFileSync(new URL(file, url));
    return `url('${dataURL('font/woff', font)}')`;
  });
  return `<style>\n${css}\n</style>`;
}

function escapeText(text) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

export function buildOffline() {
  const words = read('data/words.txt');
  const ratings = read('data/ratings.txt');
  if (words.includes('<') || ratings.includes('<')) throw new Error('Unexpected markup in the dictionary.');
  const credits = escapeText(read('CREDITS.txt'));
  return read('index.html')
    .replace(/  <link rel="preload" [^>]+>\n/g, '') // No network requests in the standalone build.
    .replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, path) => embedStyles(path))
    .replace(/<pre id="credits">.*?<\/pre>/s, () => `<pre id="credits">${credits}</pre>`)
    .replace(/<script type="module" src="([^"]+)"><\/script>/, (_, path) =>
      `<script type="module" src="${embedModule(new URL(path, root))}"></script>`)
    .replace('</body>', () => `<script id="embeddedWords" type="text/plain">${words}</script>
<script id="embeddedRatings" type="text/plain">${ratings}</script>
</body>`);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  mkdirSync(new URL('build/', root), { recursive: true });
  writeFileSync(new URL('build/word-finder.html', root), buildOffline());
  console.log('Wrote build/word-finder.html');
}
