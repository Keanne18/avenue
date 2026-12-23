/* Little animated scenes for NSW public holidays, shown inside the calendar's day cell.
   Small inline SVGs moved only with CSS transforms/opacity (cheap on phones and iPads),
   and they stand still when the device asks for reduced motion. */

const S = (cls: string, body: string): string =>
  `<div class="hs hs-${cls}" aria-hidden="true"><svg viewBox="0 0 80 56" focusable="false">${body}</svg></div>`;

const snow = [8, 22, 38, 54, 70].map((x, i) => `<circle class="hs-snow" style="--d:${i * 0.7}s" cx="${x}" cy="4" r="1.4" fill="#fff"/>`).join('');

const SCENES: Record<string, string> = {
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
  const k = n.includes('christmas') ? 'xmas' : n.includes('boxing') ? 'boxing' : n.includes('new year') ? 'newyear'
    : n.includes('australia') ? 'ausday' : n.includes('good friday') ? 'goodfri' : n.includes('easter') ? 'easter'
    : n.includes('anzac') ? 'anzac' : n.includes('king') || n.includes('queen') ? 'king' : n.includes('bank') ? 'bank'
    : n.includes('labour') ? 'labour' : 'other';
  return SCENES[k];
}
