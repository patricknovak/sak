// A calendar file (RFC 5545) from a list of moments: what a pool's "Add to calendar" hands the phone. Plain and free
// of imports so the test can run it (supabase/tests/calendar.test.mjs).
export interface CalEvent {
  uid: string;            // stable per deadline, so adding the file twice updates rather than doubles
  title: string;
  start: Date;
  minutes?: number;       // how long it shows for; a deadline is a moment, drawn as a quarter hour
  note?: string;
  url?: string;
  alarm?: number;         // minutes before, for the calendar's own reminder
}

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
// commas, semicolons, backslashes and new lines are the format's own punctuation
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
// no line longer than 75 bytes: a long one continues on the next, after a space
function fold(line: string) {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = '', size = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (size + n > (out.length ? 74 : 75)) { out.push(cur); cur = ''; size = 0; }
    cur += ch; size += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

// refreshHours is for a calendar a phone subscribes to (worker/calendar.ts): how often its app should read it again
export function ics(name: string, events: CalEvent[], now = new Date(), opts: { refreshHours?: number } = {}): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Super Pools//superpoolsai.com//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${esc(name)}`];
  if (opts.refreshHours) lines.push(`REFRESH-INTERVAL;VALUE=DURATION:PT${opts.refreshHours}H`, `X-PUBLISHED-TTL:PT${opts.refreshHours}H`);
  for (const e of events) {
    lines.push('BEGIN:VEVENT', `UID:${esc(e.uid)}`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(e.start)}`,
      `DTEND:${stamp(new Date(e.start.getTime() + (e.minutes ?? 15) * 60_000))}`, `SUMMARY:${esc(e.title)}`);
    // the link goes in the words too: some calendars (Google's among them) leave URL out when they take a file in
    const words = [e.note, e.url].filter(Boolean).join('\n\n');
    if (words) lines.push(`DESCRIPTION:${esc(words)}`);
    if (e.url) lines.push(`URL:${e.url}`);
    if (e.alarm) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(e.title)}`, `TRIGGER:-PT${e.alarm}M`, 'END:VALARM');
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

// where a lock's picks are made, inside the pool
export const lockPath = (l: { game: number; kind?: string }) => (l.kind === 'survivor' ? '/survivor' : l.kind === 'score' ? '/predictor' : `/picks?g=${l.game}`);

// A pool's deadlines for the calendar: every pick that locks (pool_ahead's locks) and every question that closes.
// Questions closing at the same minute are one entry, so a ballot of twenty isn't twenty reminders.
export function poolDeadlines(pool: { id: number; name: string }, locks: { game: number; title: string; round: string; at: string; matches?: number }[],
  questions: { id: number; title: string; closes_at: string }[], link: (path: string) => string, lockPath: (l: { game: number; kind?: string }) => string, now = Date.now()): CalEvent[] {
  const out: CalEvent[] = [];
  const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
  for (const l of locks) {
    const at = new Date(l.at);
    if (!(at.getTime() > now)) continue;
    out.push({ uid: `lock-${pool.id}-${l.game}-${at.getTime()}@superpoolsai.com`, start: at, alarm: 60,
      title: `Picks lock: ${l.title}`, url: link(lockPath(l)),
      note: `${cap(l.round)} locks now in ${pool.name}${l.matches && l.matches > 1 ? `, ${l.matches} to pick` : ''}. Get your picks in before this.` });
  }
  const by = new Map<number, typeof questions>();
  for (const q of questions) {
    const t = Math.floor(new Date(q.closes_at).getTime() / 60_000) * 60_000;
    if (!(t > now)) continue;
    by.set(t, [...(by.get(t) ?? []), q]);
  }
  for (const [t, qs] of by) {
    out.push({ uid: `close-${pool.id}-${t}@superpoolsai.com`, start: new Date(t), alarm: 60, url: link('/picks'),
      title: qs.length === 1 ? `Closes: ${qs[0].title}` : `${qs.length} questions close in ${pool.name}`,
      note: qs.length === 1 ? `This question closes now in ${pool.name}. Make your call before this.` : qs.slice(0, 12).map((q) => q.title).join('\n') + (qs.length > 12 ? `\nand ${qs.length - 12} more` : '') });
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime());
}

// A fantasy league's dates for the calendar: keepers due, draft night, the trade deadline; only the ones still ahead.
export function leagueDates(l: { id: number; name: string; keeper_deadline?: string | null; draft_at?: string | null; trade_deadline?: string | null; pick_seconds?: number; draft_rounds?: number },
  link: (path: string) => string, now = Date.now()): CalEvent[] {
  const out: CalEvent[] = [];
  const add = (key: string, at: string | null | undefined, e: Omit<CalEvent, 'uid' | 'start'>) => {
    if (!at) return;
    const d = new Date(at);
    if (!(d.getTime() > now)) return;
    out.push({ uid: `${key}-${l.id}-${d.getTime()}@superpoolsai.com`, start: d, ...e });
  };
  add('keepers', l.keeper_deadline, { title: `Keepers due: ${l.name}`, alarm: 24 * 60, url: link('/keepers'), note: 'Your keepers are locked in at this time.' });
  add('draft', l.draft_at, { title: `Draft night: ${l.name}`, minutes: 180, alarm: 60, url: link('/draft'),
    note: `${l.draft_rounds ? `${l.draft_rounds} rounds` : 'The draft'}${l.pick_seconds ? `, ${l.pick_seconds} seconds a pick` : ''}. The draft room opens in the app.` });
  add('trades', l.trade_deadline, { title: `Trade deadline: ${l.name}`, alarm: 24 * 60, url: link('/trades'), note: 'No trades are made after this.' });
  return out.sort((a, b) => a.start.getTime() - b.start.getTime());
}
