import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, X } from 'lucide-react';
import { useBrand } from '../lib/brand';
import { useLeague } from '../lib/store';
import { useKept } from '../lib/keepState';
import { got, supabase } from '../lib/supabase';
import { ChatPanel } from '../components/ChatPanel';
import { GmPicker } from '../components/GmPicker';
import { CHAT_KINDS, chatKinds, kindWords, type ChatKind, type ChatWhat } from '../lib/chatFilter';
import type { Message } from '../lib/types';
import { LoadError, TeamBadge } from '../components/ui';
import { ago } from '../lib/format';
import { IMAGE_BODY } from '../lib/chatMedia';
import { useLounges } from '../lib/lounge';
import { LoungePanel } from '../components/LoungePanel';
import { RoomPicker } from '../components/RoomPicker';
import { Ico } from '../components/Ico';
import { useRead } from '../lib/back';

// The league chat is one feed (14 October 2026, Patrick): the old channel bar (All, Trash Talk, Draft, Ask the voice,
// a DM per GM) became a filter over every message, by GM and by kind (talk, transactions, bets, the voice, the draft,
// private lines, league news). A link to an old channel (a mention's bell, `?c=`) opens the filter that shows it.
// The lounges (migration 333), the chats every pool following the same league or show shares, are a room picker at the
// head of the filter row, `?lounge=<key>`.
export default function Chat() {
  const brand = useBrand();
  const { me, teams, spectators, kind } = useLeague();
  const [params, setParams] = useSearchParams();
  const { lounges } = useLounges();
  const room = lounges?.find((l) => l.key === params.get('lounge')) ?? null;
  const goRoom = (key: string | null) => setParams(key ? new URLSearchParams({ lounge: key }) : new URLSearchParams(), { replace: true });
  const people = [...teams, ...spectators];

  // the old channel links become the filter that shows them
  useEffect(() => {
    const c = params.get('c');
    if (!c) return;
    const next = new URLSearchParams();
    if (c.startsWith('garry:')) next.set('f', 'garry');
    else if (c === 'draft') next.set('f', 'draft');
    else if (c.startsWith('dm:')) { const other = c.slice(3).split('-').map(Number).find((id) => id !== me?.id); next.set('f', 'private'); if (other) next.set('gm', String(other)); }
    setParams(next, { replace: true });
  }, [params.get('c'), me?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const what = (CHAT_KINDS.some((k) => k.k === params.get('f')) ? params.get('f') : 'all') as ChatWhat;
  const gmId = Number(params.get('gm')) || null;
  const gm = people.find((t) => t.id === gmId) ?? null;
  // a GM's own side by default; "and mentions" adds the league's lines and the voice's posts that name them
  const mentions = params.get('about') === '1';
  // ?m=<id> opens the chat at that message (a search result, a link shared out of the league)
  const jump = Number(params.get('m')) || null;
  // ?ask=<words> starts the composer with a question (asked through Siri, ios AppShortcuts.swift, docs/DEVELOPMENT.md
  // §9.97). It is written in for the member to read and send; a link never posts for them
  const ask = params.get('ask');
  const set = (f: ChatWhat, g: number | null, about = false) => {
    const next = new URLSearchParams();
    if (f !== 'all') next.set('f', f);
    if (g) next.set('gm', String(g));
    if (g && about) next.set('about', '1');
    setParams(next, { replace: true });
  };

  // which kinds the league has said anything in lately, so a pool's chat doesn't offer transactions or a draft
  // (kept, so the row opens as it was left rather than losing its chips a moment later)
  const [present, setPresent] = useKept<ChatKind[] | null>('chat.kinds', null);
  useEffect(() => {
    supabase.from('messages').select('channel,kind,body,meta,team_id,id').not('channel', 'like', 'game:%').order('id', { ascending: false }).limit(400)
      .then(({ data }) => { if (data) setPresent([...new Set((data as Message[]).flatMap((m) => [...chatKinds(m)]))]); });
  }, [setPresent]);
  const words = (k: ChatWhat) => kindWords(k, brand.bot.name, kind === 'predict');
  const kinds = CHAT_KINDS.filter((k) => k.k === 'all' || k.k === what || k.k === 'garry' || k.k === 'talk' || !present || present.includes(k.k));

  const filter = useMemo(() => ({ what, gm: gm?.id ?? null, mentions }), [what, gm?.id, mentions]);

  // search: every message you can see, newest first (a GM picked and no mentions: only theirs)
  const [searching, setSearching] = useState(false);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Message[] | null>(null);
  const term = q.trim(), looking = searching && term.length >= 2;
  // asked for once the typing stops
  const [typed, setTyped] = useState('');
  useEffect(() => { const t = setTimeout(() => setTyped(looking ? term : ''), 250); return () => clearTimeout(t); }, [looking, term]);
  useEffect(() => { if (!looking) setHits(null); }, [looking]);
  const [unasked, askAgain] = useRead(() => {
    if (!typed) return null;
    let r = supabase.from('messages').select('*').not('channel', 'like', 'game:%').eq('deleted', false)
      .ilike('body', `%${typed.replace(/[\\%_]/g, (c) => `\\${c}`)}%`).order('id', { ascending: false }).limit(50);
    if (gm && !mentions) r = r.eq('team_id', gm.id);
    return r.then(got);
  }, (found) => setHits((found ?? []) as Message[]), [typed, gm?.id, mentions]);
  // a result opens with the filters cleared, so the message is in view whatever it is
  const open = (id: number) => { setParams(new URLSearchParams({ m: String(id) }), { replace: true }); setSearching(false); };
  const mark = (body: string) => {
    const term = q.trim();
    const i = body.toLowerCase().indexOf(term.toLowerCase());
    if (i < 0 || !term) return body.slice(0, 140);
    const from = Math.max(0, i - 40);
    return <>{from > 0 ? '…' : ''}{body.slice(from, i)}<mark className="rounded bg-gold/30 px-0.5 text-white">{body.slice(i, i + term.length)}</mark>{body.slice(i + term.length, i + term.length + 90)}</>;
  };
  // the chosen kind stays in view when the chips run off the screen (a link straight to transactions, say)
  const chips = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = chips.current, el = row?.querySelector<HTMLElement>('[data-on="1"]');
    if (row && el) row.scrollTo({ left: Math.max(0, el.offsetLeft - row.offsetLeft - 8), behavior: 'smooth' });
  }, [what, kinds.length]);

  return (
    <div data-chat className="chat-col -mx-3 -my-3 flex flex-col sm:-mx-5 lg:m-0">
      <h1 className="sr-only">{room ? `The ${room.name} lounge` : 'Chat'}</h1>
      {room ? (
        <div className="relative flex min-h-0 flex-1 flex-col lg:card lg:overflow-hidden"><LoungePanel key={room.key} lounge={room} picker={<RoomPicker lounges={lounges ?? []} room={room} onChange={goRoom} />} /></div>
      ) : (<>
      {/* above the chat below it: the card's blur makes a layer of its own, which hid the GM list on a wide screen */}
      <div className="@container relative z-20 shrink-0 border-b border-white/[.07] lg:card lg:mb-3 lg:border-b-0">
        <div className="flex items-center gap-1.5 px-2 py-2">
          {/* which room: this league's own chat or a lounge it shares with every pool following the same league or show (nearly
              every league has one, so its place is kept while they are read); a search is of this room, and needs the width */}
          {!searching && (!lounges || lounges.length > 0) && <RoomPicker lounges={lounges ?? []} room={null} onChange={goRoom} />}
          {/* who: everyone, or one GM (their posts, their DMs with you, and every league line that names them) */}
          <GmPicker brief value={gm?.id ?? null} onChange={(id) => set(what, id, mentions)} />
          <span className="h-5 w-px shrink-0 bg-white/10" />
          {/* what: one kind of message */}
          <div ref={chips} className={`scroll-x min-w-0 flex-1 gap-1.5 ${searching ? 'hidden' : 'flex'}`}>
            {kinds.map((k) => (
              <button aria-pressed={what === k.k} key={k.k} data-on={what === k.k ? '1' : undefined} onClick={() => set(k.k, gm?.id ?? null, mentions)}
                className={`flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-sm font-semibold transition ${what === k.k ? 'bg-white text-ice' : 'border border-white/[.07] bg-white/[.05] text-slate-300'}`}>
                {k.k === 'garry' ? <Ico e={brand.bot.emoji} /> : k.icon ? <Ico e={k.icon} /> : null}{words(k.k)}
              </button>
            ))}
          </div>
          {searching && (
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={gm && !mentions ? `Search ${gm.gm_name}’s messages…` : 'Search the chat…'}
              onKeyDown={(e) => { if (e.key === 'Escape') { setSearching(false); setQ(''); } }}
              className="input h-9 min-w-0 flex-1 py-1 text-sm" />
          )}
          <button type="button" onClick={() => { setSearching(!searching); if (searching) setQ(''); }} aria-label={searching ? 'Close search' : 'Search the chat'}
            className={`grid h-9 w-9 shrink-0 place-items-center rounded-full transition ${searching ? 'bg-white text-ice' : 'border border-white/[.08] bg-white/[.05] text-slate-200'}`}>
            {searching ? <X size={16} /> : <Search size={16} />}
          </button>
        </div>
        {(gm || what !== 'all') && !searching && (
          <div className="flex items-center gap-2 px-3 pb-2 text-xs text-mute">
            <span className="min-w-0 flex-1 truncate">
              {gm ? `${what === 'all' ? 'All' : words(what)} ${what === 'private' ? 'with' : mentions ? 'from or about' : 'from'} ${gm.id === me?.id ? 'you' : gm.gm_name}`
                : what === 'garry' ? `What ${brand.bot.name} said, and your private line` : `Showing ${words(what).toLowerCase()}`}
            </span>
            {gm && what !== 'private' && (
              <button onClick={() => set(what, gm.id, !mentions)} aria-pressed={mentions}
                className={`flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 font-semibold transition ${mentions ? 'bg-sky-400/20 text-sky-100 ring-1 ring-sky-400/40' : 'border border-white/10 text-slate-300 hover:bg-white/[.06]'}`}>
                {mentions ? '✓ ' : '+ '}and mentions
              </button>
            )}
            <button onClick={() => set('all', null)} className="flex shrink-0 items-center gap-1 rounded-full border border-white/10 px-2 py-0.5 font-semibold text-slate-300 hover:bg-white/[.06]"><X className="h-3 w-3" />Clear</button>
          </div>
        )}
      </div>
      <div className="relative flex min-h-0 flex-1 flex-col lg:card lg:overflow-hidden">
        <ChatPanel channel="feed" filter={filter} className="flex-1" jump={jump} onJumped={() => { const next = new URLSearchParams(params); next.delete('m'); setParams(next, { replace: true }); }}
          draft={ask} onDrafted={() => { const next = new URLSearchParams(params); next.delete('ask'); setParams(next, { replace: true }); }} />
        {searching && (
          <div className="absolute inset-0 z-10 overflow-y-auto bg-[#070b16]/[.97] backdrop-blur">
            {q.trim().length < 2 ? (
              <div className="px-6 py-12 text-center text-sm text-mute"><div className="mb-2 text-3xl"><Ico e="🔎" /></div>Search every message you can see: {kind === 'predict' ? 'a name, a question' : 'a player, a trade'}, a chirp, a word.{gm && !mentions ? ` Only ${gm.gm_name}’s for now.` : ''}</div>
            ) : unasked ? <div className="p-3"><LoadError what="the results" onRetry={askAgain} /></div>
              : hits === null ? <div className="py-10 text-center text-sm text-mute">Searching…</div>
              : hits.length === 0 ? <div className="py-10 text-center text-sm text-mute">Nothing says “{q.trim()}”.</div> : (
              <div className="divide-y divide-white/[.06]">
                <div className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-mute">{hits.length === 50 ? 'The latest 50' : hits.length} {hits.length === 1 ? 'message' : 'messages'}</div>
                {hits.map((h) => {
                  const t = people.find((x) => x.id === h.team_id);
                  return (
                    <button key={h.id} type="button" onClick={() => open(h.id)} className="flex w-full items-start gap-2.5 px-3 py-2.5 text-left transition hover:bg-white/[.04]">
                      {t ? <TeamBadge team={t} size={30} /> : <span className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full bg-emerald-500/20 text-sm">{h.kind === 'bot' ? <Ico e={brand.bot.emoji} /> : <Ico e="📣" />}</span>}
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline gap-1.5 text-xs"><b className="truncate">{t?.gm_name ?? (h.kind === 'bot' ? brand.bot.name : kind === 'predict' ? 'Pool' : 'League')}</b><span className="shrink-0 text-mute">{ago(h.created_at, Date.now())}</span></span>
                        <span className="mt-0.5 block break-words text-sm text-slate-200">{h.body === IMAGE_BODY ? <><Ico e="📷" /> Photo</> : mark(h.body)}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
      </>)}
    </div>
  );
}
