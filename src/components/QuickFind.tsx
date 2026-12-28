// Find anything (docs/DEVELOPMENT.md §9.111): one box that jumps to a page, a pool's question, a GM's team, a player's
// card, another of the member's pools or a club's fan zone. It opens at the top of the screen, so on a phone the answers sit above the
// keyboard, and it searches what the page already has: the layout's own list of pages, the store's teams and players
// (a fantasy league only: a pool never loads the hockey tables for this), and the member's pools, read once when the
// box first opens. The matching is src/lib/quickFind.ts. Loaded the first time it is opened.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Flame, Layers, Search, Sparkles, type LucideIcon } from 'lucide-react';
import { useLeague } from '../lib/store';
import { usePlayerInfo } from '../lib/playerInfo';
import { rpc, supabase } from '../lib/supabase';
import { openPool } from '../lib/host';
import { bringFront, inFront } from '../lib/inFront';
import { NHL_TEAMS } from '../lib/format';
import { asksVoice, indexFind, quickFind, withRecent, type FindItem, type FindKind, type Recent } from '../lib/quickFind';
import { Headshot, TeamBadge } from './ui';
import { lead } from './Ico';

export type FindPage = { to: string; label: string; icon: LucideIcon; group?: string };
type Pool = { league_id: number; slug: string; name: string; kind: string; here: boolean };
type Row = FindItem & { league_id?: number; here?: boolean };

type Asked = { id: number; title: string; category: string | null; status: string; closes_at: string };

const HEAD: Record<FindKind, string> = { page: 'Pages', question: 'Questions', team: 'Teams', player: 'Players', pool: 'Your leagues and pools', club: 'Fan zones' };
const recentKey = (league: number | undefined) => `sp-find:${league ?? 0}`;
const readRecent = (league: number | undefined): Recent[] => {
  try { const v = JSON.parse(localStorage.getItem(recentKey(league)) ?? '[]'); return Array.isArray(v) ? v.filter((r) => r && typeof r.key === 'string' && typeof r.label === 'string') : []; } catch { return []; }
};

