import type { Kind } from './types';

/* ---------- icons (24×24, stroke = currentColor) ---------- */
const P: Record<string, string> = {
  calendar: '<rect x="3" y="4.5" width="18" height="16" rx="3"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/><path d="M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2"/>',
  chat: '<path d="M21 11.5a8 8 0 0 1-11.7 7.1L4 20l1.3-4.7A8 8 0 1 1 21 11.5z"/><path d="M8.5 11.5h.01M12.5 11.5h.01M16.5 11.5h.01"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m4 7 8 6 8-6"/>',
  tasks: '<path d="M10 6h10M10 12h10M10 18h10"/><path d="m3.5 6 1.5 1.5L8 4.5M3.5 12l1.5 1.5L8 10.5M3.5 18l1.5 1.5L8 16.5"/>',
  lock: '<rect x="4" y="10.5" width="16" height="10.5" rx="2.5"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"/><path d="M12 15v2.2"/>',
  fb: '<path d="M14 21v-7.5h2.6l.4-3H14V8.6c0-.9.3-1.5 1.6-1.5H17V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.8 1.4-3.8 3.9v2.3H8.3v3H11V21"/>',
  camera: '<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17.2 6.8h.01"/>',
  venue: '<path d="M3 21h18M5 21V10l7-5 7 5v11"/><path d="M9.5 21v-5.5h5V21"/>',
  music: '<path d="M9 18V5.5l11-2V16"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  people: '<circle cx="9.5" cy="8" r="3.5"/><path d="M3 20v-1a4.5 4.5 0 0 1 4.5-4.5h4A4.5 4.5 0 0 1 16 19v1"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M21 20v-1a4.5 4.5 0 0 0-3-4.2"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M3 10h18"/>',
  doc: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.5v.01"/>',
  ext: '<path d="M7 17 17 7M8.5 7H17v8.5"/>',
  back: '<path d="M15 18 9 12l6-6"/>',
  next: '<path d="m9 18 6-6-6-6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  copy: '<rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5V6a2.5 2.5 0 0 0-2.5-2.5H6A2.5 2.5 0 0 0 3.5 6v7A2.5 2.5 0 0 0 6 15.5h2.5"/>',
  home: '<path d="M3.5 10.5 12 3.5l8.5 7V19a1.5 1.5 0 0 1-1.5 1.5h-4.5v-6h-5v6H5A1.5 1.5 0 0 1 3.5 19z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  auto: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17a8.5 8.5 0 0 0 0-17z" fill="currentColor"/>',
  shield: '<path d="M12 2.8 4.5 5.6v5.6c0 4.8 3.2 8.6 7.5 10 4.3-1.4 7.5-5.2 7.5-10V5.6z"/><rect x="9" y="11" width="6" height="5" rx="1.2"/><path d="M10.3 11V9.6a1.7 1.7 0 0 1 3.4 0V11"/>',
  key: '<circle cx="8" cy="15" r="4.5"/><path d="m11.3 11.7 8.2-8.2M16.5 6.5l2.5 2.5M14 9l2 2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff: '<path d="M10.6 5.6A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-2.6 3.3M6.6 6.6C4 8.3 2.5 12 2.5 12S6 18.5 12 18.5a9 9 0 0 0 4.4-1.1M3 3l18 18"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  dice: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01" stroke-width="2.6"/>',
  pen: '<path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17v3z"/><path d="m14.5 7.5 3 3"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
};
export const icon = (name: string, cls = 'ic'): string =>
  `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || P.grid}</svg>`;

