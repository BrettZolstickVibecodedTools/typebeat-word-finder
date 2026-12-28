export const names = ['Sixteenth', 'Eighth', 'Dotted eighth', 'Quarter', 'Dotted quarter', 'Half', 'Dotted half', 'Whole'];


// Draw the rhythm on one pitch. SVG avoids relying on a music font being installed.
export function noteSymbol(ticks, rest = false) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 30 44');
  svg.setAttribute('aria-hidden', 'true');
  const hollow = ticks >= 8;
  const head = ticks === 16 ? 7 : 5;
  let paths = `<ellipse cx="10" cy="34" rx="${head}" ry="3.6" transform="rotate(-20 10 34)"
    fill="${hollow ? 'none' : 'currentColor'}" stroke="currentColor" stroke-width="2"/>`;
  if (ticks < 16) paths += '<path stroke="currentColor" stroke-width="2" d="M15 33V6"/>';
  const flag = '<path fill="currentColor" d="M14 6c2 8 15 8 8 21 3-10-6-10-8-13z"/>';
  if (ticks < 4) paths += flag;
  if (ticks === 1) paths += '<g transform="translate(0 7)">' + flag + '</g>';
  if ([3, 6, 12].includes(ticks)) paths += '<circle fill="currentColor" cx="23" cy="30" r="2"/>';
  if (rest) {
    const dot = [3, 6, 12].includes(ticks) ? '<circle cx="22" cy="30" r="2"/>' : '';
    if (ticks >= 8) paths = '<rect x="4" y="' + (ticks === 16 ? 26 : 30) + '" width="13" height="4"/>';
    else if (ticks >= 4) paths = '<path d="M7 14l9 9-5 6 6 8c-8-4-10 0-6 6-10-6-6-12 1-10l-6-6 5-6z"/>';
    else paths = '<path stroke="currentColor" stroke-width="2" fill="none" d="M5 24q7 6 12 0l-7 18"/><circle cx="6" cy="24" r="3"/>' +
      (ticks === 1 ? '<circle cx="4" cy="32" r="3"/><path fill="none" stroke="currentColor" stroke-width="2" d="M4 32q4 5 10 0"/>' : '');
    paths = '<g fill="currentColor">' + paths + dot + '</g>';
  }
  svg.innerHTML = paths;
  return svg;
}