// `questions`: this league or pool asks questions (a pool always, a fantasy league once it has asked one)
export default function QuickFind({ open, onClose, pages, clubs, questions }: { open: boolean; onClose: () => void; pages: FindPage[]; clubs: boolean; questions: boolean }) {
  const store = useLeague();
  const { me, league, kind, teams, rosters, brand } = store;
  const fantasy = kind !== 'predict';
  // a pool has no players: asking the store for them would load the hockey tables
  const players = fantasy ? store.players : null;
  const playerInfo = usePlayerInfo();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  const [pools, setPools] = useState<Pool[] | null>(null);
  const [asked, setAsked] = useState<Asked[] | null>(null);
  const [recent, setRecent] = useState<Recent[]>([]);
  const box = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setQ(''); setAt(0); setRecent(readRecent(league?.league_id));
    const me = { close: onClose }, away = bringFront(me);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && inFront(me)) onClose(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const t = setTimeout(() => box.current?.focus(), 30);
    return () => { away(); clearTimeout(t); window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open, onClose, league?.league_id]);

  // the member's other leagues and pools, asked for once, the first time the box opens
  useEffect(() => {
    if (!open || pools || !me) return;
    let live = true;
    rpc<Partial<Pool>[]>('my_pools').then((d) => {
      if (live) setPools((d ?? []).flatMap((p) => (p.slug && p.name && p.league_id ? [{ league_id: p.league_id, slug: p.slug, name: p.name, kind: p.kind ?? 'predict', here: !!p.here }] : [])));
    }, () => { if (live) setPools([]); });
    return () => { live = false; };
  }, [open, pools, me?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // the pool's questions, read each time the box opens (a host may have asked one since); row-level security keeps
  // them to this league
  useEffect(() => {
    if (!open || !questions || !me) return;
    let live = true;
    supabase.from('pool_markets').select('id,title,category,status,closes_at').order('closes_at', { ascending: false }).limit(400)
      .then(({ data }) => { if (live) setAsked((data ?? []) as Asked[]); }, () => { if (live) setAsked([]); });
    return () => { live = false; };
  }, [open, questions, me?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const index = useMemo(() => {
    if (!open) return [];
    const rows: Row[] = pages.map((p) => ({ kind: 'page', key: p.to, label: p.label, words: p.group }));
    if (fantasy) {
      for (const t of teams) rows.push({ kind: 'team', key: String(t.id), label: t.name, sub: t.id === me?.id ? 'Your team' : `GM ${t.gm_name}`, words: `${t.abbrev} ${t.gm_name}`, weight: t.id === me?.id ? 10 : 0 });
      const owner = new Map(rosters.map((r) => [r.player_id, r.team_id]));
      const name = new Map(teams.map((t) => [t.id, t.name]));
      for (const p of players?.values() ?? []) {
        const o = owner.get(p.id);
        // a player on no NHL roster is findable only while someone still holds him
        if (o == null && p.status === 'unrostered') continue;
        rows.push({ kind: 'player', key: String(p.id), label: p.name,
          sub: [p.pos, p.nhl_team, o != null ? name.get(o) ?? 'Rostered' : 'Free agent'].filter(Boolean).join(' · '),
          words: p.nhl_team ? NHL_TEAMS[p.nhl_team] : '',
          weight: (o === me?.id ? 6 : o != null ? 3 : 0) + (p.rank ? Math.max(0, 4 - p.rank / 100) : 0) });
      }
    }
    const now = Date.now();
    for (const m of questions ? asked ?? [] : []) {
      const live = m.status === 'open' && new Date(m.closes_at).getTime() > now;
      rows.push({ kind: 'question', key: String(m.id), label: m.title,
        sub: [m.category, live ? 'Open' : m.status === 'open' ? 'Closed, waiting on the answer' : m.status === 'resolved' ? 'Settled' : 'Called off'].filter(Boolean).join(' · '),
        weight: live ? 8 : m.status === 'open' ? 5 : 1 });
    }
    for (const p of pools ?? []) rows.push({ kind: 'pool', key: p.slug, label: p.name, sub: p.here ? 'You are here' : p.kind === 'fantasy' ? 'Fantasy league' : 'Pool', league_id: p.league_id, here: p.here, weight: p.here ? 0 : 5 });
    if (clubs) for (const [abbr, city] of Object.entries(NHL_TEAMS)) rows.push({ kind: 'club', key: abbr, label: `${city} fan zone`, words: abbr });
    return indexFind(rows);
  }, [open, pages, fantasy, teams, rosters, players, pools, clubs, questions, asked, me?.id]);

  const groups = useMemo(() => quickFind(index, q), [index, q]);
  const typed = q.trim().length > 0;
  // before anything is typed: the last few things picked here, or a few pages to start from
  const idle: Row[] = useMemo(() => (recent.length ? recent.map((r) => ({ ...r })) : pages.slice(0, 5).map((p) => ({ kind: 'page' as const, key: p.to, label: p.label, words: p.group }))), [recent, pages]);
  const flat: Row[] = typed ? groups.flatMap((g) => g.items) : idle;
  // a question rather than a name: the last row hands it to the voice's private line, written in the box for the
  // member to send (the same hand-off Siri uses, §9.97); nothing is asked, paid for or posted from here
  const ask = typed && me ? asksVoice(q) : null;
  const rows = flat.length + (ask ? 1 : 0);
  useEffect(() => { setAt(0); }, [q]);
  useEffect(() => { list.current?.querySelector('[data-on="1"]')?.scrollIntoView({ block: 'nearest' }); }, [at]);

  if (!open) return null;

  const pick = (r: Row) => {
    const next = withRecent(recent, { kind: r.kind, key: r.key, label: r.label, ...(r.sub ? { sub: r.sub } : {}) });
    try { localStorage.setItem(recentKey(league?.league_id), JSON.stringify(next)); } catch { /* storage switched off: no recents */ }
    onClose();
    if (r.kind === 'page') nav(r.key);
    else if (r.kind === 'question') nav(`/q/${r.key}`);
    else if (r.kind === 'team') nav(Number(r.key) === me?.id ? '/team' : `/team/${r.key}`);
    else if (r.kind === 'player') { if (playerInfo) playerInfo(Number(r.key)); else nav(`/player/${r.key}`); }
    else if (r.kind === 'club') nav(`/fans/${r.key}`);
    else if (r.kind === 'pool') {
      const p = (pools ?? []).find((x) => x.slug === r.key);
      if (!p || p.here) nav('/'); else void openPool({ league_id: p.league_id, slug: p.slug });
    }
  };
  const askVoice = () => { if (!ask) return; onClose(); nav(`/chat?f=garry&ask=${encodeURIComponent(ask)}`); };
  const onKeys = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setAt((i) => Math.min(rows - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAt((i) => Math.max(0, i - 1)); }
    else if (e.key === 'Enter' && flat[at]) { e.preventDefault(); pick(flat[at]); }
    else if (e.key === 'Enter' && ask && at === flat.length) { e.preventDefault(); askVoice(); }
  };

  const mark = (r: Row) => {
    if (r.kind === 'player') return <Headshot p={players?.get(Number(r.key))} size={36} />;
    if (r.kind === 'team') return <TeamBadge team={teams.find((t) => String(t.id) === r.key)} size={36} />;
    const Icon = r.kind === 'page' ? pages.find((p) => p.to === r.key)?.icon ?? Search : r.kind === 'question' ? Sparkles : r.kind === 'pool' ? Layers : Flame;
    return <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-white/15 to-white/[.03] ring-1 ring-white/10"><Icon size={18} className={r.kind === 'club' ? 'text-gold' : ''} /></span>;
  };
  let n = -1;
  const row = (r: Row) => {
    n += 1;
    const i = n;
    return (
      <button key={`${r.kind}:${r.key}`} type="button" data-on={i === at ? '1' : '0'} onClick={() => pick(r)} onMouseMove={() => { if (at !== i) setAt(i); }}
        className={`flex w-full items-center gap-3 rounded-2xl px-2.5 py-2 text-left transition ${i === at ? 'bg-white/[.09] ring-1 ring-white/10' : ''}`}>
        {mark(r)}
        <span className="min-w-0 flex-1">
          <span className="block break-words text-sm font-semibold leading-tight text-white">{r.label}</span>
          {r.sub && <span className="block break-words text-xs text-mute">{r.sub}</span>}
        </span>
        {i === at && <span className="hidden shrink-0 rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-white/70 lg:block">↵</span>}
      </button>
    );
  };
  const head = (t: string) => <div className="px-2.5 pb-1 pt-2 text-[10px] font-black uppercase tracking-[.18em] text-mute">{t}</div>;

  return (
    <div data-sheet data-find className="px-safe-3 fixed inset-0 z-50 flex items-start justify-center bg-black/65 backdrop-blur-md" style={{ paddingTop: 'max(env(safe-area-inset-top), 0.75rem)' }} onClick={onClose}>
      <div role="dialog" aria-label="Find anything" className="page-in w-full max-w-xl overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-b from-[#16213b] to-rink shadow-[0_30px_80px_-20px_rgba(0,0,0,.85)] sm:mt-[12vh]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2.5 border-b border-white/[.07] px-4 py-3">
          <Search size={18} className="shrink-0 text-gold" />
          <input ref={box} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKeys} type="search" enterKeyHint="go" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
            aria-label="Find anything" placeholder={fantasy ? 'Find a player, a GM, a page…' : 'Find a question, a page, a pool…'}
            className="min-w-0 flex-1 bg-transparent text-[16px] font-semibold text-white outline-none placeholder:font-normal placeholder:text-mute [&::-webkit-search-cancel-button]:hidden" />
          <button type="button" className="btn-ghost btn-sm shrink-0" onClick={onClose} aria-label="Close"><span className="lg:hidden">✕</span><span className="hidden text-[11px] lg:inline">esc</span></button>
        </div>
        <div ref={list} className="max-h-[44dvh] overflow-y-auto p-2 sm:max-h-[56vh]">
          {typed ? (
            <>
              {groups.length ? groups.map((g) => <div key={g.kind}>{head(HEAD[g.kind])}{g.items.map(row)}</div>)
                : !ask && <div className="px-3 py-6 text-center text-sm text-mute">Nothing here is called <b className="break-words text-white">“{q.trim()}”</b>. {fantasy ? 'Try a player’s last name, a GM or a page' : 'Try a word from a question, a page or another pool'}{me ? `, or type a whole question for ${brand.bot.name}.` : '.'}</div>}
              {ask && (
                <div>{head(`Ask ${brand.bot.name}`)}
                  <button type="button" data-on={at === flat.length ? '1' : '0'} onClick={askVoice} onMouseMove={() => { if (at !== flat.length) setAt(flat.length); }}
                    className={`flex w-full items-center gap-3 rounded-2xl px-2.5 py-2 text-left transition ${at === flat.length ? 'bg-white/[.09] ring-1 ring-white/10' : ''}`}>
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-500/15 text-lg ring-1 ring-emerald-400/30">{lead(brand.bot.emoji)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-sm font-semibold leading-tight text-white">“{ask}”</span>
                      <span className="block break-words text-xs text-mute">Written on your private line to {brand.bot.name}. You send it.</span>
                    </span>
                    {at === flat.length && <span className="hidden shrink-0 rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-white/70 lg:block">↵</span>}
                  </button>
                </div>
              )}
            </>
          ) : (
            <div>{head(recent.length ? 'Lately' : 'Jump to')}{idle.map(row)}
              {me && <div className="px-2.5 pb-1 pt-2 text-[11px] text-mute">{lead(brand.bot.emoji)} Type a whole question and it goes to {brand.bot.name}, on your private line.</div>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