/* ---------- logo ---------- */
function starPts(cx: number, cy: number, ro: number, ri: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? ri : ro, a = (Math.PI / 5) * i - Math.PI / 2;
    pts.push((cx + r * Math.cos(a)).toFixed(1) + ',' + (cy + r * Math.sin(a)).toFixed(1));
  }
  return pts.join(' ');
}
/** The Avenue wordmark. Text follows currentColor, so it suits light and dark backgrounds. */
export const logo = (cls = 'logo'): string =>
  `<svg class="${cls}" viewBox="0 0 400 104" role="img" aria-label="The Avenue">
  <polygon points="${starPts(44, 58, 42, 17)}" fill="none" stroke="#4BA6DE" stroke-width="7" stroke-linejoin="round"/>
  <text x="58" y="30" font-family="Outfit, system-ui, sans-serif" font-weight="800" font-size="21" letter-spacing="1" fill="currentColor">THE</text>
  <text x="54" y="96" textLength="300" lengthAdjust="spacingAndGlyphs" font-family="Outfit, system-ui, sans-serif" font-weight="800" font-size="76" fill="currentColor">AVENUE</text>
  <polygon points="${starPts(375, 88, 12, 5)}" fill="#D77BA9"/>
</svg>`;

/* ---------- tools ---------- */
export interface Tool {
  id: string;
  name: string;
  sub: string;
  url: string;
  icon: string;
  color: string;
  about: string;
  /** What the "Coming up" panel shows: comms markers of these kinds, or studio bookings. */
  feed?: { title: string; kinds?: Kind[]; bookings?: boolean; empty: string };
  links?: [string, string][];
  tips?: string[];
}

