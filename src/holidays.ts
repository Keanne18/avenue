/* Little animated scenes for NSW public holidays, shown inside the calendar's day cell.
   Small inline SVGs moved only with CSS transforms/opacity (cheap on phones and iPads),
   and they stand still when the device asks for reduced motion. */

const S = (cls: string, body: string): string =>
  `<div class="hs hs-${cls}" aria-hidden="true"><svg viewBox="0 0 80 56" focusable="false">${body}</svg></div>`;

const snow = [8, 22, 38, 54, 70].map((x, i) => `<circle class="hs-snow" style="--d:${i * 0.7}s" cx="${x}" cy="4" r="1.4" fill="#fff"/>`).join('');

/** A little heart path centred on (x, y), about 2*s wide. */
const heart = (x: number, y: number, s: number): string =>
  `M${x} ${y + s * .9} C${x - s * 1.1} ${y + s * .2} ${x - s * .6} ${y - s * .7} ${x} ${y - s * .15} C${x + s * .6} ${y - s * .7} ${x + s * 1.1} ${y + s * .2} ${x} ${y + s * .9}Z`;

/* ---------- fun days that aren't public holidays (they show a scene, never "public holiday") ---------- */
/** Same date every year: "MM-DD" → name. */
const CELEB_FIXED: Record<string, string> = {
  '02-14': 'Valentine’s Day', '03-17': 'St Patrick’s Day', '03-21': 'Harmony Day', '04-29': 'International Dance Day',
  '10-31': 'Halloween', '12-24': 'Christmas Eve', '12-31': 'New Year’s Eve',
};
/** Lunar New Year moves each year. */
const LUNAR: Record<string, string> = { '2026-02-17': 'Lunar New Year', '2027-02-06': 'Lunar New Year', '2028-01-26': 'Lunar New Year', '2029-02-13': 'Lunar New Year', '2030-02-03': 'Lunar New Year' };
const p2 = (n: number): string => String(n).padStart(2, '0');
/** The nth (1-based) given weekday (0 = Sun) of a month, or the last one when n = -1, as YYYY-MM-DD. */
function nthDay(y: number, m: number, wd: number, n: number): string {
  if (n > 0) { const first = new Date(y, m - 1, 1).getDay(); return `${y}-${p2(m)}-${p2(1 + ((wd - first + 7) % 7) + (n - 1) * 7)}`; }
  const lastD = new Date(y, m, 0), back = (lastD.getDay() - wd + 7) % 7;
  return `${y}-${p2(m)}-${p2(lastD.getDate() - back)}`;
}
/** Days that fall on "the 2nd Sunday of May" and so on. */
function movable(y: number): Record<string, string> {
  return {
    [nthDay(y, 5, 0, 2)]: 'Mother’s Day',
    [nthDay(y, 9, 0, 1)]: 'Father’s Day',
    [nthDay(y, 9, 4, 2)]: 'R U OK? Day',
    [nthDay(y, 10, 5, -1)]: 'World Teachers’ Day',
    [nthDay(y, 11, 2, 1)]: 'Melbourne Cup Day',
  };
}
const movCache: Record<number, Record<string, string>> = {};
/** The fun day on this date ('' if none). */
export function celebOf(ymd: string): string {
  const y = +ymd.slice(0, 4);
  return LUNAR[ymd] || (movCache[y] ??= movable(y))[ymd] || CELEB_FIXED[ymd.slice(5)] || '';
}
/** An emoji for the day list. */
export function celebIcon(name: string): string {
  const n = name.toLowerCase();
  return n.includes('valentine') ? '💘' : n.includes('lunar') ? '🏮' : n.includes('patrick') ? '☘️' : n.includes('harmony') ? '🧡'
    : n.includes('dance') ? '🩰' : n.includes('mother') ? '💐' : n.includes('father') ? '👔' : n.includes('r u ok') ? '💛'
    : n.includes('teacher') ? '🍎' : n.includes('halloween') ? '🎃' : n.includes('cup') ? '🏆' : n.includes('eve') && n.includes('christmas') ? '🎄'
    : n.includes('new year') ? '🎆' : '🎉';
}
const flower = (x: number, y: number, c: string): string =>
  [0, 72, 144, 216, 288].map(a => `<circle cx="${(x + Math.cos(a * Math.PI / 180) * 2.8).toFixed(1)}" cy="${(y + Math.sin(a * Math.PI / 180) * 2.8).toFixed(1)}" r="2.4" fill="${c}"/>`).join('') + `<circle cx="${x}" cy="${y}" r="1.7" fill="#F6D365"/>`;
const note = (x: number, y: number, c: string, d: number): string =>
  `<g class="hs-float" style="--d:${d}s"><ellipse cx="${x}" cy="${y}" rx="2.2" ry="1.6" fill="${c}" transform="rotate(-20 ${x} ${y})"/><path d="M${x + 2} ${y} v-8 q3 1 4 4" stroke="${c}" stroke-width="1.2" fill="none" stroke-linecap="round"/></g>`;
