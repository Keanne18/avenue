/** Kinds of calendar marker a comms event produces. */
export type Kind = 'ev' | 'prep' | 'send' | 'band' | 'fol' | 'due';
/** Marker kinds that can be ticked off as done. */
export type DoneKind = Exclude<Kind, 'ev'>;
/** The date fields on a comms event, one per marker kind. */
export type CommDateField = 'eventDate' | 'prepDate' | 'sendDate' | 'bandDate' | 'followDate' | 'dueDate';
export type View = 'day' | 'week' | 'month';

/** A family communication: event, email, BAND post and their send dates. */
export interface Comm {
  id: string;
  title: string;
  eventDate?: string;
  eventEnd?: string;
  eventNote?: string;
  audience?: string;
  channel?: string;
  band?: string;
  status?: string;
  prepDate?: string;
  sendDate?: string;
  bandDate?: string;
  followDate?: string;
  dueDate?: string;
  deadline?: string;
  template?: string;
  subject?: string;
  body?: string;
  bandPost?: string;
  notes?: string;
  /** Colour label id (see Label). */
  label?: string;
  done?: Partial<Record<Kind, boolean>>;
  /** Files to attach when the email is sent (see attach.ts). */
  attachments?: { path: string; name: string; size: number; type: string; at: string; thumb?: string }[];
}
/** Every text field the comms editor reads and writes. */
export type CommTextField = Exclude<keyof Comm, 'id' | 'done' | 'attachments'>;

export interface Template {
  id: string;
  name: string;
  channel: string;
  lead: string;
  checklist: string;
  subject: string;
  body: string;
  /** BAND post wording for this template. */
  bandPost?: string;
  docUrl?: string;
}

export interface LinkItem {
  id: string;
  title: string;
  url: string;
  group: string;
}

export interface Calendar {
  id: string;
  name: string;
  color: string;
  /** Sits under this calendar in the sidebar (a built-in one like "tasks", or one of yours). */
  parent?: string;
}

export interface CalEvent {
  id: string;
  title: string;
  cal: string;
  date: string;
  endDate?: string;
  allDay?: boolean;
  start?: string;
  end?: string;
  notes?: string;
  label?: string;
}

export type BookingStatus = 'Booked' | 'Tentative' | 'Cancelled';

export interface Booking {
  id: string;
  teacher: string;
  teacherName?: string;
  student: string;
  studio: string;
  date: string;
  start: string;
  end: string;
  rate: number | '';
  status: BookingStatus | string;
  notes: string;
  label?: string;
  /** 'hire' = someone from outside renting the studio (no teacher or student). */
  kind?: 'hire';
  hirer?: string;
  reason?: string;
}

export interface Teacher {
  id: string;
  name: string;
  /** Price for one lesson of `per` minutes. */
  rate: number | '';
  /** Lesson length the rate is for, in minutes (default 60). */
  per?: number;
  /** Price per lesson, by lesson length in minutes ('30', '45', '60', '120'). */
  rates?: Record<string, number>;
  /** Dance styles / areas they teach, e.g. Lyrical, Jazz, Technique. */
  skills?: string[];
  color: string;
}

/** A named colour for tagging events, like Google Calendar's event colours. */
export interface Label {
  id: string;
  name: string;
  color: string;
  order: number;
  /** "b" = a studio booking label; anything else = a calendar event / comms label. */
  scope?: 'b';
}

/** One thing drawn on the calendar, whatever it came from. */
export interface CalItem {
  /** h = holiday, m = comms marker, b = booking, e = custom event */
  src: 'h' | 'm' | 'b' | 'e';
  id?: string;
  k?: Kind;
  d: string;
  allDay: boolean;
  start?: string;
  end?: string;
  title: string;
  sub?: string;
  color: string;
  done?: boolean;
  tent?: boolean;
  /** Colour of the event's label, shown as a dot when the chip keeps its own colour. */
  dot?: string;
  lane?: number;
  lanes?: number;
}

export interface Marker {
  d: string;
  k: Kind;
  c: Comm;
}

export interface DragState {
  s: 'm' | 'b' | 'e';
  id: string;
  k: Kind | '';
  d: string;
  dy: number;
}

export interface FormState {
  type: 'b' | 'e';
  id: string;
}

/** What survives a live page update. */
export interface HotState {
  cur?: string;
  view?: View;
  editing?: Comm | null;
  form?: { type: 'b'; data: Booking } | { type: 'e'; data: CalEvent } | null;
}

/* ---------- Claude artifact runtime ---------- */
export interface DocSnapshot {
  id: string;
  data(): Record<string, unknown>;
}
export interface QuerySnapshot {
  docs: DocSnapshot[];
}
export interface DocRef {
  set(data: unknown): Promise<void>;
  delete(): Promise<void>;
}
export interface CollectionRef {
  onSnapshot(next: (s: QuerySnapshot) => void, error?: (e: unknown) => void): () => void;
}
export interface Db {
  doc(path: string): DocRef;
  collection(name: string): CollectionRef;
}
export interface ClaudeRuntime {
  use?(name: 'db'): Promise<Db | null | undefined>;
  hot?: {
    snapshot?(fn: () => HotState): void;
    ready?(fn: (d: HotState | undefined) => void): void;
  };
}
export interface ExportDetail {
  setRows(selector: string, rows: Record<string, unknown>[]): void;
}

declare global {
  interface Window {
    claude?: ClaudeRuntime;
  }
}
