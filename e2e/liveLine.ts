import type { Page } from './fixtures';

// The live line, stood in for as the server keeps it (docs/DEVELOPMENT.md §9.168). A line that asks to hear a table move is
// answered once the database is listening, or at once when it doesn't ask to wait (`wait`), and then told by a message of its
// own how that went. One table that isn't on the live line, or a league named by a stranger, and all of it is turned down.
// It can be told to pass on a row that moved, to keep everybody waiting, to turn everybody down, and to drop.
// And a line is a member's or a stranger's, as the server keeps it (§9.190): `estrange` makes every open line a stranger's, the
// way the library does when it hands them the site's public key, and a stranger's line is told of a row that moved only that it
// may not read it, with no row. A sign-in handed to a line after it opened is kept (`given`), and the line is from then on
// whose that sign-in is (`member` says; without it, the member's), unless the server is `deaf` to it.
type Change = { id: number; event: string; table: string; filter?: string };
type Join = { topic: string; token: string | undefined; given: string[]; stranger: boolean; tables: string[]; said: 'yes' | 'no'; changes: Change[]; say: (event: string, payload: unknown) => void };
const ON_IT = new Set(['league_rules', 'teams', 'notifications', 'games', 'rosters', 'draft_picks', 'draft_state', 'transactions', 'player_status', 'stats_gen', 'messages', 'reactions', 'chat_reads', 'trades', 'trade_block', 'markets', 'market_bets', 'bets', 'bet_entries', 'coin_ledger', 'pool_markets', 'pool_trades', 'lounge_messages']);

export async function liveLine(page: Page, as: { member?: (token: string | undefined) => boolean } = {}) {
  const at = { up: true, waits: false, refuses: false, deaf: false, turned: 0, joins: [] as Join[] };
  let ids = 0, queue: (() => void)[] = [];
  const soon = (f: () => void) => { if (at.waits) queue.push(f); else setTimeout(f, 0); };
  const open = new Set<{ close: () => void; joins: Join[] }>();
  await page.routeWebSocket(/realtime/, (ws) => {
    if (!at.up) { void ws.close(); return; }
    let on = true;
    const me = { close: () => { on = false; open.delete(me); void ws.close(); }, joins: [] as Join[] };
    open.add(me);
    ws.onClose(() => { on = false; open.delete(me); });
    ws.onMessage((m) => {
      if (typeof m !== 'string') return; // a broadcast (somebody is typing) goes as bytes, and wants no answer
      const j = JSON.parse(m), listed = Array.isArray(j);
      const [joined, ref, topic, event, payload] = listed ? j : [j.join_ref, j.ref, j.topic, j.event, j.payload];
      const say = (e: string, p: unknown, to = null as unknown) => { if (on) ws.send(JSON.stringify(listed ? [joined, to, topic, e, p] : { join_ref: joined, ref: to, topic, event: e, payload: p })); };
      const changes = event === 'phx_join' ? ((payload?.config?.postgres_changes ?? []) as Change[]).map((c) => ({ ...c, id: ++ids })) : [];
      const yes = () => say('phx_reply', { status: 'ok', response: changes.length ? { postgres_changes: changes } : {} }, ref);
      if (event === 'phx_leave') me.joins = me.joins.filter((x) => x.topic !== topic);
      if (event === 'access_token') for (const x of me.joins) if (x.topic === topic) { x.given.push(String(payload?.access_token)); if (!at.deaf) x.stranger = !!as.member && !as.member(payload?.access_token); }
      if (!changes.length) { yes(); return; }
      const token = payload.access_token as string | undefined, member = as.member ? as.member(token) : true;
      const no = at.refuses ? changes[0] : changes.find((c) => !ON_IT.has(c.table) || (c.filter?.startsWith('league_id') && !member));
      const why = `Unable to subscribe to changes with given parameters. Please check Realtime is enabled for the given connect parameters: [event: ${no?.event}, schema: public, table: ${no?.table}, filters: [], select: nil]`;
      const join: Join = { topic, token, given: [], stranger: !member, tables: [...new Set(changes.map((c) => c.table))], said: no ? 'no' : 'yes', changes, say };
      at.joins.push(join);
      const hears = () => { if (!no) me.joins.push(join); };
      if (payload.config.postgres_changes_options?.wait) soon(() => { hears(); if (no) say('phx_reply', { status: 'error', response: { reason: `RealtimeDisabledForConfiguration: ${why}` } }, ref); else yes(); });
      else { yes(); soon(() => { hears(); say('system', { status: no ? 'error' : 'ok', extension: 'postgres_changes', channel: topic, message: no ? why : 'Subscribed to PostgreSQL' }); }); }
    });
  });
  return {
    at,
    drop: () => { at.up = false; for (const c of [...open]) c.close(); },
    back: () => { at.up = true; },
    answer: () => { at.waits = false; const all = queue; queue = []; for (const f of all) f(); },
    // a row of a table moved: everyone who listens to it hears, and a stranger's line hears only that it may not read it
    // (the notice as the database sends it: no row, no columns, no time). Answers how many were told the row
    tell: (table: string, type: 'INSERT' | 'UPDATE', record: Record<string, unknown>) => {
      let told = 0;
      for (const c of open) for (const j of c.joins) {
        const heard = j.changes.filter((x) => x.table === table && (x.event === '*' || x.event === type)).map((x) => x.id);
        if (!heard.length) continue;
        if (j.stranger) { at.turned++; j.say('postgres_changes', { ids: heard, data: { schema: 'public', table, type, errors: ['Error 401: Unauthorized'] } }); continue; }
        told++;
        j.say('postgres_changes', { ids: heard, data: { schema: 'public', table, type, commit_timestamp: new Date().toISOString(), columns: Object.keys(record).map((name) => ({ name, type: 'text' })), record, old_record: {}, errors: null } });
      }
      return told;
    },
    estrange: () => { for (const c of open) for (const j of c.joins) j.stranger = true; },
    // the sign-ins handed to the open lines that listen to a table, after they opened
    given: (table: string) => [...open].flatMap((c) => c.joins).filter((j) => j.tables.includes(table)).flatMap((j) => j.given),
  };
}