export const TOOLS: Tool[] = [
  {
    id: 'calendar', name: 'Events Calendar', sub: 'Comms, tasks & bookings', url: '#calendar', icon: 'calendar', color: '#A98BC5',
    about: 'Every event, email, BAND post and studio booking in one calendar.',
  },
  {
    id: 'band', name: 'BAND', sub: 'Studio groups', url: 'https://www.band.us/', icon: 'chat', color: '#D77BA9',
    about: 'Post updates, reminders and photos to the studio BAND groups.',
    feed: { title: 'BAND posts coming up', kinds: ['band'], empty: 'No BAND posts due in the next 3 weeks.' },
    links: [['Calendar', '#calendar'], ['Templates', '#templates']],
    tips: [
      'Keep BAND posts short and scannable – the full detail goes in the DSP email.',
      'Post only to the groups it is for: Preschool / Recreational, Performance Teams or All Studio Groups.',
      'Each event has a ready-made post: open it in the calendar and tap “Copy post”.',
    ],
  },
  {
    id: 'outlook', name: 'Outlook', sub: 'Sophie inbox', url: 'https://outlook.cloud.microsoft/mail/', icon: 'mail', color: '#1A9FDB',
    about: 'Check Sophie’s inbox and reply to studio emails.',
    feed: { title: 'Emails to draft & send', kinds: ['prep', 'send'], empty: 'No emails due in the next 3 weeks.' },
    links: [['Email templates', '#templates'], ['All comms', '#register']],
    tips: ['Flag anything that needs Sophie’s answer, and add it to the calendar as a follow-up.'],
  },
  {
    id: 'scalr', name: 'SCALR portal', sub: 'Tasks from Sophie', url: 'https://portal.scalrgroup.com/', icon: 'tasks', color: '#5B7FA6',
    about: 'Pick up new tasks from Sophie and report back on finished ones.',
    feed: { title: 'Follow-ups & deadlines', kinds: ['fol', 'due'], empty: 'No follow-ups or deadlines in the next 3 weeks.' },
    links: [['The Avenue Staff Hub', 'https://sites.google.com/scalrgroup.com/theavestaffhub/home'], ['To-do list', '#todo']],
  },
  {
    id: 'staffhub', name: 'The Avenue Staff Hub', sub: 'Staff info, policies & guides', url: 'https://sites.google.com/scalrgroup.com/theavestaffhub/home', icon: 'people', color: '#5FA8A0',
    about: 'The studio’s staff website: everything teachers and staff need to know.',
  },
  {
    id: 'bitwarden', name: 'Bitwarden', sub: 'Password manager', url: 'https://vault.bitwarden.com/', icon: 'lock', color: '#8A6FB0',
    about: 'Studio logins for BAND, Dance Studio Pro, Enrollio and the socials.',
    tips: [
      'Keep every password in Bitwarden – never write passwords in the notes on this page.',
      'If a login changes, update it in Bitwarden straight away so everyone has the new one.',
    ],
  },
  {
    id: 'vault', name: 'Vault', sub: 'Nothing to see here 👀', url: '#vault', icon: 'shield', color: '#14B6F8',
    about: 'Your private, PIN-locked passwords.',
  },
  {
    id: 'facebook', name: 'Facebook page', sub: 'Studio page', url: 'https://www.facebook.com/theavenueperformancestudio/', icon: 'fb', color: '#1A9FDB',
    about: 'Share studio news, events and photos with the community.',
    feed: { title: 'Events to promote', kinds: ['ev'], empty: 'No events in the next 3 weeks.' },
    links: [['Book a trial', 'https://join.theavenue.net.au/trial-booking'], ['Info pack request', 'https://join.theavenue.net.au/info-pack-request'], ['Studio website', 'https://www.theavenue.net.au/']],
    tips: ['Add the trial booking link to posts aimed at new families.'],
  },
  {
    id: 'instagram', name: 'Instagram', sub: 'Reels, stories & posts', url: 'https://www.instagram.com/theavenue_performancestudio/', icon: 'camera', color: '#D77BA9',
    about: 'Post reels, stories and photos from classes and events.',
    feed: { title: 'Events to promote', kinds: ['ev'], empty: 'No events in the next 3 weeks.' },
    links: [['Book a trial', 'https://join.theavenue.net.au/trial-booking'], ['Studio website', 'https://www.theavenue.net.au/']],
    tips: ['Check photo permissions before posting students, in line with the Child Safety Commitment.'],
  },
  {
    id: 'sutherland', name: 'Sutherland Shire Booking', sub: 'Book a community venue', url: 'https://www.sutherlandshire.nsw.gov.au/play-and-explore/venues-and-facilities/book-a-community-venue', icon: 'venue', color: '#5FA8A0',
    about: 'Book Sutherland Shire Council community venues for classes, rehearsals and events.',
    feed: { title: 'Studio bookings coming up', bookings: true, empty: 'No studio bookings in the next 3 weeks.' },
    links: [['Studio info', '#info'], ['Calendar', '#calendar']],
    tips: ['Have the date, start and end time and expected numbers ready before you book.', 'Add the venue booking to the calendar once it is confirmed.'],
  },
  {
    id: 'dsp', name: 'Dance Studio Pro', sub: 'Classes & family emails', url: 'https://app.gostudiopro.com/apps/classes.php', icon: 'music', color: '#C86A9B',
    about: 'Manage classes and enrolments, and send family emails.',
    feed: { title: 'DSP emails to send', kinds: ['send'], empty: 'No DSP emails due in the next 3 weeks.' },
    links: [['Email templates', '#templates'], ['Sophie’s comms rules', '#info']],
    tips: ['Double-check every day/date pairing before you send.', 'Send only to the groups it is for.'],
  },
  {
    id: 'enrollio', name: 'Enrollio', sub: 'Team inbox & enquiries', url: 'https://app.enrollio.ai/v2/location/pTaKXkz0rG3PRUXsLmxo/conversations/conversations/QCP6w99ANHFU98FCSCeB?category=team-inbox&tab=all', icon: 'people', color: '#A98BC5',
    about: 'Reply to new family enquiries, trial bookings and info pack requests.',
    links: [['Book a trial page', 'https://join.theavenue.net.au/trial-booking'], ['Info pack request page', 'https://join.theavenue.net.au/info-pack-request'], ['FAQ', 'https://www.theavenue.net.au/pages/faq']],
  },
];
export const toolOf = (id: string): Tool | undefined => TOOLS.find(t => t.id === id);