const burst = (x: number, y: number, c: string, d: number, r = 10): string =>
  `<g class="hs-burst" style="--d:${d}s;transform-origin:${x}px ${y}px">${Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4;
    return `<path d="M${(x + Math.cos(a) * r * .4).toFixed(1)} ${(y + Math.sin(a) * r * .4).toFixed(1)} L${(x + Math.cos(a) * r).toFixed(1)} ${(y + Math.sin(a) * r).toFixed(1)}" stroke="${c}" stroke-width="1.6" stroke-linecap="round"/>`;
  }).join('')}<circle cx="${x}" cy="${y}" r="1.4" fill="${c}"/></g>`;
const spark = (x: number, y: number, c: string, cls = ''): string =>
  `<path class="hs-twk ${cls}" d="M${x} ${y - 3} l.9 2.1 l2.1 .9 l-2.1 .9 l-.9 2.1 l-.9 -2.1 l-2.1 -.9 l2.1 -.9z" fill="${c}"/>`;

const SCENES: Record<string, string> = {
  // Lunar New Year: red lanterns swaying, gold sparkles
  lunar: S('lunar', `
   <g class="hs-lant"><path d="M54 0 v19" stroke="#B8243A" stroke-width="1"/>
    <rect x="48" y="18" width="12" height="3" rx="1" fill="#E0B14C"/><ellipse cx="54" cy="30" rx="12" ry="9.5" fill="#E0344B"/>
    <ellipse cx="54" cy="30" rx="5.5" ry="9.5" fill="none" stroke="#B8243A" stroke-width="1"/><path d="M42.5 30 h23" stroke="#B8243A" stroke-width=".8"/>
    <rect x="48" y="39" width="12" height="3" rx="1" fill="#E0B14C"/><path d="M52 42 v7 M54 42 v8 M56 42 v7" stroke="#E0B14C" stroke-width="1" stroke-linecap="round"/></g>
   <g class="hs-lant b"><path d="M72 0 v13" stroke="#B8243A" stroke-width=".8"/>
    <rect x="68" y="12" width="8" height="2" rx="1" fill="#E0B14C"/><ellipse cx="72" cy="20" rx="7.5" ry="6" fill="#E0344B"/>
    <rect x="68" y="25.5" width="8" height="2" rx="1" fill="#E0B14C"/><path d="M72 27.5 v5" stroke="#E0B14C" stroke-width="1"/></g>
   ${spark(34, 38, '#F6D365')}${spark(70, 44, '#F6D365', 'b')}${spark(40, 14, '#F6D365', 'c')}`),
  // St Patrick's Day: a tipping leprechaun hat and twirling shamrocks
  stpat: S('stpat', `
   <g class="hs-tilt" style="transform-origin:52px 46px">
    <ellipse cx="52" cy="45" rx="17" ry="3.6" fill="#2E8B57"/><path d="M41 45 L43.5 25 H60.5 L63 45Z" fill="#3CA66B"/>
    <rect x="42.3" y="37" width="19.4" height="4" fill="#1d1d1d"/><rect x="48.5" y="36.2" width="7" height="5.6" rx="1" fill="none" stroke="#F6D365" stroke-width="1.3"/></g>
   ${[[20, 36, 0], [71, 19, 1.2]].map(([x, y, d]) => `<g class="hs-spin" style="--d:${d}s">${[0, 120, 240].map(a => `<path d="${heart(x, y - 4, 3.4)}" fill="#3CA66B" transform="rotate(${a} ${x} ${y})"/>`).join('')}<path d="M${x} ${y} q1 4 3 6" stroke="#2E8B57" stroke-width="1.1" fill="none"/></g>`).join('')}
   ${spark(30, 14, '#F6D365')}`),
  // Harmony Day: three little friends holding hands, orange heart
  harmony: S('harmony', `
   <path d="M41 38 H67" stroke="#E9822B" stroke-width="1.6" stroke-linecap="round"/>
   ${[[40, '#F7941D', 0], [54, '#FFB85C', .25], [68, '#E9822B', .5]].map(([x, c, d]) => `<g class="hs-jump" style="--d:${d}s"><circle cx="${x}" cy="30" r="3.6" fill="${c}"/><rect x="${+x - 3.6}" y="34.5" width="7.2" height="11" rx="3.2" fill="${c}"/><path d="M${+x - 2} 45 v4 M${+x + 2} 45 v4" stroke="${c}" stroke-width="1.8" stroke-linecap="round"/></g>`).join('')}
   <path class="hs-beat" d="${heart(54, 17, 3.6)}" fill="#F7941D"/>`),
  // International Dance Day: a little ballerina twirling, music notes floating
  dance: S('dance', `
   ${note(26, 30, '#E0479E', 0)}${note(38, 18, '#8A6FB0', 1.1)}${note(74, 22, '#E0479E', 2.1)}
   <ellipse class="hs-shadow" cx="56" cy="48.5" rx="7" ry="1.4" fill="#000" opacity=".1"/>
   <g class="hs-twirl">
    <path d="M53.2 22 Q47.5 14.5 54 10.2 M58.8 22 Q64.5 14.5 58 10.2" stroke="#F6C9A8" stroke-width="1.5" fill="none" stroke-linecap="round"/>
    <circle cx="56" cy="17.2" r="3.3" fill="#F6C9A8"/><circle cx="56" cy="13.2" r="1.7" fill="#6B4423"/><path d="M52.8 16.6 q3.2 -3.6 6.4 0" fill="#6B4423"/>
    <path d="M53.6 21 h4.8 l-.6 7.4 h-3.6z" fill="#E0479E"/>
    <ellipse cx="56" cy="29.2" rx="11.5" ry="3.2" fill="#F7B7CF"/><ellipse cx="56" cy="28.6" rx="8.5" ry="2.2" fill="#F48FB1"/>
    <path d="M55 31 V46.5" stroke="#F6C9A8" stroke-width="1.7" stroke-linecap="round"/><path d="M57.2 31 L61.5 37.5 L56.4 40" stroke="#F6C9A8" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M54.2 45.5 h1.8 v2.2 h-1.8z" fill="#E0479E"/></g>
   ${spark(42, 40, '#F7B7CF')}${spark(70, 40, '#F7B7CF', 'b')}`),
  // Mother's Day: a bouquet with a floating heart
  mothers: S('mothers', `
   <g class="hs-sway" style="transform-origin:52px 52px">
    <path d="M52 40 L46 24 M52 40 L52 21 M52 40 L59 25" stroke="#4E9A5B" stroke-width="1.4"/>
    ${flower(46, 23, '#F48FB1')}${flower(52, 19, '#E0479E')}${flower(59, 24, '#B39DDB')}
    <path d="M43 37 H61 L55 53 H49Z" fill="#F7A1C0"/><path d="M49 40 q3 3 6 0 q-3 -1 -6 0z" fill="#E0479E"/></g>
   <path class="hs-float" style="--d:.4s" d="${heart(70, 22, 2.6)}" fill="#E0479E"/><path class="hs-float" style="--d:1.9s" d="${heart(32, 28, 2)}" fill="#F48FB1"/>`),
  // Father's Day: a swinging tie and a steaming "DAD" mug
  fathers: S('fathers', `
   <path class="hs-steam" d="M54 26 q-3 -4 0 -8 q3 -4 0 -8" stroke="#B8C4CE" stroke-width="1.6" fill="none" stroke-linecap="round"/>
   <path class="hs-steam b" d="M61 26 q-3 -4 0 -8 q3 -4 0 -8" stroke="#B8C4CE" stroke-width="1.6" fill="none" stroke-linecap="round"/>
   <rect x="49" y="29" width="18" height="19" rx="3" fill="#1A86C0"/><path d="M67 33 q7 0 7 6 q0 6 -7 6" stroke="#1A86C0" stroke-width="2.4" fill="none"/>
   <text x="58" y="41.5" text-anchor="middle" font-size="6" font-weight="700" fill="#fff" font-family="system-ui,sans-serif">DAD</text>
   <g class="hs-sway" style="transform-origin:30px 18px"><path d="M27 18 h6 l-1.5 4 h-3z" fill="#2B3A67"/><path d="M28.5 22 h3 l3.5 18 l-5 6 l-5 -6z" fill="#3B5998"/>
    <path d="M27.6 27 l6 -2 M26.8 32 l7.8 -2.6 M26.4 37 l8.6 -2.8" stroke="#F6D365" stroke-width="1"/></g>`),
  // R U OK? Day: a friendly yellow speech bubble
  ruok: S('ruok', `
   <g class="hs-bob"><rect x="30" y="16" width="40" height="21" rx="9" fill="#FFD400"/><path d="M40 36 l-4 8 l10 -7z" fill="#FFD400"/>
    <text x="50" y="30" text-anchor="middle" font-size="8.5" font-weight="800" fill="#1d1d1d" font-family="system-ui,sans-serif">R U OK?</text></g>
   <path class="hs-beat" d="${heart(70, 44, 3.4)}" fill="#FFB800"/>${spark(24, 22, '#FFD400')}`),
  // World Teachers' Day: a shiny apple on a stack of books
  teachers: S('teachers', `
   <rect x="38" y="44" width="30" height="5" rx="1.2" fill="#3E9A8F"/><rect x="40" y="39" width="27" height="5" rx="1.2" fill="#8A6FB0"/>
   <path d="M41 41.5 h20 M42 46.5 h22" stroke="#fff" stroke-width=".6" opacity=".7"/>
   <g class="hs-bob"><path d="M53 22 q-9 -4 -11 5 q-1 9 7 11 q2 -1 4 0 q8 -2 7 -11 q-2 -9 -7 -5z" fill="#E0344B"/>
    <path d="M53 22 q0 -4 2 -6" stroke="#6B4423" stroke-width="1.3" fill="none"/><path d="M55 18 q5 -3 8 0 q-4 3 -8 0z" fill="#4E9A5B"/>
    <ellipse cx="47.5" cy="27" rx="1.6" ry="2.8" fill="#fff" opacity=".55"/></g>
   ${spark(30, 26, '#F6D365')}${spark(72, 28, '#F6D365', 'b')}`),
  // Halloween: a glowing pumpkin and a flapping bat
  halloween: S('halloween', `
   <g class="hs-fly"><g class="hs-flap"><path d="M26 16 q-6 -6 -13 -1 q4 1 4 5 q3 -3 9 -2z M28 16 q6 -6 13 -1 q-4 1 -4 5 q-3 -3 -9 -2z" fill="#3a2a4a"/></g>
    <ellipse cx="27" cy="17" rx="2.6" ry="3.4" fill="#3a2a4a"/><circle cx="26" cy="16.4" r=".55" fill="#FFD84D"/><circle cx="28" cy="16.4" r=".55" fill="#FFD84D"/></g>
   <path d="M53 29 q1 -5 4 -6" stroke="#4E7A3A" stroke-width="2.2" fill="none" stroke-linecap="round"/>
   <ellipse cx="45" cy="40" rx="8" ry="10" fill="#E9822B"/><ellipse cx="61" cy="40" rx="8" ry="10" fill="#E9822B"/><ellipse cx="53" cy="40" rx="9" ry="11" fill="#F28C28"/>
   <g class="hs-glow"><path d="M46 36 l3 -4 l3 4z M54 36 l3 -4 l3 4z" fill="#FFD84D"/><path d="M45 43 l3 3 l2.5 -2 l2.5 2 l2.5 -2 l2.5 2 l3 -3 q-8 5 -16 0z" fill="#FFD84D"/></g>`),
  // Melbourne Cup Day: a gold cup with sparkles and a spinning horseshoe
  cup: S('cup', `
   <path d="M43 18 h20 q0 14 -10 16 q-10 -2 -10 -16z" fill="#E0B14C"/><path d="M43 21 q-6 0 -5 5 q1 4 6 4 M63 21 q6 0 5 5 q-1 4 -6 4" stroke="#E0B14C" stroke-width="1.8" fill="none"/>
   <rect x="51" y="34" width="4" height="7" fill="#C9973A"/><rect x="45" y="41" width="16" height="4" rx="1" fill="#C9973A"/><rect x="43" y="45" width="20" height="4" rx="1" fill="#8A5A3C"/>
   <ellipse cx="48" cy="23" rx="1.4" ry="3" fill="#fff" opacity=".5"/>
   <g class="hs-spin"><path d="M24 30 a6 6 0 1 1 8 0" stroke="#9AA5B1" stroke-width="2.4" fill="none" stroke-linecap="round"/></g>
   ${spark(40, 12, '#F6D365')}${spark(68, 14, '#F6D365', 'b')}${spark(70, 38, '#F6D365', 'c')}`),
  // Christmas Eve: a tree with twinkling lights and a present
  xmaseve: S('xmaseve', `
   <path d="M52 10 L62 24 H42Z M52 18 L65 34 H39Z M52 27 L68 45 H36Z" fill="#3E8E5A"/><rect x="49" y="45" width="6" height="5" fill="#8A5A3C"/>
   ${[[48, 22, '#F6D365', ''], [56, 29, '#E0479E', 'b'], [46, 33, '#1A9FDB', 'c'], [58, 39, '#F6D365', ''], [44, 41, '#E0479E', 'b'], [53, 36, '#fff', 'c']]
     .map(([x, y, c, k]) => `<circle class="hs-twk ${k}" cx="${x}" cy="${y}" r="1.4" fill="${c}"/>`).join('')}
   <path class="hs-twk" d="M52 5 l1.4 3 l3.2 .4 l-2.4 2.2 l.7 3.2 l-2.9 -1.6 l-2.9 1.6 l.7 -3.2 l-2.4 -2.2 l3.2 -.4z" fill="#F6D365"/>
   <rect x="66" y="40" width="10" height="10" rx="1" fill="#E0344B"/><path d="M71 40 v10 M66 44 h10" stroke="#F6D365" stroke-width="1.4"/>`),
  // New Year's Eve in Sydney: the Harbour Bridge with fireworks overhead
  nye: S('nye', `
   ${burst(30, 14, '#F6D365', 0)}${burst(52, 10, '#E0479E', .7)}${burst(70, 18, '#5FC9BB', 1.4)}${burst(42, 24, '#1A9FDB', 2, 7)}
   <path d="M8 46 Q38 16 68 46" stroke="#6B7C93" stroke-width="2.4" fill="none"/><path d="M14 46 Q38 24 62 46" stroke="#6B7C93" stroke-width="1.2" fill="none"/>
   ${[20, 26, 32, 38, 44, 50, 56].map(x => `<path d="M${x} ${x < 38 ? 46 - (x - 8) * .75 : 46 - (68 - x) * .75} V42" stroke="#6B7C93" stroke-width=".8"/>`).join('')}
   <path d="M2 42 H76" stroke="#6B7C93" stroke-width="1.6"/><rect x="4" y="36" width="5" height="12" fill="#8D99AE"/><rect x="67" y="36" width="5" height="12" fill="#8D99AE"/>
   <path d="M0 50 q10 -2 20 0 t20 0 t20 0 t20 0" stroke="#1A9FDB" stroke-width="1.2" fill="none" opacity=".6"/>`),
  // Valentine's Day: a love letter, a cute beating heart and little hearts floating up
  valentine: S('valentine', `
   ${[[20, 22, 2.6, '#F7A1C0', 0], [40, 18, 2, '#FF7AA2', 1.1], [70, 20, 2.4, '#F7A1C0', 2.2], [30, 12, 1.6, '#FF7AA2', 1.7]]
     .map(([x, y, s, c, d]) => `<path class="hs-float" style="--d:${d}s" d="${heart(+x, +y, +s)}" fill="${c}"/>`).join('')}
   <g class="hs-env">
    <rect x="5" y="34" width="24" height="16" rx="2.5" fill="#fff" stroke="#F3A5C6" stroke-width="1.2"/>
    <path d="M5.6 35 L17 43.5 L28.4 35" fill="none" stroke="#F3A5C6" stroke-width="1.2" stroke-linejoin="round"/>
    <path d="${heart(17, 43, 2.6)}" fill="#E8446E"/>
   </g>
   <g class="hs-beat">
    <path d="M53 47 C41 38 37 31 41 25 C44 20.5 50 21 53 26 C56 21 62 20.5 65 25 C69 31 65 38 53 47Z" fill="#F2557E"/>
    <ellipse cx="45.5" cy="26.5" rx="2.2" ry="1.3" fill="#fff" opacity=".6" transform="rotate(-30 45.5 26.5)"/>
    <ellipse cx="46.5" cy="34" rx="2.2" ry="1.3" fill="#FF9BB8"/><ellipse cx="59.5" cy="34" rx="2.2" ry="1.3" fill="#FF9BB8"/>
    <circle cx="48.8" cy="31" r="1.5" fill="#3a1a26"/><circle cx="57.2" cy="31" r="1.5" fill="#3a1a26"/>
    <circle cx="49.3" cy="30.4" r=".5" fill="#fff"/><circle cx="57.7" cy="30.4" r=".5" fill="#fff"/>
    <path d="M50.6 34.6 q2.4 2.6 4.8 0" stroke="#3a1a26" stroke-width="1.1" stroke-linecap="round" fill="none"/>
   </g>
   <path class="hs-twk" d="M72 36 l1 2.4 l2.4 1 l-2.4 1 l-1 2.4 l-1 -2.4 l-2.4 -1 l2.4 -1z" fill="#FFC6DA"/>
   <path class="hs-twk b" d="M35 30 l.8 1.8 l1.8 .8 l-1.8 .8 l-.8 1.8 l-.8 -1.8 l-1.8 -.8 l1.8 -.8z" fill="#FFC6DA"/>`),
  // Santa waving from his sleigh, pulled by a reindeer, with falling snow
  xmas: S('xmas', `${snow}
   <g class="hs-fly">
    <g class="hs-deer">
     <path d="M72 26 l-1 -7 M71 21 l-3 -3 M72.5 20 l3 -4" stroke="#8A5A3C" stroke-width="1.4" stroke-linecap="round" fill="none"/>
     <path class="hs-legs" d="M56 37 v5 M59 38 v5 M64 38 v5 M67 37 v5" stroke="#8A5A3C" stroke-width="1.6" stroke-linecap="round"/>
     <ellipse cx="62" cy="34" rx="8" ry="4.5" fill="#B07A52"/>
     <path d="M66 32 l4 -3" stroke="#B07A52" stroke-width="4" stroke-linecap="round"/>
     <circle cx="72" cy="27" r="3.6" fill="#B07A52"/><circle cx="75.4" cy="28" r="1.5" fill="#E8344E"/>
     <circle cx="72.6" cy="26" r=".7" fill="#2b1d14"/><circle cx="54" cy="33" r="1.6" fill="#fff"/>
    </g>
    <path d="M40 34 Q52 30 69 29" stroke="#C9A14A" stroke-width=".9" fill="none"/>
    <path d="M10 33 h28 q4 0 4 4 v3 q0 4 -4 4 h-24 q-6 0 -6 -6 z" fill="#E0344B"/>
    <path d="M8 47 h30 q5 0 6 -4" stroke="#E0B14C" stroke-width="1.8" stroke-linecap="round" fill="none"/>
    <rect x="12" y="35" width="10" height="7" rx="2" fill="#5FA8A0"/><rect x="16.2" y="35" width="1.6" height="7" fill="#F6D365"/>
    <circle cx="30" cy="27" r="6" fill="#E0344B"/>
    <circle cx="30" cy="20" r="4.2" fill="#F6C9A8"/>
    <path d="M26 21 q4 7 8 0 q-1 4 -4 5 q-3 -1 -4 -5z" fill="#fff"/>
    <path d="M25.8 18.5 q4 -9 9 -1 z" fill="#E0344B"/><circle cx="35.5" cy="17.5" r="1.5" fill="#fff"/>
    <rect x="25.6" y="18" width="9" height="2" rx="1" fill="#fff"/>
    <circle cx="28.6" cy="20.3" r=".6" fill="#2b1d14"/><circle cx="31.4" cy="20.3" r=".6" fill="#2b1d14"/>
    <g class="hs-wave"><path d="M35 25 l5 -6" stroke="#E0344B" stroke-width="3" stroke-linecap="round"/><circle cx="40.5" cy="18.5" r="1.9" fill="#fff"/></g>
   </g>`),
  // Boxing Day: the Sydney to Hobart yacht race, the Boxing Day Test and the sales
  boxing: S('boxing', `
   <g class="hs-ball2"><circle cx="34" cy="14" r="3.2" fill="#C8102E"/><path d="M31.6 12.2 q2.4 1.8 4.8 0 M31.6 15.8 q2.4 -1.8 4.8 0" stroke="#fff" stroke-width=".7" fill="none"/></g>
   <g class="hs-bat"><rect x="44" y="6" width="3.4" height="17" rx="1.6" fill="#E6C08A" transform="rotate(35 45.7 14.5)"/><rect x="41" y="3" width="1.8" height="6" rx=".9" fill="#7A4A26" transform="rotate(35 45.7 14.5)"/></g>
   <g class="hs-boat">
    <path d="M6 41 h26 l-4 6 h-18 z" fill="#1A3A5C"/><path d="M19 41 V14" stroke="#7A4A26" stroke-width="1.4"/>
    <path d="M20 15 L31 39 H20 Z" fill="#fff" stroke="#DADDE3" stroke-width=".6"/><path d="M18 18 L9 39 H18 Z" fill="#E0479E"/>
    <path d="M19 14 l5 1.6 l-5 1.6 z" fill="#1A9FDB"/>
   </g>
   <g class="hs-waves"><path d="M-20 46 q5 -3 10 0 t10 0 t10 0 t10 0 t10 0 t10 0 t10 0 t10 0 t10 0 t10 0 v12 h-100 z" fill="#8FCBEF"/>
    <path d="M-25 50 q5 -3 10 0 t10 0 t10 0 t10 0 t10 0 t10 0 t10 0 t10 0 t10 0 t10 0 v10 h-100 z" fill="#5FB4E6"/></g>
   <g class="hs-bag"><path d="M50 30 q0 -8 6 -8 q6 0 6 8" stroke="#A98BC5" stroke-width="1.6" fill="none"/>
    <path d="M46 29 h20 l-2 17 h-16 z" fill="#E0479E"/><path d="M49 33 h14" stroke="#fff" stroke-width="1" opacity=".5"/>
    <g class="hs-tag" style="transform-origin:64px 30px"><path d="M64 30 l5 6" stroke="#B07A52" stroke-width=".8"/><rect x="63" y="35" width="13" height="7" rx="1.5" fill="#F6C443" transform="rotate(12 69.5 38.5)"/>
     <text x="64.6" y="40.7" font-size="4.2" font-weight="800" fill="#7A3A10" font-family="Outfit,sans-serif" transform="rotate(12 69.5 38.5)">SALE</text></g></g>`),
  // fireworks
  newyear: S('newyear', [[20, 18, '#F6D365', 0], [52, 14, '#E0479E', 0.6], [66, 30, '#1A9FDB', 1.2], [36, 32, '#5FC9BB', 1.8]].map(([x, y, c, d]) => `
   <g class="hs-burst" style="--d:${d}s;transform-origin:${x}px ${y}px">${Array.from({ length: 8 }, (_, i) => {
     const a = (i * Math.PI) / 4, x1 = +x + Math.cos(a) * 4, y1 = +y + Math.sin(a) * 4, x2 = +x + Math.cos(a) * 10, y2 = +y + Math.sin(a) * 10;
     return `<path d="M${x1.toFixed(1)} ${y1.toFixed(1)} L${x2.toFixed(1)} ${y2.toFixed(1)}" stroke="${c}" stroke-width="1.8" stroke-linecap="round"/>`;
   }).join('')}<circle cx="${x}" cy="${y}" r="1.6" fill="${c}"/></g>`).join('')
   + `<path class="hs-twk" d="M10 44 l1.5 -4 1.5 4 -4 -2.5 h5z" fill="#F6D365"/><path class="hs-twk b" d="M70 48 l1.2 -3 1.2 3 -3 -2 h3.6z" fill="#fff"/>`),
  // smiling sun in sunglasses and a bouncing beach ball
  ausday: S('ausday', `
   <g class="hs-rays" style="transform-origin:24px 24px">${Array.from({ length: 10 }, (_, i) => `<rect x="23" y="5" width="2.4" height="6" rx="1.2" fill="#F6B73C" transform="rotate(${i * 36} 24 24)"/>`).join('')}</g>
   <circle cx="24" cy="24" r="10" fill="#FFD25E"/>
   <path d="M15.5 21.5 h17" stroke="#2b1d14" stroke-width="1.2"/><rect x="16" y="21" width="6.5" height="4.6" rx="2.2" fill="#2b1d14"/><rect x="25.5" y="21" width="6.5" height="4.6" rx="2.2" fill="#2b1d14"/>
   <path d="M20 29 q4 3.4 8 0" stroke="#C2702A" stroke-width="1.4" stroke-linecap="round" fill="none"/>
   <g class="hs-ball"><circle cx="60" cy="40" r="8" fill="#fff"/><path d="M60 32 a8 8 0 0 1 7 4 l-7 4z" fill="#E0479E"/><path d="M53 36 a8 8 0 0 1 7 -4 v8z" fill="#1A9FDB"/><path d="M60 48 a8 8 0 0 1 -7 -4 l7 -4z" fill="#F6D365"/><path d="M67 44 a8 8 0 0 1 -7 4 v-8z" fill="#5FC9BB"/></g>
   <ellipse class="hs-shadow" cx="60" cy="52" rx="7" ry="1.6" fill="#000" opacity=".12"/>`),
  // steaming hot cross bun
  goodfri: S('goodfri', `
   <path class="hs-steam" d="M32 18 q-3 -4 0 -8 q3 -4 0 -8" stroke="#C9B8A8" stroke-width="1.6" fill="none" stroke-linecap="round"/>
   <path class="hs-steam b" d="M44 18 q-3 -4 0 -8 q3 -4 0 -8" stroke="#C9B8A8" stroke-width="1.6" fill="none" stroke-linecap="round"/>
   <ellipse cx="38" cy="44" rx="20" ry="5" fill="#F2E3D0"/>
   <path d="M20 40 q0 -18 18 -18 q18 0 18 18 q0 5 -18 5 q-18 0 -18 -5z" fill="#D9934A"/>
   <path d="M24 30 q14 -6 28 0 M38 23 v20" stroke="#FFF4E2" stroke-width="3" stroke-linecap="round" fill="none"/>
   <circle cx="29" cy="37" r="1" fill="#7A4A26"/><circle cx="46" cy="35" r="1" fill="#7A4A26"/><circle cx="33" cy="27" r=".9" fill="#7A4A26"/>`),
  // hopping bunny and wobbling eggs
  easter: S('easter', `
   <ellipse class="hs-shadow2" cx="22" cy="51" rx="9" ry="1.8" fill="#000" opacity=".12"/>
   <g class="hs-hop">
    <ellipse cx="22" cy="40" rx="10" ry="9" fill="#fff" stroke="#E9D8E4" stroke-width=".8"/>
    <circle cx="31" cy="41" r="3" fill="#fff" stroke="#E9D8E4" stroke-width=".8"/>
    <circle cx="20" cy="27" r="7" fill="#fff" stroke="#E9D8E4" stroke-width=".8"/>
    <g class="hs-ear"><ellipse cx="16" cy="15" rx="2.6" ry="7" fill="#fff" stroke="#E9D8E4" stroke-width=".8"/><ellipse cx="16" cy="15.5" rx="1.2" ry="5" fill="#F7B6D2"/></g>
    <ellipse cx="22.5" cy="14" rx="2.6" ry="7" fill="#fff" stroke="#E9D8E4" stroke-width=".8" transform="rotate(12 22.5 14)"/><ellipse cx="22.6" cy="14.6" rx="1.2" ry="5" fill="#F7B6D2" transform="rotate(12 22.6 14.6)"/>
    <circle cx="17.5" cy="26.5" r=".9" fill="#2b1d14"/><circle cx="22.5" cy="26.5" r=".9" fill="#2b1d14"/>
    <path d="M19 29.4 q1 1 2 0" stroke="#E0479E" stroke-width=".9" fill="none" stroke-linecap="round"/><circle cx="20" cy="28.6" r=".8" fill="#F7B6D2"/>
    <circle cx="15.5" cy="29" r="1.4" fill="#F7B6D2" opacity=".6"/><circle cx="24.5" cy="29" r="1.4" fill="#F7B6D2" opacity=".6"/>
   </g>
   ${[[46, '#F7B6D2', '#fff', 0], [58, '#A9D8F5', '#F6D365', 0.4], [70, '#F6D365', '#E0479E', 0.8]].map(([x, c, s, d]) => `
   <g class="hs-egg" style="--d:${d}s;transform-origin:${x}px 52px"><ellipse cx="${x}" cy="44" rx="5.5" ry="7.5" fill="${c}"/>
    <path d="M${+x - 5} 43 q2.5 -2.5 5 0 q2.5 2.5 5 0" stroke="${s}" stroke-width="1.4" fill="none"/><circle cx="${+x - 2}" cy="48" r="1" fill="${s}"/><circle cx="${+x + 2}" cy="48" r="1" fill="${s}"/></g>`).join('')}`),
  // a red poppy, swaying gently (kept calm and respectful)
  anzac: S('anzac', `
   <g class="hs-sway" style="transform-origin:40px 54px">
    <path d="M40 54 q-1 -14 0 -26" stroke="#4E7A4A" stroke-width="1.8" fill="none" stroke-linecap="round"/>
    <path d="M40 44 q-7 -2 -9 -7 q6 0 9 5" fill="#5E8C58"/>
    <g transform="translate(40 22)">${[0, 72, 144, 216, 288].map(a => `<ellipse cx="0" cy="-6.5" rx="6" ry="7" fill="#C8102E" transform="rotate(${a})"/>`).join('')}
     <circle r="3.4" fill="#1f1a17"/><circle r="1.2" fill="#3d3530"/></g>
   </g>`),
  // sparkling crown
  king: S('king', `
   <g class="hs-tilt" style="transform-origin:40px 44px">
    <path d="M24 44 l-3 -18 l10 8 l9 -14 l9 14 l10 -8 l-3 18z" fill="#F6C443" stroke="#D99A1E" stroke-width="1"/>
    <rect x="23" y="42" width="34" height="6" rx="2" fill="#E9A92A"/>
    <circle cx="31" cy="45" r="1.6" fill="#E0479E"/><circle cx="40" cy="45" r="1.8" fill="#1A9FDB"/><circle cx="49" cy="45" r="1.6" fill="#5FC9BB"/>
    <circle cx="21" cy="25" r="1.8" fill="#F6C443"/><circle cx="40" cy="19" r="1.8" fill="#F6C443"/><circle cx="59" cy="25" r="1.8" fill="#F6C443"/>
   </g>
   <path class="hs-twk" d="M14 16 l1.5 -4 1.5 4 -4 -2.5 h5z" fill="#F6D365"/><path class="hs-twk b" d="M64 12 l1.5 -4 1.5 4 -4 -2.5 h5z" fill="#F6D365"/><path class="hs-twk c" d="M68 40 l1.2 -3 1.2 3 -3 -2 h3.6z" fill="#fff"/>`),
  // piggy bank catching a coin
  bank: S('bank', `
   <g class="hs-coin"><circle cx="44" cy="8" r="4.5" fill="#F6C443" stroke="#D99A1E" stroke-width="1"/><path d="M44 5.5 v5" stroke="#D99A1E" stroke-width="1.2"/></g>
   <ellipse cx="40" cy="38" rx="17" ry="12" fill="#F7B6D2"/>
   <circle cx="56" cy="37" r="5" fill="#F39BC2"/><circle cx="54.6" cy="36.4" r=".8" fill="#B4497A"/><circle cx="57.4" cy="36.4" r=".8" fill="#B4497A"/>
   <path d="M44 26 h8" stroke="#B4497A" stroke-width="1.6" stroke-linecap="round"/>
   <path d="M46 28 l3 -7 l3 7z" fill="#F39BC2"/><circle cx="50" cy="32" r="1" fill="#2b1d14"/>
   <path d="M27 48 v4 M35 49 v4 M45 49 v4 M52 48 v4" stroke="#F39BC2" stroke-width="3" stroke-linecap="round"/>
   <path d="M23 36 q-4 -2 -3 2" stroke="#F39BC2" stroke-width="1.6" fill="none" stroke-linecap="round"/>`),
  // deckchair in the sun: a day off
  labour: S('labour', `
   <circle class="hs-pulse" cx="68" cy="11" r="6" fill="#FFD25E"/>
   <path d="M22 52 V20" stroke="#8A6FB0" stroke-width="1.8" stroke-linecap="round"/>
   <path d="M6 22 Q22 4 38 22 Z" fill="#E0479E"/><path d="M17 22 Q22 8 27 22 Z" fill="#fff"/><path d="M6 22 Q10 17 12 22 M32 22 Q34 17 38 22" fill="#fff"/>
   <path d="M44 52 L56 30 M62 52 L50 40" stroke="#B07A52" stroke-width="2" stroke-linecap="round"/>
   <path d="M55 29 L60 31 L64 46 L58 46 Z" fill="#5FC9BB"/><path d="M57.5 30 L61.6 46" stroke="#fff" stroke-width="1.6"/>
   <text class="hs-z" x="64" y="28" font-size="7" font-weight="700" fill="#A98BC5" font-family="Outfit,sans-serif">z</text>
   <text class="hs-z b" x="69" y="22" font-size="9" font-weight="700" fill="#A98BC5" font-family="Outfit,sans-serif">z</text>`),
  // anything else: twinkling stars
  other: S('other', `<path class="hs-twk" d="M30 30 l3 -9 3 9 -8 -5.5 h10z" fill="#F6D365"/><path class="hs-twk b" d="M50 22 l2 -6 2 6 -5.4 -3.6 h6.8z" fill="#E0479E"/><path class="hs-twk c" d="M55 42 l2 -6 2 6 -5.4 -3.6 h6.8z" fill="#1A9FDB"/>`),
};

