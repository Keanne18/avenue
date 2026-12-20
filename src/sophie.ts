/* Chibi Sophie — a small anime / shimeji-style character of Sophie (long wavy hair, a ballet bun on ballet days, dark arched brows, brown eyes,
   warm smile) drawn in SVG with a jointed skeleton. She dances along the bottom of the screen, rests,
   waves on hover/click, can be picked up and dropped anywhere, and dresses for upcoming calendar events.
   One SVG, ~16 transforms per frame, paused when the tab is hidden; ~30 fps on phones. */

export interface SophieContext {
  today: string; // yyyy-mm-dd
  events: { d: string; title: string }[];
  overdue: number;
}

/* ---------------- outfits ---------------- */
export type Outfit = 'classic' | 'santa' | 'stage' | 'ballet' | 'witch' | 'bunny' | 'valentine' | 'aussie' | 'party' | 'photo' | 'hoodie';
interface Look { c: [string, string, string]; top: string; legs: [string, string]; shoe: string; lower: 'pants' | 'dress' | 'tutu'; bare?: boolean; bun?: boolean }
const LOOKS: Record<Outfit, Look> = {
  classic: { c: ['#4A4A53', '#25252C', '#0C0C10'], top: '#F4F1EE', legs: ['#34343C', '#131318'], shoe: '#0B0B0D', lower: 'pants' },
  santa: { c: ['#FF6B77', '#D21F35', '#7E0C1B'], top: '#FFFFFF', legs: ['#3A3A40', '#141418'], shoe: '#151515', lower: 'dress' },
  stage: { c: ['#FF9BE0', '#C24CE0', '#6E26AD'], top: '#FFD6F4', legs: ['#FFE3EC', '#F2B3C7'], shoe: '#F59BC1', lower: 'tutu', bare: true, bun: true },
  ballet: { c: ['#FFD3E6', '#F29BC2', '#C9628F'], top: '#FFE7F1', legs: ['#FFE3EC', '#F2B3C7'], shoe: '#F59BC1', lower: 'tutu', bare: true, bun: true },
  witch: { c: ['#7E4FB8', '#43236E', '#1F0E38'], top: '#F28C28', legs: ['#4B2A73', '#1A0B2E'], shoe: '#111', lower: 'dress' },
  bunny: { c: ['#E6DCFF', '#B5A2F2', '#7E68CC'], top: '#FFFFFF', legs: ['#FFFFFF', '#DCD4F2'], shoe: '#9F8BE8', lower: 'dress' },
  valentine: { c: ['#FF9CCB', '#E8579C', '#A52866'], top: '#FFE1EF', legs: ['#34343C', '#131318'], shoe: '#111', lower: 'pants' },
  aussie: { c: ['#2DBA6A', '#00843D', '#004F24'], top: '#FFCD00', legs: ['#34343C', '#131318'], shoe: '#111', lower: 'pants' },
  party: { c: ['#7FDFFF', '#14B6F8', '#0874A8'], top: '#FFFFFF', legs: ['#34343C', '#131318'], shoe: '#111', lower: 'dress' },
  photo: { c: ['#5C5C68', '#26262D', '#0E0E12'], top: '#26262D', legs: ['#3A3A42', '#18181D'], shoe: '#111', lower: 'dress' },
  hoodie: { c: ['#4A4A54', '#24242B', '#0E0E12'], top: '#24242B', legs: ['#6B6B75', '#3B3B44'], shoe: '#F2F2F2', lower: 'pants' },
};
const THEMES: [RegExp, Outfit, string][] = [
  [/christmas|xmas|santa|carol/i, 'santa', '🎄'],
  [/recital|concert|perform|showcase|eisteddfod|competition|\bcomps?\b|gala|production|\bshow\b|rehearsal/i, 'stage', '🌟'],
  [/halloween|spooky/i, 'witch', '🎃'],
  [/easter/i, 'bunny', '🐰'],
  [/valentine/i, 'valentine', '💕'],
  [/australia day/i, 'aussie', '🇦🇺'],
  [/new year|\bnye\b/i, 'party', '🎉'],
  [/photo|picture day|portrait/i, 'photo', '📸'],
  [/ballet|exam/i, 'ballet', '🩰'],
  [/disco|party|fundraiser|social/i, 'party', '🎉'],
  [/term|welcome back|open day|trial|enrol|workshop|camp/i, 'hoodie', '✨'],
];
const addDays = (s: string, n: number): string => {
  const d = new Date(s + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};
/** What Sophie wears: an event this week, then Christmas / Halloween season, then anything later this month, else her everyday look. */
export function outfitFor(ctx: SophieContext): { o: Outfit; why: string } {
  const t = ctx.today;
  const up = ctx.events.filter(e => e.d >= t && e.d <= addDays(t, 30)).sort((a, b) => (a.d < b.d ? -1 : 1));
  const themed = (until: string): { o: Outfit; why: string } | null => {
    for (const e of up) {
      if (e.d > until) break;
      const th = THEMES.find(([re]) => re.test(e.title));
      if (th) return { o: th[1], why: `Dressed for ${e.title.length > 30 ? e.title.slice(0, 28) + '…' : e.title} ${th[2]}` };
    }
    return null;
  };
  const md = t.slice(5);
  return themed(addDays(t, 7))
    || (md >= '12-01' && md <= '12-26' ? { o: 'santa' as Outfit, why: 'Chrissy’s coming, ya ripper! 🎄' } : null)
    || (t.slice(5, 7) === '10' ? { o: 'witch' as Outfit, why: 'Spooky season! 🎃' } : null)
    || themed(addDays(t, 30))
    || { o: 'classic', why: '' };
}

/* ---------------- drawing ----------------
   Chibi proportions: head ≈ 40% of her height. Feet at fig (0,0); hip −37; shoulders −65; chin −70. */
export const SOPHIE_SVG = `
<svg class="sph-svg" viewBox="0 0 120 158" width="100%" height="100%" overflow="visible" aria-hidden="true">
<style>.sph-svg .ol{stroke:#2B1B16;stroke-width:2.3;stroke-linejoin:round;paint-order:stroke}.sph-svg .ln{fill:none;stroke-linecap:round}</style>
<defs>
 <linearGradient id="sSkin" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFEDE2"/><stop offset=".7" stop-color="#FBDCCB"/><stop offset="1" stop-color="#F1C6B0"/></linearGradient>
 <linearGradient id="sSkinL" x1="0" x2="1"><stop offset="0" stop-color="#EDBFA8"/><stop offset=".45" stop-color="#FCE0D0"/><stop offset="1" stop-color="#EBBBA3"/></linearGradient>
 <linearGradient id="sHair" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5A3426"/><stop offset=".6" stop-color="#3B2018"/><stop offset="1" stop-color="#2A160F"/></linearGradient>
 <radialGradient id="sBun" cx=".38" cy=".32" r=".75"><stop offset="0" stop-color="#6E4535"/><stop offset=".6" stop-color="#3D2219"/><stop offset="1" stop-color="#28140D"/></radialGradient>
 <linearGradient id="sCloth" x1="0" x2="1"><stop offset="0" style="stop-color:var(--c3)"/><stop offset=".35" style="stop-color:var(--c1)"/><stop offset=".75" style="stop-color:var(--c2)"/><stop offset="1" style="stop-color:var(--c3)"/></linearGradient>
 <linearGradient id="sLegs" x1="0" x2="1"><stop offset="0" style="stop-color:var(--l2)"/><stop offset=".45" style="stop-color:var(--l1)"/><stop offset="1" style="stop-color:var(--l2)"/></linearGradient>
 <linearGradient id="sIris" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#24100A"/><stop offset=".45" stop-color="#5A321A"/><stop offset="1" stop-color="#C08A4E"/></linearGradient>
 <radialGradient id="sShadow"><stop offset="0" stop-color="#000" stop-opacity=".26"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
 <radialGradient id="sTutu" cy=".3"><stop offset="0" stop-color="#FFF0F7"/><stop offset=".6" stop-color="#FBC3DD"/><stop offset="1" stop-color="#F29BC2"/></radialGradient>
 <clipPath id="sEyeL"><path d="M-17.2 -25 Q-11 -32 -4.6 -25.8 Q-11 -21.4 -17.2 -25 Z"/></clipPath>
 <clipPath id="sEyeR"><path d="M17.2 -25 Q11 -32 4.6 -25.8 Q11 -21.4 17.2 -25 Z"/></clipPath>
 <radialGradient id="sIris2" cx=".45" cy=".4" r=".6"><stop offset="0" stop-color="#9A6435"/><stop offset=".65" stop-color="#5E3519"/><stop offset="1" stop-color="#2E180C"/></radialGradient>
</defs>
<ellipse class="gshadow" cx="60" cy="151" rx="22" ry="4" fill="url(#sShadow)"/>
<g class="fig">
 <g class="hip">
  <g class="thL"><rect class="ol" fill="url(#sLegs)" x="-4.3" y="-2" width="8.6" height="20" rx="4.3"/>
   <g class="shL"><rect class="ol" fill="url(#sLegs)" x="-3.8" y="-1" width="7.6" height="18" rx="3.8"/>
    <g class="ftL"><path class="shoe ol" d="M-4.5 -1 Q-6 4 -1.5 5 L3 5 Q6 3 3 -1 Z"/></g></g></g>
  <g class="thR"><rect class="ol" fill="url(#sLegs)" x="-4.3" y="-2" width="8.6" height="20" rx="4.3"/>
   <g class="shR"><rect class="ol" fill="url(#sLegs)" x="-3.8" y="-1" width="7.6" height="18" rx="3.8"/>
    <g class="ftR"><path class="shoe ol" d="M4.5 -1 Q6 4 1.5 5 L-3 5 Q-6 3 -3 -1 Z"/></g></g></g>
  <g data-lw="pants"><path class="ol" fill="url(#sLegs)" d="M-13 -4 Q0 -7 13 -4 L14 7 Q7 9 1 6 L-1 6 Q-7 9 -14 7 Z"/></g>
  <g data-lw="dress"><path class="ol" fill="url(#sCloth)" d="M-13 -5 Q0 -8 13 -5 L20 15 Q0 21 -20 15 Z"/><path class="ln" d="M-16 5 Q-9 12 -5 17 M15 5 Q10 12 7 17" stroke="#000" stroke-opacity=".14" stroke-width="1.3"/>
   <path data-o="santa" class="ol" d="M-20 14 Q0 20 20 14 L21 17.5 Q0 24 -21 17.5 Z" fill="#FFFFFF"/></g>
  <g data-lw="tutu"><ellipse class="ol" cx="0" cy="2" rx="23" ry="6" fill="url(#sTutu)"/><ellipse cx="0" cy="-1" rx="18" ry="4.5" fill="url(#sTutu)"/>
   <path class="ln" d="M-22 3 Q-18.5 7.5 -15 3.5 Q-11 8 -7.5 3.5 Q-3.5 8 0 3.5 Q3.5 8 7.5 3.5 Q11 8 15 3.5 Q18.5 7.5 22 3" stroke="#fff" stroke-width=".9" opacity=".8"/></g>
  <g class="torso">
   <g class="hairBack" data-hair="long">
    <path class="ol" fill="url(#sHair)" d="M-29 -40 C-38.5 -28 -28.5 -19 -36.5 -9 C-43 0 -31.5 7 -37.5 16 C-42 24 -32.5 29 -35 34 C-29 34.5 -25.5 29.5 -21 34 C-16 29.5 -11 33 -6.5 28.5 L6.5 28.5 C11 33 16 29.5 21 34 C25.5 29.5 29 34.5 35 34 C32.5 29 42 24 37.5 16 C31.5 7 43 0 36.5 -9 C28.5 -19 38.5 -28 29 -40 C20 -67 -20 -67 -29 -40 Z"/>
    <path class="ln" d="M-32 -16 C-36 -9 -29 -4 -33.5 3 C-37 9 -30 13 -33 20 M-24 18 C-27 23 -22 26 -25 31 M32 -16 C36 -9 29 -4 33.5 3 C37 9 30 13 33 20 M24 18 C27 23 22 26 25 31" stroke="#8A5A44" stroke-width="1.1" opacity=".9"/>
   </g>
   <path data-o="hoodie" class="ol" fill="url(#sCloth)" d="M-13 -29 Q-16 -40 0 -41 Q16 -40 13 -29 Q0 -26 -13 -29 Z"/>
   <path class="ol" fill="url(#sCloth)" d="M-12 -30 Q0 -33 12 -30 L14 -6 Q15 2 9 3 L-9 3 Q-15 2 -14 -6 Z"/>
   <path class="ln" d="M-9.5 -27 Q-11 -15 -9 -3" stroke="#fff" stroke-opacity=".16" stroke-width="2"/>
   <g data-o="classic valentine aussie">
    <path style="fill:var(--top)" d="M-6 -30.6 L0 -16 L6 -30.6 Q0 -32.2 -6 -30.6 Z"/>
    <path d="M-6 -30.6 L-0.8 -17 L-7 -22 L-10 -29.5 Z M6 -30.6 L0.8 -17 L7 -22 L10 -29.5 Z" fill="#000" opacity=".25"/>
    <circle cx="0" cy="-10" r="1" fill="#000" opacity=".45"/>
   </g>
   <g data-o="hoodie"><path d="M-7 -12 L7 -12 L8.5 -3 L-8.5 -3 Z" fill="#000" opacity=".22"/><path class="ln" d="M-2.5 -30 L-3 -23 M2.5 -30 L3 -23" stroke="#ddd" stroke-width=".9"/>
    <path d="M0 -24 l1.6 3.3 3.6 .4 -2.7 2.5 .7 3.6 -3.2 -1.8 -3.2 1.8 .7 -3.6 -2.7 -2.5 3.6 -.4 z" fill="#14B6F8"/></g>
   <path data-o="stage ballet photo party bunny" fill="url(#sSkin)" d="M-8 -31.2 Q0 -22.5 8 -31.2 Q0 -33.2 -8 -31.2 Z"/>
   <g data-o="stage party photo" fill="#fff"><circle cx="-8" cy="-20" r=".7"/><circle cx="6" cy="-17" r=".75"/><circle cx="-3" cy="-11" r=".6"/><circle cx="9" cy="-8" r=".7"/><circle cx="-10" cy="-6" r=".75"/><circle cx="3" cy="-4" r=".6"/></g>
   <g data-o="photo" fill="#FFFDF5"><circle cx="-6" cy="-29.6" r=".95"/><circle cx="-4" cy="-27.6" r=".95"/><circle cx="-2" cy="-26.5" r=".95"/><circle cx="0" cy="-26.2" r=".95"/><circle cx="2" cy="-26.5" r=".95"/><circle cx="4" cy="-27.6" r=".95"/><circle cx="6" cy="-29.6" r=".95"/></g>
   <g data-o="santa"><path class="ol" d="M-8.5 -31 Q0 -26 8.5 -31 L7.5 -28 Q0 -23.5 -7.5 -28 Z" fill="#fff"/><rect x="-14.2" y="-10" width="28.4" height="3.6" rx="1" fill="#151515"/><rect x="-2.6" y="-10.7" width="5.2" height="5" rx="1" fill="#F7C948"/></g>
   <g data-o="witch"><path d="M-8.5 -31 L-4 -26 L0 -29.5 L4 -26 L8.5 -31 Q0 -33 -8.5 -31 Z" fill="#F28C28"/></g>
   <g data-o="bunny"><path d="M-8 -31.2 Q-5 -27 0 -28 Q5 -27 8 -31.2 Q0 -33.2 -8 -31.2 Z" fill="#fff"/></g>
   <g data-o="aussie"><path d="M-8.5 -32 Q0 -27 8.5 -32 L9 -28.5 Q0 -23.5 -9 -28.5 Z" fill="#FFCD00"/><rect x="3" y="-28" width="4.5" height="12" rx="1.4" fill="#00843D" transform="rotate(8 5 -22)"/></g>
   <g class="uaL"><rect class="sleeve ol" x="-3.8" y="-2" width="7.6" height="16" rx="3.8"/>
    <g class="faL"><rect class="sleeve ol" x="-3.4" y="-1" width="6.8" height="14" rx="3.4"/><rect data-o="santa" x="-4.2" y="9" width="8.4" height="3.8" rx="1.9" fill="#fff"/>
     <circle class="ol" cx="0" cy="15" r="3.7" fill="url(#sSkin)"/></g></g>
   <g class="uaR"><rect class="sleeve ol" x="-3.8" y="-2" width="7.6" height="16" rx="3.8"/>
    <g class="faR"><rect class="sleeve ol" x="-3.4" y="-1" width="6.8" height="14" rx="3.4"/><rect data-o="santa" x="-4.2" y="9" width="8.4" height="3.8" rx="1.9" fill="#fff"/>
     <circle class="ol" cx="0" cy="15" r="3.7" fill="url(#sSkin)"/></g></g>
   <g class="neck"><rect class="ol" x="-4.2" y="-7" width="8.4" height="10" rx="3.5" fill="url(#sSkinL)"/>
    <g class="head">
     <g class="bun" data-hair="bun"><circle class="ol" cx="0" cy="-64" r="11" fill="url(#sBun)"/>
      <path class="ln" d="M-6.5 -64.5 Q-2 -73 5.5 -69 M-4 -60 Q2.5 -58.5 6.5 -64 M-1 -66.5 Q2 -67.5 3 -64.5" stroke="#7A4E3C" stroke-width="1"/>
      <path d="M-5 -71 Q-1 -74 3 -72.5" class="ln" stroke="#fff" stroke-width="1.4" opacity=".35"/></g>
     <ellipse class="ol" cx="-27.6" cy="-24" rx="3.3" ry="4.8" fill="url(#sSkin)"/><ellipse class="ol" cx="27.6" cy="-24" rx="3.3" ry="4.8" fill="url(#sSkin)"/>
     <circle cx="-27.8" cy="-18.2" r="1.6" fill="#FFFDF5" stroke="#C9B9A8" stroke-width=".4"/><circle cx="27.8" cy="-18.2" r="1.6" fill="#FFFDF5" stroke="#C9B9A8" stroke-width=".4"/>
     <path class="ol" fill="url(#sSkin)" d="M0 -58 C17 -58 28.6 -48 28.9 -32 C29.2 -16 21.5 -1.6 0 -.2 C-21.5 -1.6 -29.2 -16 -28.9 -32 C-28.6 -48 -17 -58 0 -58 Z"/>
     <g class="face">
      <g class="eye eL"><g class="blk">
       <path d="M-17.2 -25 Q-11 -32 -4.6 -25.8 Q-11 -21.4 -17.2 -25 Z" fill="#FFFDFB"/>
       <g clip-path="url(#sEyeL)"><g class="iris"><circle cx="-11" cy="-26.4" r="3.6" fill="url(#sIris2)" stroke="#24120A" stroke-width=".55"/><circle cx="-11" cy="-26.4" r="1.75" fill="#140A05"/>
        <circle cx="-12.2" cy="-27.7" r="1.2" fill="#fff"/><circle cx="-9.8" cy="-25" r=".55" fill="#fff" opacity=".85"/></g>
        <path d="M-18 -27.6 Q-11 -31.6 -4 -27.6 L-4 -33 L-18 -33 Z" fill="#7A4A3A" opacity=".2"/></g>
       <path class="ln" d="M-17.6 -24.8 Q-11 -32.6 -4.4 -25.9" stroke="#1C0F09" stroke-width="2.1"/>
       <path class="ln" d="M-17.4 -25.1 Q-18.8 -25.4 -20 -27.2" stroke="#1C0F09" stroke-width="1.6"/>
       <path class="ln" d="M-15.9 -29.1 Q-11 -33.2 -6.2 -29.8" stroke="#A86F5C" stroke-width=".7" opacity=".75"/>
      </g></g>
      <g class="eyeH hL"><path class="ln" d="M-16.8 -25.6 Q-11 -31.8 -5 -26" stroke="#1C0F09" stroke-width="2.1"/><path class="ln" d="M-16.6 -25.9 Q-18 -26.2 -19.2 -27.8" stroke="#1C0F09" stroke-width="1.5"/></g>
      <g class="eyeC cL"><path class="ln" d="M-16.4 -26.6 Q-11 -23.2 -5.6 -26.8" stroke="#1C0F09" stroke-width="2"/><path class="ln" d="M-16.2 -26.5 Q-17.6 -26.2 -18.8 -25" stroke="#1C0F09" stroke-width="1.4"/></g>
      <g class="eye eR"><g class="blk">
       <path d="M17.2 -25 Q11 -32 4.6 -25.8 Q11 -21.4 17.2 -25 Z" fill="#FFFDFB"/>
       <g clip-path="url(#sEyeR)"><g class="iris"><circle cx="11" cy="-26.4" r="3.6" fill="url(#sIris2)" stroke="#24120A" stroke-width=".55"/><circle cx="11" cy="-26.4" r="1.75" fill="#140A05"/>
        <circle cx="12.2" cy="-27.7" r="1.2" fill="#fff"/><circle cx="9.8" cy="-25" r=".55" fill="#fff" opacity=".85"/></g>
        <path d="M18 -27.6 Q11 -31.6 4 -27.6 L4 -33 L18 -33 Z" fill="#7A4A3A" opacity=".2"/></g>
       <path class="ln" d="M17.6 -24.8 Q11 -32.6 4.4 -25.9" stroke="#1C0F09" stroke-width="2.1"/>
       <path class="ln" d="M17.4 -25.1 Q18.8 -25.4 20 -27.2" stroke="#1C0F09" stroke-width="1.6"/>
       <path class="ln" d="M15.9 -29.1 Q11 -33.2 6.2 -29.8" stroke="#A86F5C" stroke-width=".7" opacity=".75"/>
      </g></g>
      <g class="eyeH hR"><path class="ln" d="M16.8 -25.6 Q11 -31.8 5 -26" stroke="#1C0F09" stroke-width="2.1"/><path class="ln" d="M16.6 -25.9 Q18 -26.2 19.2 -27.8" stroke="#1C0F09" stroke-width="1.5"/></g>
      <g class="eyeC cR"><path class="ln" d="M16.4 -26.6 Q11 -23.2 5.6 -26.8" stroke="#1C0F09" stroke-width="2"/><path class="ln" d="M16.2 -26.5 Q17.6 -26.2 18.8 -25" stroke="#1C0F09" stroke-width="1.4"/></g>
      <g class="blush"><ellipse cx="-17.8" cy="-15.4" rx="5.4" ry="3.3" fill="#F2899B" opacity=".4"/><ellipse cx="17.8" cy="-15.4" rx="5.4" ry="3.3" fill="#F2899B" opacity=".4"/></g><ellipse cx="-17" cy="-17.2" rx="2.6" ry="1.1" fill="#fff" opacity=".35"/><ellipse cx="17" cy="-17.2" rx="2.6" ry="1.1" fill="#fff" opacity=".35"/>
      <path class="ln" d="M-1.7 -28.6 C-1.4 -24.6 -2 -21.6 -2.9 -19.6" stroke="#A86A55" stroke-width=".85" opacity=".85"/><path class="ln" d="M-3.4 -19.8 C-5.4 -19.2 -5.6 -16.2 -3.3 -15.8 C-2 -14.7 2 -14.7 3.3 -15.8 C5.6 -16.2 5.4 -19.2 3.4 -19.8" stroke="#9E604C" stroke-width=".95"/><ellipse cx="-1.9" cy="-16.3" rx=".95" ry=".5" fill="#8E5040" opacity=".6"/><ellipse cx="1.9" cy="-16.3" rx=".95" ry=".5" fill="#8E5040" opacity=".6"/><ellipse cx=".5" cy="-18.6" rx="1" ry="1.7" fill="#fff" opacity=".45"/>
      <g class="m m-smile">
       <path class="ln" d="M-12.4 -15.4 C-13.8 -14 -14 -11.8 -13 -10 M12.4 -15.4 C13.8 -14 14 -11.8 13 -10" stroke="#C08672" stroke-width=".7" opacity=".6"/>
       <path d="M-10.4 -12.6 Q0 -10.4 10.4 -12.6 C9 -5 4.6 -2.6 0 -2.6 C-4.6 -2.6 -9 -5 -10.4 -12.6 Z" fill="#5A1726"/>
       <path d="M-9.4 -12.2 Q0 -10.2 9.4 -12.2 L8.6 -8.8 Q0 -7 -8.6 -8.8 Z" fill="#FFFDF7"/>
       <path class="ln" d="M-6.2 -11.3 L-5.952 -7.9 M-3.1 -11.3 L-2.976 -7.9 M0 -11.3 L0 -7.9 M3.1 -11.3 L2.976 -7.9 M6.2 -11.3 L5.952 -7.9 " stroke="#D8CDBF" stroke-width=".5"/>
       <path d="M-3.6 -3.3 Q0 -5.6 3.6 -3.3 Q1.8 -2.7 0 -2.7 Q-1.8 -2.7 -3.6 -3.3 Z" fill="#E07587"/>
       <path d="M-10.9 -12.6 Q-5.4 -15.3 -1.5 -14.3 Q0 -13.9 1.5 -14.3 Q5.4 -15.3 10.9 -12.6 Q0 -10.5 -10.9 -12.6 Z" fill="#C2415E"/>
       <path class="ln" d="M-10 -11.4 C-8.6 -4.2 -4.4 -1.7 0 -1.7 C4.4 -1.7 8.6 -4.2 10 -11.4" stroke="#C2415E" stroke-width="2.1"/>
       <path class="ln" d="M-2.8 -2.3 Q0 -1.7 2.8 -2.3" stroke="#fff" stroke-width=".6" opacity=".5"/></g>
      <g class="m m-laugh">
       <path class="ln" d="M-12.4 -15.4 C-13.8 -14 -14 -11.8 -13 -10 M12.4 -15.4 C13.8 -14 14 -11.8 13 -10" stroke="#C08672" stroke-width=".7" opacity=".6"/>
       <path d="M-11 -13.2 Q0 -10.8 11 -13.2 C9.8 -3.4 4.8 -.9 0 -.9 C-4.8 -.9 -9.8 -3.4 -11 -13.2 Z" fill="#5A1726" stroke="#C2415E" stroke-width="1.9" stroke-linejoin="round"/>
       <path d="M-9.9 -12.6 Q0 -10.4 9.9 -12.6 L9 -9.2 Q0 -7.4 -9 -9.2 Z" fill="#FFFDF7"/>
       <path class="ln" d="M-6.4 -11.6 L-6.144 -8.3 M-3.2 -11.6 L-3.072 -8.3 M0 -11.6 L0 -8.3 M3.2 -11.6 L3.072 -8.3 M6.4 -11.6 L6.144 -8.3 " stroke="#D8CDBF" stroke-width=".5"/>
       <path d="M-4 -1.8 Q0 -5 4 -1.8 Q2 -1.1 0 -1.1 Q-2 -1.1 -4 -1.8 Z" fill="#E07587"/></g>
      <g class="m m-calm">
       <path class="ln" d="M-12.4 -15.4 C-13.8 -14 -14 -11.8 -13 -10 M12.4 -15.4 C13.8 -14 14 -11.8 13 -10" stroke="#A8705C" stroke-width=".6" opacity=".55"/>
       <path d="M-8.8 -11.2 Q0 -4.6 8.8 -11.2 Q0 -7.9 -8.8 -11.2 Z" fill="#C2415E"/><path class="ln" d="M-8.8 -11.2 Q0 -7 8.8 -11.2" stroke="#7A2335" stroke-width=".9"/>
       <path d="M-7.6 -10.9 Q-3.6 -13.2 0 -12 Q3.6 -13.2 7.6 -10.9 Q0 -9.4 -7.6 -10.9 Z" fill="#C2415E"/></g>
      <g class="m m-smirk">
       <path class="ln" d="M12.4 -15.4 C13.8 -14 14 -11.8 13 -10" stroke="#C08672" stroke-width=".7" opacity=".6"/>
       <path d="M-6.6 -9.4 Q-1.4 -11 3.6 -11.2 Q6.8 -11.6 9.2 -13.6 Q4 -5.8 -2 -7.4 Q-5 -8.1 -6.6 -9.4 Z" fill="#C2415E"/>
       <path class="ln" d="M-6.6 -9.4 Q0 -8.4 9.2 -13.6" stroke="#7A2335" stroke-width=".95"/><path class="ln" d="M10.4 -14.8 Q11.6 -13 10.4 -11.2" stroke="#A8705C" stroke-width=".65"/></g>
      <g class="m m-wow"><ellipse cx="0" cy="-8.6" rx="3.4" ry="4.4" fill="#5A1726" stroke="#C2415E" stroke-width="1.8"/></g>
      <g class="m m-phew"><path class="ln" d="M-4.6 -9 Q-2.3 -10.9 0 -9 Q2.3 -7.1 4.6 -9" stroke="#C2415E" stroke-width="2.1"/></g>
     </g>
     <path class="ol" fill="url(#sHair)" d="M-30 -21 C-33.5 -52 -17 -63 0 -63 C17 -63 33.5 -52 30 -21 C29 -33 25 -41 14 -44.5 Q6 -46.5 0 -47 Q-6 -46.5 -14 -44.5 C-25 -41 -29 -33 -30 -21 Z"/>
     <!-- brows sit over the fringe so they always show -->
     <g class="brow bL"><path d="M-4.4 -32.2 C-4.8 -35.2 -8.4 -37.2 -12.6 -37.4 C-15.4 -37.5 -17.8 -36.6 -19.4 -34.8 C-17 -35.4 -14.6 -35.3 -12.4 -35 C-9.4 -34.6 -6.8 -33.4 -4.4 -32.2 Z" fill="#24120B"/></g>
     <g class="brow bR"><path d="M4.4 -32.2 C4.8 -35.2 8.4 -37.2 12.6 -37.4 C15.4 -37.5 17.8 -36.6 19.4 -34.8 C17 -35.4 14.6 -35.3 12.4 -35 C9.4 -34.6 6.8 -33.4 4.4 -32.2 Z" fill="#24120B"/></g>
     <g data-hair="bun">
     <path class="ol" fill="url(#sHair)" d="M-27.4 -36 C-31 -27 -30.2 -16 -27.6 -6 L-26.4 -10 L-24.6 -5 C-24.8 -15 -24.6 -26 -24 -36.5 Z"/>
     <path class="ol" fill="url(#sHair)" d="M27.4 -36 C31 -27 30.2 -16 27.6 -6 L26.4 -10 L24.6 -5 C24.8 -15 24.6 -26 24 -36.5 Z"/>
     </g>
     <g data-hair="long" class="locks">
      <path class="ol" fill="url(#sHair)" d="M-27.4 -38 C-32.5 -29 -27.5 -21 -31.5 -12 C-35 -3 -27.5 3 -31 11 C-35 18 -29 24 -31 29 C-25.5 27 -23.5 21 -25.5 15 C-27.5 8 -22.5 3 -24.8 -4 C-27 -11 -22.6 -17 -24.4 -25 C-25.4 -30 -23.8 -34 -23.4 -38 Z"/>
      <path class="ol" fill="url(#sHair)" d="M27.4 -38 C32.5 -29 27.5 -21 31.5 -12 C35 -3 27.5 3 31 11 C35 18 29 24 31 29 C25.5 27 23.5 21 25.5 15 C27.5 8 22.5 3 24.8 -4 C27 -11 22.6 -17 24.4 -25 C25.4 -30 23.8 -34 23.4 -38 Z"/>
      <path class="ln" d="M-28.6 -20 C-30.6 -13 -27 -8 -29.4 -1 M-28.4 10 C-30.4 16 -27.6 20 -29 25 M28.6 -20 C30.6 -13 27 -8 29.4 -1 M28.4 10 C30.4 16 27.6 20 29 25" stroke="#8A5A44" stroke-width="1" opacity=".95"/>
     </g>
     <path d="M-18 -53 Q-9 -58.5 -1.5 -58.6 L-2.6 -55.6 Q-9.5 -55.4 -16 -50.4 Z M18 -53 Q9 -58.5 1.5 -58.6 L2.6 -55.6 Q9.5 -55.4 16 -50.4 Z" fill="#fff" opacity=".3"/>
     <g data-hair="bun"><ellipse cx="0" cy="-60.8" rx="7.6" ry="2" style="fill:var(--c2)" class="ol"/></g>
     <g data-o="santa"><path class="ol" d="M-29 -44 Q-8 -88 31 -73 Q22 -61 28 -45 Z" fill="#D7263D"/><path class="ln" d="M-18 -58 Q-4 -79 20 -72" stroke="#fff" stroke-opacity=".2" stroke-width="2.6"/><circle class="ol" cx="32" cy="-73" r="5" fill="#fff"/><rect class="ol" x="-30.5" y="-51.5" width="61" height="9" rx="4.5" fill="#fff"/></g>
     <g data-o="witch"><ellipse class="ol" cx="0" cy="-50" rx="36" ry="6" fill="#2A1544"/><path class="ol" d="M-16 -51 L4 -93 L9 -87 L17 -51 Z" fill="#43236E"/><rect x="-16" y="-59" width="33" height="5" fill="#F28C28"/></g>
     <g data-o="bunny"><ellipse class="ol" cx="-11" cy="-78" rx="6.5" ry="16" fill="#fff" transform="rotate(-12 -11 -78)"/><ellipse cx="-11" cy="-77" rx="3.1" ry="10.5" fill="#F9B8D0" transform="rotate(-12 -11 -77)"/><ellipse class="ol" cx="11" cy="-78" rx="6.5" ry="16" fill="#fff" transform="rotate(14 11 -78)"/><ellipse cx="11" cy="-77" rx="3.1" ry="10.5" fill="#F9B8D0" transform="rotate(14 11 -77)"/><path class="ln" d="M-26 -49 Q0 -66 26 -49" stroke="#fff" stroke-width="3"/></g>
     <g data-o="valentine"><path class="ol" d="M16 -61 C13 -66 6.5 -63.5 9.5 -58.5 L16 -53 L22.5 -58.5 C25.5 -63.5 19 -66 16 -61 Z" fill="#F2295B"/></g>
     <g data-o="stage ballet"><path class="ol" d="M-14 -56 L-10.5 -66 L-5.5 -58.5 L0 -71 L5.5 -58.5 L10.5 -66 L14 -56 Q0 -60 -14 -56 Z" fill="#F7C948"/><circle cx="0" cy="-63.5" r="2.1" fill="#F860C8"/><circle cx="-10.5" cy="-62" r="1.2" fill="#14B6F8"/><circle cx="10.5" cy="-62" r="1.2" fill="#14B6F8"/></g>
     <g data-o="party"><path class="ol" d="M8 -56 L21 -91 L31 -52 Z" fill="#F860C8"/><path d="M12 -68 L26 -70 M10 -61 L29 -63 M16 -80 L23 -81" stroke="#fff" stroke-width="1.8"/><circle class="ol" cx="21" cy="-91" r="3.4" fill="#FDE68A"/></g>
    </g>
   </g>
  </g>
 </g>
</g>
</svg>`;

/* ---------------- skeleton & animation ---------------- */
const JOINTS = ['hx', 'hy', 'hr', 'tr', 'nr', 'hd', 'ual', 'fal', 'uar', 'far', 'thl', 'shl', 'thr', 'shr', 'ftl', 'ftr', 'spin', 'sq'] as const;
type Joint = typeof JOINTS[number];
export type Pose = Record<Joint, number>;
type Ease = (k: number) => number;
export const BASE: Pose = { hx: 0, hy: 0, hr: 0, tr: 0, nr: 0, hd: 0, ual: 10, fal: -12, uar: -10, far: 12, thl: 3, shl: -2, thr: -3, shr: 2, ftl: 0, ftr: 0, spin: 0, sq: 1 };
const inOut: Ease = k => (k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const sine: Ease = k => -(Math.cos(Math.PI * k) - 1) / 2;
const outQ: Ease = k => 1 - (1 - k) * (1 - k);
const inQ: Ease = k => k * k;
interface Key { p?: Partial<Pose>; t: number; e?: Ease; hold?: number; say?: string; dx?: number }

// Poses (front view; + rotates the viewer-left limb outward, - the viewer-right limb).
// Her arms are short, so "arms up" is a V beside her head rather than straight overhead.
export const PLIE: Partial<Pose> = { hy: 7, thl: 15, shl: -27, thr: -15, shr: 27 };
export const FIRST = { ual: 38, fal: -98, uar: -38, far: 98 };
export const FIFTH = { ual: 140, fal: -12, uar: -140, far: 12 };
export const SECONDE = { ual: 95, fal: -12, uar: -95, far: 12 };
export const HIPS = { ual: 35, fal: -100, uar: -35, far: 100 };
const WAVE_UP = { uar: -125, hd: -6, tr: -2 };

const ROUTINES: { name: string; keys: () => Key[] }[] = [
  { name: 'ballet', keys: () => [
    { p: { ual: 22, fal: -42, uar: -22, far: 42 }, t: 600, e: sine, say: 'And… ballet 🩰' },
    { p: { ...FIRST, hd: -4 }, t: 850, e: sine },
    { p: { ...FIFTH, hy: -6, hd: 6 }, t: 950, e: sine, hold: 250 },
    { p: { ...SECONDE, hy: -6, tr: -4, hd: -8 }, t: 850, e: sine },
    { p: { ...FIRST, ...PLIE }, t: 550, e: inOut },
    { p: { ...FIRST, hy: -6, thr: -62, shr: 118, spin: 360 }, t: 850, e: inOut },
    { p: { ...FIFTH, hy: -6, hd: 6 }, t: 450, e: outQ },
    { p: { ual: 28, fal: -22, uar: -100, far: 22, hy: 5, tr: -6, hd: 14, thr: 9, shr: -6 }, t: 850, e: sine, hold: 650, say: 'Ta very much! ✨' },
  ] },
  { name: 'jazz', keys: () => {
    const sway = (s: number): Key => ({ p: { hx: -5 * s, hr: -6 * s, tr: 5 * s, hy: 4, thl: s > 0 ? 11 : 4, shl: s > 0 ? -17 : -6, thr: s > 0 ? -4 : -11, shr: s > 0 ? 6 : 17, ual: s > 0 ? 40 : 30, fal: s > 0 ? -95 : -60, uar: s > 0 ? -30 : -40, far: s > 0 ? 60 : 95, hd: -6 * s }, t: 290, e: sine });
    const shim = (s: number): Key => ({ p: { ual: 128 + 4 * s, fal: 12 + 8 * s, uar: -128 + 4 * s, far: -12 + 8 * s, tr: 4 * s, hy: -2 }, t: 120, e: sine });
    return [sway(1), sway(-1), sway(1), sway(-1), { p: { ual: 130, fal: 10, uar: -130, far: -10, hy: -3 }, t: 260, e: outQ, say: 'Jazz hands, mate! 👐' },
      shim(1), shim(-1), shim(1), shim(-1), shim(1), shim(-1),
      { p: { thr: -80, shr: 0, ual: 95, uar: -95, hy: -2, tr: 4 }, t: 300, e: outQ }, { p: { ...PLIE, ual: 50, uar: -50 }, t: 260, e: inOut },
      { p: { thl: 80, shl: 0, ual: 95, uar: -95, hy: -2, tr: -4 }, t: 300, e: outQ }, { p: { ...PLIE, ual: 50, uar: -50 }, t: 260, e: inOut },
      { p: { ual: 125, fal: 20, uar: -30, far: 22, hr: 7, hx: 4, hd: 9, thr: -14, shr: 6 }, t: 320, e: outQ, hold: 750, say: 'Ta-da! ✨' }];
  } },
  { name: 'leap', keys: () => {
    const jete: Key[] = [
      { p: { ...PLIE, ual: 40, fal: -60, uar: -40, far: 60 }, t: 380, e: inOut },
      { p: { hy: -40, thl: 74, shl: -6, thr: -74, shr: 6, ual: 140, fal: -10, uar: -105, far: 10, hd: -6, ftl: 20, ftr: -20 }, t: 430, e: outQ, dx: 46 },
      { p: { ...PLIE, ual: 60, fal: -40, uar: -60, far: 40 }, t: 400, e: inQ, dx: 40 },
    ];
    return [{ p: {}, t: 300, say: 'Hop like a roo! 🦘' }, ...jete, ...jete, { p: { ...FIFTH, hy: -5 }, t: 500, e: sine, hold: 400 }];
  } },
  { name: 'groove', keys: () => {
    const kn = { hy: 6, thl: 10, shl: -18, thr: -10, shr: 18 };
    return [
      { p: { ...kn, ual: 100, fal: -30, uar: -20, far: 20, hd: 4 }, t: 270, e: sine, say: '5, 6, 7, 8, ya legends! 🎶' },
      { p: { ual: 90, fal: 30, uar: -90, far: -30, hd: -4 }, t: 270, e: sine },
      { p: { ...kn, ual: 20, fal: -20, uar: -100, far: 30, hd: 4 }, t: 270, e: sine },
      { p: { ual: 90, fal: 30, uar: -90, far: -30, hd: -4 }, t: 270, e: sine },
      { p: { tr: 9, hx: -4, hr: -5, hd: -9, hy: 3, ...HIPS }, t: 320, e: sine },
      { p: { tr: -9, hx: 4, hr: 5, hd: 9, hy: 3, ...HIPS }, t: 320, e: sine },
      { p: { tr: 9, hx: -4, hr: -5, hd: -9, hy: 3, ...HIPS }, t: 320, e: sine },
      { p: { uar: -135, far: -15, ual: 25, fal: -35, hr: 8, hx: 5, hd: -10, thl: 13, shl: -8 }, t: 320, e: outQ, hold: 650, say: 'Bonza! 🕺' },
    ];
  } },
];

const LINES = {
  hi: ['G’day! 👋', 'Hiya, legend! 💕', 'How ya goin’? 😊', 'Oi oi! 💃', 'You’re an absolute legend ✨', 'Hey possum! 🌸'],
  work: ['Emails gone out, or she’ll be right? 👀', 'Don’t forget the BAND post, mate!', 'Flat white first, pliés later ☕', 'Point those toes, legend! 🩰',
    'Fair dinkum, great work today!', 'No worries, we’ve got this 💪', 'Who left their thongs at the barre? 🩴', 'Arvo classes won’t prep themselves! ⏰',
    'Hot tip: sunscreen AND stretch 🌞', 'Flat out like a lizard drinking! 🦎'],
  land: ['Strewth! 😵', 'Stuck the landing, mate! ✨', 'Ten outta ten, legend! 🏅', 'Crikey, that was fun! 😆', 'Again! Again! 🦘'],
  grab: ['Oi! Put me down! 😂', 'Crikey! 😳', 'Flyin’ like a galah! 🦜', 'Righto, where are we off to?', 'Easy, mate! I’m not a sack of spuds! 🥔'],
  rest: ['Phew, hot as! 🥵', 'Smoko break ☕', 'Water break, it’s a scorcher 💧', 'Good on ya, team! 👏'],
  bye: ['Hooroo! 👋 (tap ✨ to bring me back)'],
};
const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
/** Her expressions (CSS classes "f-…" on the character); none = her everyday warm grin. */
const MOODS = ['wow', 'laugh', 'wink', 'smirk', 'phew', 'calm'] as const;
/** The face that goes with what she's saying. */
function moodOf(t: string): string {
  if (/😵|😳/.test(t)) return 'wow';
  if (/👀/.test(t)) return 'smirk';
  if (/🥵|💧|Phew/.test(t)) return 'phew';
  if (/🩰/.test(t)) return 'calm';
  if (/😂|😆|✨|🏅|👐|🕺|🎉|👏|💪|🦘/.test(t)) return 'laugh';
  if (/👋|💕|🌸|💃|possum/.test(t)) return Math.random() < 0.5 ? 'wink' : '';
  return '';
}
const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

/* ---------------- drawing helpers (also used by the test gallery) ---------------- */
type Parts = Record<'fig' | 'hip' | 'thL' | 'shL' | 'ftL' | 'thR' | 'shR' | 'ftR' | 'torso' | 'neck' | 'head' | 'bun' | 'hairBack' | 'locks' | 'uaL' | 'faL' | 'uaR' | 'faR', SVGGElement>;
export function sophieParts(root: ParentNode): Parts {
  const q = (s: string): SVGGElement => root.querySelector<SVGGElement>('.' + s)!;
  return { fig: q('fig'), hip: q('hip'), thL: q('thL'), shL: q('shL'), ftL: q('ftL'), thR: q('thR'), shR: q('shR'), ftR: q('ftR'),
    torso: q('torso'), neck: q('neck'), head: q('head'), bun: q('bun'), hairBack: q('hairBack'), locks: q('locks'), uaL: q('uaL'), faL: q('faL'), uaR: q('uaR'), faR: q('faR') };
}
/** Put on an outfit (CSS colours + which optional pieces show). */
export function dressSophie(root: HTMLElement | SVGElement, o: Outfit): void {
  const L = LOOKS[o], st = root.style;
  st.setProperty('--c1', L.c[0]); st.setProperty('--c2', L.c[1]); st.setProperty('--c3', L.c[2]);
  st.setProperty('--top', L.top); st.setProperty('--l1', L.legs[0]); st.setProperty('--l2', L.legs[1]);
  root.querySelectorAll<SVGElement>('[data-o]').forEach(el => { el.style.display = el.dataset.o!.split(' ').includes(o) ? '' : 'none'; });
  root.querySelectorAll<SVGElement>('[data-hair]').forEach(el => { el.style.display = el.dataset.hair === (L.bun ? 'bun' : 'long') ? '' : 'none'; });
  root.querySelectorAll<SVGElement>('[data-lw]').forEach(el => { el.style.display = el.dataset.lw === L.lower ? '' : 'none'; });
  root.querySelectorAll<SVGElement>('.sleeve').forEach(el => el.setAttribute('fill', L.bare ? 'url(#sSkinL)' : 'url(#sCloth)'));
  root.querySelectorAll<SVGElement>('.shoe').forEach(el => el.setAttribute('fill', L.shoe));
}
const f = (n: number): string => n.toFixed(2);
/** Caricature: her head is drawn a little bigger than the body. */
const HEAD = 1.13;
const set = (el: Element, tr: string): void => el.setAttribute('transform', tr);
/** Pose the skeleton. swing = whole-body pendulum (when held), sway = bun spring, breath = idle breathing. */
export function poseSophie(G: Parts, p: Pose, o: { facing?: number; swing?: number; sway?: number; breath?: number } = {}): void {
  const facing = o.facing ?? 1, swing = o.swing ?? 0, sway = o.sway ?? 0, breath = o.breath ?? 0;
  let c = Math.cos(p.spin * Math.PI / 180);
  if (Math.abs(c) < 0.07) c = c < 0 ? -0.07 : 0.07;
  set(G.fig, `translate(60 150) rotate(${f(swing)} 0 -65) scale(${(facing * c).toFixed(3)} ${p.sq.toFixed(3)})`);
  set(G.hip, `translate(${f(p.hx * 0.6)} ${f(-37 + p.hy * 0.55 + breath * 0.15)}) rotate(${f(p.hr)})`);
  set(G.thL, `translate(-5.5 0) rotate(${f(p.thl)})`); set(G.shL, `translate(0 17) rotate(${f(p.shl)})`); set(G.ftL, `translate(0 16) rotate(${f(p.ftl)})`);
  set(G.thR, `translate(5.5 0) rotate(${f(p.thr)})`); set(G.shR, `translate(0 17) rotate(${f(p.shr)})`); set(G.ftR, `translate(0 16) rotate(${f(p.ftr)})`);
  set(G.torso, `rotate(${f(p.tr)})`);
  set(G.neck, `translate(0 -30) rotate(${f(p.nr)})`);
  set(G.head, `translate(0 -3) rotate(${f(p.hd + breath * 0.6)}) scale(${HEAD})`);
  set(G.bun, `rotate(${f(sway * 0.35)} 0 -56)`);
  // long wavy hair: the back mass follows the head (it sits behind her body) and both swing a little
  set(G.hairBack, `translate(0 -30) rotate(${f(p.nr)}) translate(0 -3) rotate(${f(p.hd + breath * 0.6)}) scale(${HEAD}) rotate(${f(sway * 0.5)} 0 -36)`);
  set(G.locks, `rotate(${f(sway * 0.3)} 0 -38)`);
  set(G.uaL, `translate(-13.5 -27) rotate(${f(p.ual)})`); set(G.faL, `translate(0 14) rotate(${f(p.fal)})`);
  set(G.uaR, `translate(13.5 -27) rotate(${f(p.uar)})`); set(G.faR, `translate(0 14) rotate(${f(p.far)})`);
}

/* ---------------- the live character ---------------- */
export function initSophie(getCtx: () => SophieContext): void {
  if (document.getElementById('sophie')) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarse = matchMedia('(pointer: coarse)').matches;

  const root = document.createElement('div');
  root.id = 'sophie';
  root.className = 'sophie';
  root.innerHTML = `<div class="sph-bubble" aria-live="polite"></div>${SOPHIE_SVG}`;
  const back = document.createElement('button');
  back.className = 'sph-back hide';
  back.type = 'button';
  back.textContent = '✨';
  back.title = 'Bring Sophie back';
  back.setAttribute('aria-label', 'Bring Sophie back');
  document.body.append(root, back);

  const bubble = root.querySelector<HTMLElement>('.sph-bubble')!;
  const G = sophieParts(root);
  const fig = G.fig;
  fig.setAttribute('role', 'img');
  fig.setAttribute('aria-label', 'Sophie – tap to say hi, drag to move her');
  const shadow = root.querySelector<SVGEllipseElement>('.gshadow')!;

  /* ----- outfit ----- */
  let why = '';
  const dress = (): void => {
    const { o, why: w } = outfitFor(getCtx());
    why = w;
    dressSophie(root, o);
  };
  dress();

  /* ----- state ----- */
  const size = (): number => (innerWidth <= 600 ? 64 : 80); // px wide; she's ~1.3× as tall
  let W = size(), S = W / 120;
  const groundY = (): number => scrollY + innerHeight - 6;
  let x = innerWidth - 110, y = groundY(); // feet, page coordinates
  let facing = 1, swing = 0, swingV = 0, sway = 0, swayV = 0, vxEff = 0;
  let busy = false, hidden = false, cancel = 0;
  let pose: Pose = { ...BASE };
  let prev = { hd: 0, tr: 0, hr: 0 };
  const face = (cls: string): void => {
    root.classList.remove(...MOODS.map(m => 'f-' + m));
    if (cls) root.classList.add('f-' + cls);
  };

  /* ----- bubble ----- */
  let bubbleT = 0;
  const say = (text: string, ms = 2600): void => {
    if (!text) return;
    bubble.textContent = text;
    bubble.classList.add('on');
    bubble.classList.toggle('left', x > innerWidth - 170);
    if (!root.classList.contains('dragging')) face(moodOf(text));
    clearTimeout(bubbleT);
    bubbleT = window.setTimeout(() => {
      bubble.classList.remove('on');
      if (!root.classList.contains('dragging') && !busy) face('');
    }, ms);
  };

  /* ----- frame loop: tweens + procedural motion ----- */
  let tween: { from: Pose; to: Pose; t0: number; dur: number; e: Ease; dx: number; x0: number; res: () => void } | null = null;
  let proc: { fn: (now: number, dt: number) => boolean; res: () => void } | null = null;
  const interrupt = (): void => {
    cancel++;
    if (tween) { const r = tween.res; tween = null; r(); }
    if (proc) { const r = proc.res; proc = null; r(); }
  };
  const toPose = (k: Key): Promise<void> => new Promise(res => {
    const to: Pose = { ...BASE, ...k.p };
    tween = { from: { ...pose }, to, t0: performance.now(), dur: k.t, e: k.e || inOut, dx: (k.dx || 0) * facing, x0: x, res };
  });
  const run = (fn: (now: number, dt: number) => boolean): Promise<void> => new Promise(res => { proc = { fn, res }; });
  const play = async (keys: Key[], t: number): Promise<void> => {
    for (const k of keys) {
      if (t !== cancel) return;
      if (k.say) say(k.say);
      await toPose(k);
      pose.spin %= 360;
      if (k.hold && t === cancel) await wait(k.hold);
    }
  };

  const render = (now: number): void => {
    S = W / 120;
    root.style.width = W + 'px';
    root.style.height = (W * 158 / 120) + 'px';
    root.style.transform = `translate(${(x - 60 * S).toFixed(1)}px, ${(y - 150 * S).toFixed(1)}px)`;
    const breath = !proc && !busy ? Math.sin(now * 0.0021) * 0.7 : 0;
    poseSophie(G, pose, { facing, swing, sway, breath });
    const lift = groundY() - y < 4 ? clamp(1 + Math.min(0, pose.hy) / 60, 0.4, 1) : 0;
    shadow.setAttribute('opacity', lift.toFixed(2));
    shadow.setAttribute('rx', (22 * (0.6 + 0.4 * lift)).toFixed(1));
  };

  const away = (): boolean => !document.body.classList.contains('on-home'); // only on the home page
  let last = performance.now(), lastDraw = 0;
  const frame = (now: number): void => {
    requestAnimationFrame(frame);
    if (away()) { last = now; return; }
    if (coarse && now - lastDraw < 30) return; // ~30 fps on phones
    lastDraw = now;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const x0 = x;
    if (tween) {
      const k = clamp((now - tween.t0) / tween.dur, 0, 1), e = tween.e(k);
      for (const j of JOINTS) pose[j] = tween.from[j] + (tween.to[j] - tween.from[j]) * e;
      if (tween.dx) x = clamp(tween.x0 + tween.dx * e, W * 0.4, innerWidth - W * 0.4);
      if (k >= 1) { const r = tween.res; tween = null; r(); }
    }
    if (proc && proc.fn(now, dt)) { const r = proc.res; proc = null; r(); }
    // bun: a little spring that lags behind head turns and movement
    vxEff = vxEff * 0.85 + ((x - x0) / Math.max(dt, 0.001)) * 0.15;
    const dAng = (pose.hd - prev.hd) + (pose.tr - prev.tr) + (pose.hr - prev.hr);
    prev = { hd: pose.hd, tr: pose.tr, hr: pose.hr };
    const target = clamp(-dAng * 2.2 - vxEff * 0.02 * facing - swing * 0.5, -22, 22);
    swayV += ((target - sway) * 55 - swayV * 7) * dt;
    sway += swayV * dt;
    render(now);
  };

  /* ----- moves ----- */
  const walkPose = (ph: number): Pose => ({
    ...BASE,
    thl: 22 * Math.sin(ph), thr: -22 * Math.sin(ph),
    shl: -22 * Math.max(0, Math.sin(ph + 1.2)), shr: 22 * Math.max(0, Math.sin(ph + 1.2 + Math.PI)),
    hy: -2.6 * Math.abs(Math.sin(ph)), ual: 12 - 18 * Math.sin(ph), uar: -12 - 18 * Math.sin(ph), fal: -16, far: 16,
    tr: 3, hd: -2 + 1.5 * Math.sin(ph * 2), hr: 2 * Math.sin(ph),
  });
  const walkTo = async (tx: number, t: number): Promise<void> => {
    tx = clamp(tx, -W, innerWidth + W);
    if (Math.abs(tx - x) < 4) return;
    facing = tx < x ? -1 : 1;
    let ph = 0;
    await run((_n, dt) => {
      if (t !== cancel) return true;
      const dir = Math.sign(tx - x);
      x += dir * 58 * dt; y = groundY(); ph += dt * 10.5;
      pose = walkPose(ph);
      return dir > 0 ? x >= tx : x <= tx;
    });
    if (t === cancel) await toPose({ t: 260, e: sine });
  };
  const flail = (now: number): Pose => {
    const a = now * 0.012;
    return { ...BASE, ual: 125 + 22 * Math.sin(a), fal: -20 + 20 * Math.sin(a * 1.3), uar: -125 - 22 * Math.sin(a + 1), far: 20 - 20 * Math.sin(a * 1.3 + 1),
      thl: 22 + 22 * Math.sin(a * 1.2), shl: -38 - 16 * Math.sin(a * 1.2), thr: -22 - 22 * Math.sin(a * 1.2 + 1.4), shr: 38 + 16 * Math.sin(a * 1.2 + 1.4), hd: 4 * Math.sin(a * .7) };
  };

  /** Free fall after being dropped: lands at the bottom of the screen with a little squash. */
  const fall = (vx0: number, vy0: number): Promise<void> => {
    let vx = vx0, vy = vy0;
    busy = true; face('wow');
    return run((now, dt) => {
      vy += 2100 * dt; vx *= 0.992;
      x = clamp(x + vx * dt, W * 0.4, innerWidth - W * 0.4); y += vy * dt;
      swingV += ((0 - swing) * 30 - swingV * 5) * dt; swing += swingV * dt;
      pose = { ...flail(now), thl: 30, thr: -30, shl: -20, shr: 20 };
      if (vy > 0 && y >= groundY()) { y = groundY(); return true; }
      return false;
    }).then(async () => {
      swing = 0; swingV = 0; face('');
      pose = { ...pose, ...PLIE, sq: 0.86, ual: 60, uar: -60 };
      say(pick(LINES.land), 1800);
      await toPose({ t: 380, e: outQ });
      busy = false;
    });
  };

  const rest = async (t: number): Promise<void> => {
    if (Math.random() < 0.4) {
      await play([{ p: { ...HIPS, hd: 6, hx: 1 }, t: 550, e: sine, say: pick(LINES.rest) }, { t: 650, e: sine, hold: 300 }], t);
    }
    await play([{ p: { hx: 2, hr: 2, hd: 5, thl: 6, thr: -1 }, t: 1000, e: sine, hold: 900 }, { p: { hx: -2, hr: -2, hd: -5, thl: 1, thr: -6 }, t: 1200, e: sine, hold: 900 }, { t: 900, e: sine }], t);
  };
  const wave = async (t: number, line = pick(LINES.hi)): Promise<void> => {
    say(line);
    await play([{ p: { ...WAVE_UP, far: -20 }, t: 320, e: outQ }, { p: { ...WAVE_UP, far: -55 }, t: 170, e: sine }, { p: { ...WAVE_UP, far: -15 }, t: 170, e: sine },
      { p: { ...WAVE_UP, far: -55 }, t: 170, e: sine }, { p: { ...WAVE_UP, far: -15 }, t: 170, e: sine }, { t: 420, e: sine }], t);
  };
  const dance = async (t: number): Promise<void> => {
    const r = pick(ROUTINES);
    if (r.name === 'leap') facing = x < innerWidth / 2 ? 1 : -1;
    await play(r.keys(), t);
    if (t === cancel) await play([{ t: 450, e: sine }], t);
  };
  const chat = async (t: number): Promise<void> => {
    const c = getCtx();
    const soon = c.events.filter(e => e.d >= c.today && e.d <= addDays(c.today, 7)).sort((a, b) => (a.d < b.d ? -1 : 1))[0];
    const line = why && Math.random() < .4 ? why
      : c.overdue && Math.random() < .5 ? 'Psst… something’s overdue, mate 👀'
      : soon && Math.random() < .6 ? `${soon.title.length > 32 ? soon.title.slice(0, 30) + '…' : soon.title} soon, how good! 🎉`
      : pick(LINES.work);
    await wave(t, line);
  };

  /* ----- life loop ----- */
  const choose = (): ((t: number) => Promise<void>) => {
    const r = Math.random();
    if (r < 0.28) return t => walkTo(W + Math.random() * (innerWidth - 2 * W), t);
    if (r < 0.68) return dance;
    if (r < 0.84) return chat;
    return rest;
  };
  let alive = false;
  const life = async (): Promise<void> => {
    if (alive) return;
    alive = true;
    await wait(700);
    let first = true;
    while (!hidden) {
      if (busy || document.hidden || away()) { await wait(250); continue; }
      const t = cancel;
      await (first ? wave(t) : choose()(t));
      first = false;
      if (t === cancel && !busy) await rest(t);
    }
    alive = false;
  };

  /* ----- interaction: hover / tap / drag ----- */
  let down: { x: number; y: number; id: number } | null = null, dragging = false;
  let lastP = { x: 0, y: 0, t: 0 }, pv = { x: 0, y: 0 };
  fig.addEventListener('pointerenter', e => {
    if (e.pointerType !== 'mouse' || busy || dragging || reduce) return;
    interrupt();
    void wave(cancel);
  });
  fig.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    e.preventDefault();
    try { fig.setPointerCapture(e.pointerId); } catch { /* not capturable (e.g. synthetic) */ }
    down = { x: e.pageX, y: e.pageY, id: e.pointerId };
    lastP = { x: e.pageX, y: e.pageY, t: performance.now() }; pv = { x: 0, y: 0 };
  });
  fig.addEventListener('pointermove', e => {
    if (!down || e.pointerId !== down.id) return;
    const now = performance.now(), dt = Math.max(1, now - lastP.t) / 1000;
    pv = { x: pv.x * 0.6 + ((e.pageX - lastP.x) / dt) * 0.4, y: pv.y * 0.6 + ((e.pageY - lastP.y) / dt) * 0.4 };
    lastP = { x: e.pageX, y: e.pageY, t: now };
    if (!dragging && Math.hypot(e.pageX - down.x, e.pageY - down.y) > 6 && !reduce) {
      dragging = true; interrupt(); busy = true;
      root.classList.add('dragging'); face('wow'); say(pick(LINES.grab), 1800);
      const t = cancel;
      void run((now2, dt2) => {
        if (t !== cancel) return true;
        pose = flail(now2);
        swingV += ((clamp(-pv.x * 0.045, -40, 40) - swing) * 38 - swingV * 6) * dt2;
        swing += swingV * dt2;
        pv.x *= 0.9;
        return false;
      });
    }
    if (dragging) { x = e.pageX; y = e.pageY + 65 * S; } // held by the collar
  });
  const up = (e: PointerEvent): void => {
    if (!down || e.pointerId !== down.id) return;
    const wasDrag = dragging;
    down = null; dragging = false;
    root.classList.remove('dragging');
    if (wasDrag) {
      interrupt();
      void fall(clamp(pv.x, -900, 900), clamp(pv.y, -700, 500));
      return;
    }
    if (busy) return;
    interrupt();
    const t = cancel;
    void (Math.random() < 0.35 ? dance(t) : chat(t));
  };
  fig.addEventListener('pointerup', up);
  fig.addEventListener('pointercancel', up);
  fig.addEventListener('dblclick', async () => {
    interrupt(); hidden = true; busy = false; face('');
    say(LINES.bye[0], 2600);
    await wait(800);
    y = groundY();
    await walkTo(x < innerWidth / 2 ? -W : innerWidth + W, cancel);
    root.classList.add('hide'); back.classList.remove('hide');
    try { localStorage.setItem('sophie.off', getCtx().today); } catch { /* private mode */ }
  });
  back.addEventListener('click', () => {
    try { localStorage.removeItem('sophie.off'); } catch { /* private mode */ }
    hidden = false; dress(); interrupt();
    x = W; y = groundY(); pose = { ...BASE };
    root.classList.remove('hide'); back.classList.add('hide');
    if (!reduce) void life();
  });

  /* ----- keep her on the floor ----- */
  addEventListener('scroll', () => { if (!busy && !dragging) y = groundY(); }, { passive: true });
  addEventListener('resize', () => {
    W = size();
    if (!dragging) { x = clamp(x, W * 0.4, innerWidth - W * 0.4); if (!busy) y = groundY(); }
  });
  setInterval(() => { if (!busy && !dragging && Math.abs(y - groundY()) > 2) y = groundY(); }, 500);
  setInterval(dress, 60_000);
  (window as unknown as { sophieDress?: () => void }).sophieDress = dress;

  requestAnimationFrame(frame);
  let off = '';
  try { off = localStorage.getItem('sophie.off') || ''; } catch { /* private mode */ }
  if (off === getCtx().today) { hidden = true; root.classList.add('hide'); back.classList.remove('hide'); return; }
  if (reduce) { x = innerWidth - 60; return; } // stands still; tap still says hi
  void life();
}
