import type { CommDateField, DoneKind, Kind } from './types';
import { ymd } from './utils';

export const TODAY = ymd(new Date());
/** Week/day view: first hour, last hour, pixels per hour. */
export const H0 = 6, H1 = 22, PX = 48;

export const HOL: [string, string][] = [
  ['2026-12-25', 'Christmas Day'], ['2026-12-26', 'Boxing Day'], ['2027-01-01', "New Year's Day"],
  ['2027-01-26', 'Australia Day'], ['2027-03-26', 'Good Friday'], ['2027-03-27', 'Easter Saturday'],
  ['2027-03-28', 'Easter Sunday'], ['2027-03-29', 'Easter Monday'], ['2027-04-25', 'Anzac Day'],
  ['2027-04-26', 'Additional Day (Anzac)'], ['2027-06-14', "King's Birthday"], ['2027-08-02', 'Bank Holiday'],
  ['2027-10-04', 'Labour Day'], ['2027-12-25', 'Christmas Day'], ['2027-12-26', 'Boxing Day'],
];
export const holMap: Record<string, string> = Object.fromEntries(HOL);

export const KINDS: [Kind, string, CommDateField][] = [
  ['ev', 'Event', 'eventDate'], ['prep', 'Draft email', 'prepDate'], ['send', 'Send email', 'sendDate'],
  ['band', 'BAND post', 'bandDate'], ['fol', 'Follow-up', 'followDate'], ['due', 'Due', 'dueDate'],
];
export const KL = Object.fromEntries(KINDS.map(k => [k[0], k[1]])) as Record<Kind, string>;
export const KF = Object.fromEntries(KINDS.map(k => [k[0], k[2]])) as Record<Kind, CommDateField>;
export const KC: Record<Kind, string> = { ev: '#A98BC5', prep: '#8fb6d6', send: '#477DA8', band: '#D77BA9', fol: '#e0b14c', due: '#c8506b' };
export const DONE_KINDS: readonly DoneKind[] = ['prep', 'send', 'band', 'fol', 'due'];

export const PAL: [string, string][] = [
  ['#A98BC5', 'Purple'], ['#477DA8', 'Blue'], ['#D77BA9', 'Rose'], ['#E9A8C5', 'Blush'], ['#17243A', 'Navy'],
  ['#5FA8A0', 'Teal'], ['#E0B14C', 'Gold'], ['#C8506B', 'Berry'], ['#8fb6d6', 'Sky'],
];
export const BASE: [string, string, string][] = [
  ['comms', 'Event Comms', '#A98BC5'], ['tasks', 'Tasks – emails & BAND', '#477DA8'], ['bookings', 'Studio Bookings', '#5FA8A0'],
];

/** [group, title, subtitle, url] */
export const STATIC_LINKS: [string, string, string, string][] = [
  ['Studio documents', '2027 Pricing', 'Canva', 'https://www.canva.com/design/DAHZ0rA80Ag/xwgxpTdWe6f5G4wj1UD2rw/view'],
  ['Studio documents', '2027 Timetable', 'Canva', 'https://www.canva.com/design/DAHXmhh3-yk/j0Hev3AAYbebKjA4blRKLQ/view'],
  ['Studio documents', '2027 Info Pack', 'Canva', 'https://www.canva.com/design/DAHZ70YUpFY/_p0X_L9KFx0RsTVrYf8EEg/view'],
  ['Studio documents', 'The Avenue Staff Hub', 'Google Sites', 'https://sites.google.com/scalrgroup.com/theavestaffhub/home'],
  ['Studio website', 'Home page', 'theavenue.net.au', 'https://www.theavenue.net.au/'],
  ['Studio website', 'Book a trial', 'join.theavenue.net.au', 'https://join.theavenue.net.au/trial-booking'],
  ['Studio website', 'Info pack request', 'join.theavenue.net.au', 'https://join.theavenue.net.au/info-pack-request'],
  ['Studio website', 'Preschool timetable', 'theavenue.net.au', 'https://www.theavenue.net.au/pages/preschool'],
  ['Studio website', 'School-age timetable', 'theavenue.net.au', 'https://www.theavenue.net.au/pages/recreational'],
  ['Studio website', 'FAQ', 'theavenue.net.au', 'https://www.theavenue.net.au/pages/faq'],
  ['Studio website', 'Child Safety Commitment', 'theavenue.net.au', 'https://www.theavenue.net.au/pages/child-safety-commitment'],
  ['Studio website', 'Contact page', 'theavenue.net.au', 'https://www.theavenue.net.au/pages/contact'],
  ['Studio tools', 'BAND', 'band.us', 'https://www.band.us/'],
  ['Studio tools', 'Outlook', 'Sophie inbox', 'https://outlook.cloud.microsoft/mail/'],
  ['Studio tools', 'SCALR portal', 'Tasks from Sophie', 'https://portal.scalrgroup.com/'],
  ['Studio tools', 'Bitwarden', 'Password manager', 'https://vault.bitwarden.com/'],
  ['Studio tools', 'Facebook page', 'facebook.com', 'https://www.facebook.com/theavenueperformancestudio/'],
  ['Studio tools', 'Instagram', 'instagram.com', 'https://www.instagram.com/theavenue_performancestudio/'],
  ['Studio tools', 'Dance Studio Pro', 'Classes & family emails', 'https://app.gostudiopro.com/apps/classes.php'],
  ['Studio tools', 'Enrollio', 'Team inbox', 'https://app.enrollio.ai/v2/location/pTaKXkz0rG3PRUXsLmxo/conversations/conversations/QCP6w99ANHFU98FCSCeB?category=team-inbox&tab=all'],
  ['Studio tools', 'Sutherland Shire Booking', 'Community venue hire', 'https://www.sutherlandshire.nsw.gov.au/play-and-explore/venues-and-facilities/book-a-community-venue'],
];
