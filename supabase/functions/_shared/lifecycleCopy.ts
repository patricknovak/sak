// The words of Super Pools' lifecycle emails (migration 395; the studio's pattern is planetterrian.com
// docs/lifecycle-email.md). Kept apart from the sending so a test can read every email: its one link, its tags, its
// footer and its vocabulary (never a wagering word: the public line is free to play, Supercoins, never money).
//
// Every step here is an account step: one fact about a pool the person is in, one link that does the thing, no offer.
// Each is listed with its status in docs/LIFECYCLE-EMAIL.md; Patrick approves a step there before it is enabled.

export interface LifecycleRow {
  id: number; status: string; email: string; unsub: string; sequence: string; step: string; league: number;
  pool?: string; slug?: string; name?: string | null; members?: number; invite?: string | null;
  game?: string | null; round?: string | null; locks_at?: string | null;
}
export interface Rendered { subject: string; text: string; html: string; unsubscribe: string; campaign: string }

const APP = 'https://app.superpoolsai.com';
// the studio's attribution convention 1.1: source is the brand, medium lifecycle, campaign sp_lc_<sequence>,
// content the step. Never a person, an address or an id.
export const campaignOf = (sequence: string) => `sp_lc_${sequence}`;
export function poolLink(r: Pick<LifecycleRow, 'slug' | 'sequence' | 'step'>, page = ''): string {
  const q = new URLSearchParams({ utm_source: 'superpools', utm_medium: 'lifecycle', utm_campaign: campaignOf(r.sequence), utm_content: r.step });
  // the tags sit before the hash, where the app reads them; the pool is in the hash, where the app routes
  return `${APP}/?${q}#/p/${encodeURIComponent(r.slug ?? '')}${page}`;
}
// the link a host forwards: the pool's own short invite link, which unfurls in a group chat with the pool's picture
export const inviteLink = (code: string) => `${APP}/j/${encodeURIComponent(code)}`;
export const unsubscribeLink = (email: string, sig: string) => `${APP}/u?${new URLSearchParams({ e: email, s: sig })}`;

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
const first = (name?: string | null) => (name ?? '').trim().split(/\s+/)[0] || '';
const hi = (name?: string | null) => (first(name) ? `Hi ${first(name)},` : 'Hi there,');
// a subject fits a phone's one line: a long pool name is shortened, never the sentence around it
const short = (pool: string, room: number) => (pool.length <= room ? pool : `${pool.slice(0, Math.max(8, room - 1)).trimEnd()}…`);

// when the picks lock, in Eastern time (the product's clock), as a person says it: "Sunday at 1:00 PM ET"
export function lockTime(iso?: string | null): string {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return 'soon';
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', weekday: 'long' }).format(d);
  const time = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Toronto', hour: 'numeric', minute: '2-digit' }).format(d);
  return `${day} at ${time} ET`;
}

interface Body { subject: string; lines: string[]; cta: string; link: string; after?: string[]; why: string }

function body(r: LifecycleRow): Body | null {
  const pool = r.pool ?? 'your pool';
  const others = Math.max(0, (r.members ?? 1) - 1);
  switch (r.step) {
    case 'picks_lock':
      return {
        subject: `Your picks in ${short(pool, 22)} lock ${lockTime(r.locks_at).split(' at ')[0]}`,
        lines: [
          hi(r.name),
          `${r.round ? `${r.round} of ` : ''}${r.game ?? 'your pool\'s game'} in ${pool} locks ${lockTime(r.locks_at)}, and your picks aren't in yet.`,
          'It takes about a minute.',
        ],
        cta: 'Make your picks', link: poolLink(r),
        why: `You're getting this because you're a member of ${pool} on Super Pools and a pick is about to lock.`,
      };
    case 'invite_reminder': {
      const state = others === 0 ? `${pool} is set up and waiting, and so far you're the only one in it.`
        : `${pool} has ${others === 1 ? 'one friend' : `${others} friends`} in it besides you. One more and it's a race.`;
      return {
        subject: others === 0 ? `${short(pool, 26)} is ready for its first invite` : `${short(pool, 30)} is one invite from a race`,
        lines: [hi(r.name), state,
          r.invite ? 'Here is its invite link. Paste it into the group chat and anyone who taps it has a seat, with just a name:' : 'Open the pool and tap Invite to get its link for the group chat. Anyone who taps it has a seat, with just a name.'],
        cta: r.invite ? inviteLink(r.invite) : 'Open your pool', link: r.invite ? inviteLink(r.invite) : poolLink(r),
        after: r.invite ? [`Your pool: ${poolLink(r)}`] : undefined,
        why: `You're getting this because you started ${pool} on Super Pools.`,
      };
    }
    case 'invite_last_call':
      return {
        subject: `Still want ${short(pool, 22)} to get going?`,
        lines: [hi(r.name),
          `${pool} is ${others === 0 ? 'still waiting for its first member' : `at ${others + 1} people`}. Pools come alive at three or more, when there is a table worth watching.`,
          r.invite ? 'This is the invite link, ready to paste wherever your group talks:' : 'Open the pool and tap Invite to get its link.',
          ],
        cta: r.invite ? inviteLink(r.invite) : 'Open your pool', link: r.invite ? inviteLink(r.invite) : poolLink(r),
        after: [...(r.invite ? [`Your pool: ${poolLink(r)}`] : []), 'This is the last reminder about this pool.'],
        why: `You're getting this because you started ${pool} on Super Pools.`,
      };
    case 'first_call':
      return {
        subject: `Your seat in ${short(pool, 20)} is waiting on a first call`,
        lines: [hi(r.name),
          `You joined ${pool}${(r.members ?? 0) > 1 ? ` with ${others} ${others === 1 ? 'other' : 'others'}` : ''}, and you haven't made a call yet. The table only counts people who have.`,
          'Your first one takes a tap.'],
        cta: 'Make your first call', link: poolLink(r),
        why: `You're getting this because you joined ${pool} on Super Pools.`,
      };
    default:
      return null;
  }
}