/** The little scene for a holiday, by its name ('' if none). */
export function holScene(name: string): string {
  const n = name.toLowerCase();
  const k = n.includes('valentine') ? 'valentine' : n.includes('lunar') ? 'lunar' : n.includes('patrick') ? 'stpat'
    : n.includes('harmony') ? 'harmony' : n.includes('dance') ? 'dance' : n.includes('mother') ? 'mothers' : n.includes('father') ? 'fathers'
    : n.includes('r u ok') ? 'ruok' : n.includes('teacher') ? 'teachers' : n.includes('halloween') ? 'halloween' : n.includes('melbourne cup') ? 'cup'
    : n.includes('christmas eve') ? 'xmaseve' : n.includes('new year’s eve') || n.includes("new year's eve") ? 'nye'
    : n.includes('christmas') ? 'xmas' : n.includes('boxing') ? 'boxing' : n.includes('new year') ? 'newyear'
    : n.includes('australia') ? 'ausday' : n.includes('good friday') ? 'goodfri' : n.includes('easter') ? 'easter'
    : n.includes('anzac') ? 'anzac' : n.includes('king') || n.includes('queen') ? 'king' : n.includes('bank') ? 'bank'
    : n.includes('labour') ? 'labour' : 'other';
  return SCENES[k];
}
