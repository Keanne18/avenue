/* Sign-in, roles and the owner's user tools.
   The website only hides what a role can't use; the real lock is in the database (see
   supabase/users-and-roles.sql), so nobody can read or change data they're not allowed to. */
import { supabase } from './supabase';

export type Role = 'owner' | 'admin' | 'staff' | 'teacher';
export interface Member { email: string; name: string; role: Role; teacher_id?: string | null; active: boolean }
export const ROLE_INFO: Record<Role, [string, string]> = {
  owner: ['Owner', 'Everything, plus adding people and choosing their role'],
  admin: ['Admin', 'Everything except managing users'],
  staff: ['Staff', 'Calendar, bookings, to-do, comms and resources – no teacher prices'],
  teacher: ['Teacher', 'The Events Calendar (view only, except their own lessons) and The Avenue Staff Hub'],
};

const $ = <T extends HTMLElement = HTMLElement>(q: string): T => document.querySelector<T>(q)!;
const show = (el: HTMLElement, on: boolean): void => { el.classList.toggle('hide', !on); };

/** Who's using the hub. Without Supabase (offline preview) you're the owner. */
export async function signIn(): Promise<Member> {
  const sb = supabase();
  if (!sb) {
    const w = window as unknown as { __hqRole?: Role; __hqTeacher?: string };
    return { email: 'preview@local', name: 'Preview', role: w.__hqRole || 'owner', teacher_id: w.__hqTeacher || null, active: true };
  }
  document.body.classList.add('locked');
  for (;;) {
    const { data } = await sb.auth.getSession();
    if (!data.session) await askForPassword();
    const email = (await sb.auth.getUser()).data.user?.email?.toLowerCase() || '';
    const { data: m } = await sb.from('members').select('email,name,role,teacher_id,active').ilike('email', email).maybeSingle();
    if (m && m.active) {
      document.body.classList.remove('locked');
      $('#login').classList.add('hide');
      return m as Member;
    }
    await noAccess(email);
  }
}

function askForPassword(): Promise<void> {
  const sb = supabase()!;
  const box = $('#login'), form = $<HTMLFormElement>('#lgForm'), err = $('#lgErr'), btn = $<HTMLButtonElement>('#lgBtn');
  show(box, true); show(form, true); show($('#lgNo'), false);
  err.textContent = '';
  setTimeout(() => $<HTMLInputElement>('#lgEmail').focus(), 50);
  return new Promise(done => {
    form.onsubmit = async e => {
      e.preventDefault();
      err.textContent = '';
      // phones sometimes slip in quote marks, spaces or a capital letter (autofill, paste, keyboard): tidy them away
      const box = $<HTMLInputElement>('#lgEmail');
      const email = box.value.replace(/[\s"'“”‘’`<>]/g, '').toLowerCase();
      box.value = email;
      if (!/^[^@]+@[^@]+\.[^@]+$/.test(email)) { err.textContent = 'Type your email address, like name@example.com'; box.focus(); return; }
      if (!$<HTMLInputElement>('#lgPw').value) { err.textContent = 'Type your password'; $<HTMLInputElement>('#lgPw').focus(); return; }
      btn.disabled = true; btn.textContent = 'Signing in…';
      const { error } = await sb.auth.signInWithPassword({ email, password: $<HTMLInputElement>('#lgPw').value });
      btn.disabled = false; btn.textContent = 'Sign in';
      if (error) { err.textContent = /invalid/i.test(error.message) ? 'That email or password isn’t right. Try again?' : error.message; return; }
      $<HTMLInputElement>('#lgPw').value = '';
      done();
    };
  });
}

function noAccess(email: string): Promise<void> {
  const box = $('#login');
  show(box, true); show($<HTMLFormElement>('#lgForm'), false); show($('#lgNo'), true);
  $('#lgNoMail').textContent = email;
  return new Promise(done => {
    $('#lgOut').onclick = async () => { await supabase()!.auth.signOut(); done(); };
  });
}

export async function signOut(): Promise<void> {
  await supabase()?.auth.signOut();
  location.reload();
}
export async function changePassword(pw: string): Promise<string | null> {
  const sb = supabase();
  if (!sb) return 'Not connected';
  const { error } = await sb.auth.updateUser({ password: pw });
  return error ? error.message : null;
}

/* ---------- owner tools ---------- */
/** Offline preview only (no database): a pretend list, so the Users page can be tried out. */
const offlineMembers = (): Member[] => ((window as unknown as { __hqMembers?: Member[] }).__hqMembers ??= []);
export async function listMembers(): Promise<Member[]> {
  const sb = supabase();
  if (!sb) return [...offlineMembers()];
  const { data } = await sb.from('members').select('email,name,role,teacher_id,active');
  return ((data || []) as Member[]).sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email, 'en-AU', { sensitivity: 'base' }));
}
export async function updateMember(email: string, patch: Partial<Member>): Promise<string | null> {
  const sb = supabase();
  if (!sb) { const m = offlineMembers().find(x => x.email === email); if (m) Object.assign(m, patch); return null; }
  const { error } = await sb.from('members').update(patch).eq('email', email);
  return error ? friendly(error.message) : null;
}
/** Calls a server helper (Edge Function); returns its answer or { error }. */
export async function callFn(name: 'admin-users' | 'outlook-sync', body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const sb = supabase();
  if (!sb) return { error: 'Not connected' };
  const { data, error } = await sb.functions.invoke(name, { body });
  if (error) {
    let msg = error.message;
    try { const j = await (error as { context?: Response }).context?.json(); if (j?.error) msg = j.error; } catch { /* keep msg */ }
    return { error: /Failed to send|not found|404/i.test(msg) ? `The “${name}” helper isn’t set up on Supabase yet.` : friendly(msg) };
  }
  return (data || {}) as Record<string, unknown>;
}
const friendly = (m: string): string => (/at least one active owner/i.test(m) ? 'There must always be at least one owner.' : m);