/** One email, ready to send. `address` is the sender's postal address (the law asks for one in every email). */
export function render(r: LifecycleRow, address: string): Rendered | null {
  const b = body(r);
  if (!b) return null;
  const unsubscribe = unsubscribeLink(r.email, r.unsub);
  const bare = b.cta === b.link;   // the invite link is shown as itself, so it can be copied
  const foot = [b.why, `Stop these emails: ${unsubscribe}`, `Super Pools, Planetterrian Ventures Inc., ${address}`];
  const text = [...b.lines, bare ? b.link : `${b.cta}: ${b.link}`, ...(b.after ?? []), 'Free to play. Supercoins, never money.', '', ...foot].join('\n\n').replace(/\n{3,}/g, '\n\n');
  const p = (s: string) => `<p style="margin:0 0 14px">${esc(s).replace(/(https:\/\/[^\s<]+)/g, '<a href="$1" style="color:#0b63ce">$1</a>')}</p>`;
  const button = bare
    ? `<p style="margin:0 0 14px;padding:12px 14px;background:#f1f5f9;border-radius:10px;font-family:ui-monospace,Menlo,monospace;font-size:14px;word-break:break-all"><a href="${esc(b.link)}" style="color:#0f172a;text-decoration:none">${esc(b.link)}</a></p>`
    : `<p style="margin:4px 0 18px"><a href="${esc(b.link)}" style="display:inline-block;background:#f7c548;color:#05080f;font-weight:700;text-decoration:none;padding:12px 20px;border-radius:10px">${esc(b.cta)}</a></p>`;
  const html = `<!doctype html><html lang="en"><body style="margin:0;background:#ffffff;color:#0f172a;font:16px/1.5 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif">
<div style="max-width:520px;margin:0 auto;padding:24px 20px">
<p style="margin:0 0 18px;font-weight:800;letter-spacing:.5px;font-style:italic"><span style="color:#b8860b">SUPER</span> POOLS</p>
${b.lines.map(p).join('\n')}
${button}
${(b.after ?? []).map(p).join('\n')}
<p style="margin:0 0 14px;color:#475569">Free to play. Supercoins, never money.</p>
<hr style="border:0;border-top:1px solid #e2e8f0;margin:22px 0 14px">
<p style="margin:0 0 6px;color:#64748b;font-size:12px">${esc(b.why)}</p>
<p style="margin:0 0 6px;color:#64748b;font-size:12px"><a href="${esc(unsubscribe)}" style="color:#64748b">Stop these emails</a></p>
<p style="margin:0;color:#64748b;font-size:12px">Super Pools, Planetterrian Ventures Inc., ${esc(address)}</p>
</div></body></html>`;
  return { subject: b.subject, text, html, unsubscribe, campaign: campaignOf(r.sequence) };
}

/** Every step the database can plan, for the test and the docs. */
export const STEPS = ['picks_lock', 'invite_reminder', 'invite_last_call', 'first_call'] as const;
