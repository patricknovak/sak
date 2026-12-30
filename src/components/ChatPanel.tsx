import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type HTMLAttributes, type ReactNode } from 'react';
import { useLeague, useNow } from '../lib/store';
import { appLink } from '../lib/host';
import { isNativeApp } from '../lib/platform';
import { realtimeChannel, reopened, supabase } from '../lib/supabase';
import { onRefresh, useWhenBack } from '../lib/back';
import { keepPage, keepRead, pages } from '../lib/keep';
import type { Message, Reaction } from '../lib/types';
import { ago, bubble, etDate, readable } from '../lib/format';
import { LoadError, TeamBadge, useToast } from './ui';
import { ArrowDown, Ban, Check, Clock, Copy, Download, Flag, ImagePlus, Pencil, Plus, Reply, SendHorizontal, Share2, Trash2, X } from 'lucide-react';
import { useBlocks } from '../lib/blocks';
import { caughtUp, clearSince, leftOff, useMarks, useSince } from '../lib/chatSince';
import { CatchUpCard, worthCatchingUp } from './CatchUp';
import { Grow } from './Grow';
import { PollCard, PollSheet } from './PollCard';
import { Link } from 'react-router-dom';
import { useBrand } from '../lib/brand';
import { chatMatch, poolWords, tradeOf, type ChatWhat } from '../lib/chatFilter';
import { TradeChatCard } from './TradeChatCard';
import { IMAGE_BODY, imageOf, readyPhoto, shareOut, signedUrl, useSignedUrl, type ChatImage } from '../lib/chatMedia';
import { pingTyping, useTyping } from '../lib/typing';
import { PoolInviteCard, poolCardOf } from './PoolInviteCard';
import { usePlayerInfo } from '../lib/playerInfo';
import { aiMayRead, askAi, useAiAnswer } from '../lib/aiAllowed';
import { mayPost, POST_REFUSED } from '../lib/postGuard';
import { nameIndex, tagNames, type NamePart } from '../lib/nameTags';
import { useHint } from '../lib/hint';
import { useFoot } from '../lib/foot';
import { keepsCursor } from '../lib/keyboard';
import { anyway, draftKey, inChat, metaOf, pictureNow, say, settle, take, tooOld, under, useUnsent, type Unsent } from '../lib/outbox';
import { BUSY } from '../lib/line';
import { showsFeature } from '../lib/features';
import { bringFront, inFront } from '../lib/inFront';
import { Ico, lead, words } from './Ico';
import { said as ours, saidLine } from '../lib/plainWords';

// a message in its place among the ones here: two said in the same second can arrive the other way round
const withRow = (list: Message[], m: Message) => (list.some((x) => x.id === m.id) ? list
  : !list.length || list[list.length - 1].id < m.id ? [...list, m] : [...list, m].sort((a, b) => a.id - b.id));
const same = (a: Reaction) => (b: Reaction) => a.message_id === b.message_id && a.team_id === b.team_id && a.emoji === b.emoji;
const REACTIONS = ['🔥', '😂', '🤡', '👏', '💀', '🍺', '🚨', '🪣'];
// the one about money is offered only where the league plays for it and this copy shows money (`showsFeature`): the store
// app shows no dollars, and a league with no money has no answer to give
const ASK_MONEY = 'What’s the prize money?';
const ASK_GARRY = ['Roast me', 'Trash talk the leader', 'Tell me a joke', 'Who’s winning?', 'How’s my lineup?', 'Who should I pick up?', 'How do trades work?', ASK_MONEY, 'When’s the draft?', 'How do keepers work?', 'What’s the scoring?'];
// a prediction pool has no lineups, draft or keepers to ask about. Each of these has an answer when the voice's model can't
// be reached too (supabase/functions/garry/standin.ts; its test reads this list)
const ASK_POOL = ['Roast me', 'Who’s winning?', 'What closes next?', 'How are my calls doing?', 'What did I miss?', 'How does the pool score?', 'Trash talk the leader', 'Tell me a joke'];
// Garry and the league's own lines (the Book opening, a market settling) point at pages with "👉 #/path"; those
// become buttons, never an address to read
const LINK_LABEL: [string, string][] = [['/player/', 'Player page'], ['/team', 'My lineup'], ['/standings', 'Standings'], ['/trades', 'Trades'], ['/players', 'Players'],
  ['/draft?t=keepers', 'Keepers'], ['/draft', 'Draft room'], ['/bets?t=book', ours('The Book')], ['/bets', ours('Side bets')], ['/performance', 'Performance'], ['/profile', 'Profile'], ['/nhl?t=injuries', 'Injuries'], ['/nhl', 'NHL centre'], ['/features', 'Features'], ['/money', 'Money'], ['/league', 'Rulebook'], ['/rink', 'Take them on'], ['/rod', 'Take them on'],
  // a pool's own pages
  ['/questions', 'Questions'], ['/picks', 'Your picks'], ['/survivor', 'Last one standing'], ['/predictor', 'Call the score'], ['/pools', 'My pools'], ['/host', 'Host page']];
const linkLabel = (path: string) => LINK_LABEL.find(([p]) => path.startsWith(p))?.[1] ?? 'Open';

const CHIRPS = ['🚨 REACH!', 'Steal of the draft 🥷', 'Enjoy {booby} 🪣', 'Sell me that guy 💰', 'Who? 🤔', 'Lock it in 🔒', 'GG 🍺', 'Scoreboard. 📈', 'Ice cold 🧊', 'Put him on IR, he’s embarrassing you 🚑', 'Cup or bust 🏆', 'Fleeced 🐑'];

// a message's day on the league's clock, for the separators between days
const dayKey = (iso: string) => etDate(new Date(iso));
const dayWords = (key: string, now: number) => {
  const today = dayKey(new Date(now).toISOString());
  const y = dayKey(new Date(now - 86_400_000).toISOString());
  if (key === today) return 'Today';
  if (key === y) return 'Yesterday';
  return new Date(key + 'T12:00:00Z').toLocaleDateString('en-CA', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' });
};
const URL_RE = /^https?:\/\//;
const CUTS = /(👉\s*#\/\S+|@\w+|https?:\/\/[^\s<>"]+)/gu;
// A writer can fix their own message for fifteen minutes (docs/DEVELOPMENT.md §9.114): long enough for a typo, short
// enough that nobody answers one thing and finds another. The database has always let a writer change the words of
// their own post (`edit_own`, and only `body`, `edited_at` and `deleted` are theirs to change); this is the site's rule.
export const EDIT_MINUTES = 15;

// a photo in a message: the right shape before it loads, a tap opens it full size once it is there
function Photo({ img, onOpen }: { img: ChatImage; onOpen?: (url: string) => void }) {
  const [url, lost] = useSignedUrl(img.path);
  const w = Math.min(260, img.w), ratio = img.w / Math.max(1, img.h);
  const taps: HTMLAttributes<HTMLSpanElement> | undefined = onOpen && { role: 'button', tabIndex: 0, onClick: (e) => { e.stopPropagation(); if (url) onOpen(url); }, onKeyDown: (e) => { if (e.key === 'Enter' && url) onOpen(url); } };
  return (
    <span {...taps} className="relative mb-1 block overflow-hidden rounded-xl bg-white/[.06] ring-1 ring-white/10 last:mb-0" style={{ width: w, maxWidth: '100%', aspectRatio: String(Math.max(0.5, Math.min(2.2, ratio))) }}>
      {url ? <img src={url} alt="" loading="lazy" onError={lost} className="h-full w-full object-cover" />
        : <span className={`absolute inset-0 grid place-items-center text-xs text-mute ${url === '' ? '' : 'animate-pulse'}`}>{url === '' ? 'Photo unavailable' : <Ico e="📷" />}</span>}
    </span>
  );
}

// A message is one thing to tap: the tap brings up its answers and reactions. Read aloud, or from a keyboard, it is one
// button too, except where it holds something to tap of its own (a player, a page, a photo): nothing inside a button can be
// reached, so there the words stay words and the button comes after them, seen only when a keyboard is on it (§9.151)
function Bubble({ open, onTap, holds, still, className, style, children }: { open: boolean; onTap: () => void; holds: boolean; still?: boolean; className?: string; style?: CSSProperties; children: ReactNode }) {
  // one still on its way has nothing to answer or react to yet
  if (still) return <div className={className} style={style}>{children}</div>;
  if (!holds) return (
    <div role="button" tabIndex={0} aria-expanded={open} onClick={onTap} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onTap(); } }} className={className} style={style}>{children}</div>
  );
  return (
    <>
      <div onClick={onTap} className={className} style={style}>{children}</div>
      <button type="button" aria-expanded={open} onClick={onTap} className="sr-only focus-visible:not-sr-only focus-visible:text-xs focus-visible:text-sky-300">Answer or react</button>
    </>
  );
}

// what a member has said and the server hasn't answered for, drawn as the message it is about to be
const asMessage = (x: Unsent, now: number): Message => ({
  id: x.id, league_id: x.league, channel: x.channel, team_id: x.team, kind: 'user', body: x.body, meta: metaOf(x), reply_to: x.reply_to, created_at: new Date(now).toISOString(), edited_at: null, deleted: false,
});
// under one that can't go yet: what it is waiting for, said once under the last of them, and the way to have it back
const Waiting = ({ why, foot, onNow, onBack }: { why: string; foot: boolean; onNow: () => void; onBack: () => void }) => (
  <div className="mt-1 flex flex-wrap items-center justify-end gap-x-2.5 gap-y-1 px-1 text-xs text-mute">
    <span role="status" className="flex items-center gap-1"><Clock size={13} className="shrink-0" />{why === 'old' ? 'Not sent' : foot ? (why === BUSY ? 'Waiting to be sent' : 'Waiting for a signal') : <span className="sr-only">Waiting to be sent</span>}</span>
    {why === 'old' && <button type="button" onClick={onNow} className="reach link font-semibold">Send it now</button>}
    <button type="button" onClick={onBack} className="reach link font-semibold">Take it back</button>
  </div>
);

// a conversation on its way: the shapes of one, seen only when the wait is long enough to notice
const SHAPES: [number, number, boolean?][] = [[46, 1], [70, 2], [38, 1], [54, 1, true], [62, 2], [34, 1, true], [58, 1]];
const OnTheirWay = () => (
  <div aria-hidden className="late flex min-h-full flex-col justify-end gap-3 px-1">
    {SHAPES.map(([w, lines, mine], i) => (
      <div key={i} className={`flex items-end gap-2 ${mine ? 'justify-end' : ''}`}>
        {!mine && <div className="skeleton h-8 w-8 shrink-0 !rounded-full" />}
        <div className="skeleton !rounded-2xl" style={{ width: `${w}%`, height: lines === 2 ? 58 : 38 }} />
      </div>
    ))}
  </div>
);

// channel 'all' is the merged feed: every channel this GM can see except the draft room and the game threads, newest
// last; posting from it goes to Trash Talk. A game's thread is channel 'game:<game id>' (GameThread, in the box score).
// Channel 'feed' is the league chat as one feed (14 October 2026): the draft room and private lines too, shown through a
// filter (a kind, a GM, or both, src/lib/chatFilter.ts), and the composer says where a message goes.
// jump: a message to open the chat at (a search result, a shared link), with the ones around it.
export function ChatPanel({ channel, compact, className = '', filter, jump, onJumped, draft, onDrafted }: {
  channel: string; compact?: boolean; className?: string; filter?: { what: ChatWhat; gm: number | null; mentions?: boolean }; jump?: number | null; onJumped?: () => void;
  // words to start the composer with (a question asked through Siri, `?ask=`): written in, never sent for the member
  draft?: string | null; onDrafted?: () => void;
}) {
  const store = useLeague();
  const { me, team, teams, can, league, kind, session, rosters } = store;
  // Players named in the chat open their card where the GM is (src/lib/nameTags.ts, docs/DEVELOPMENT.md §9.113): everyone
  // on a roster and the top 400 of the ranking are known, and the league's own people are never taken for a player.
  // A fantasy league only: a pool has no players, and asking the store for them would load the hockey tables.
  const pool = kind === 'predict';
  const known = pool ? null : store.players;
  const openPlayer = usePlayerInfo();
  // a GM's face and name open their team; nobody in a prediction pool has a team page, so there they open what that
  // member has said in the chat
  const sideOf = (id?: number) => (pool ? `/chat?gm=${id}` : `/team/${id}`);
  const names = useMemo(() => {
    if (!known || !known.size || !openPlayer) return null;
    const held = new Set(rosters.map((r) => r.player_id));
    const list = [];
    for (const p of known.values()) {
      const on = held.has(p.id);
      if (on || (p.rank != null && p.rank <= 400 && p.status !== 'unrostered')) list.push({ id: p.id, name: p.name, last: p.last_name, rostered: on, rank: p.rank });
    }
    return nameIndex(list, teams.flatMap((t) => [...t.gm_name.split(/\s+/), ...t.name.split(/\s+/)]));
  }, [known, rosters, teams, openPlayer]);
  // a message's words are cut up once, not on every key pressed in the box
  const cut = useRef<{ ix: typeof names; by: Map<string, NamePart[]> }>({ ix: null, by: new Map() });
  const namesIn = (part: string): NamePart[] => {
    if (!names || !openPlayer) return [{ text: part }];
    if (cut.current.ix !== names) cut.current = { ix: names, by: new Map() };
    let parts = cut.current.by.get(part);
    if (!parts) { parts = tagNames(part, names); if (cut.current.by.size < 2000) cut.current.by.set(part, parts); }
    return parts;
  };
  const named = (part: string, key: number) => {
    const parts = namesIn(part);
    if (parts.length === 1 && parts[0].id == null) return <Fragment key={key}>{part}</Fragment>;
    return <Fragment key={key}>{parts.map((x, j) => (x.id == null ? <Fragment key={j}>{x.text}</Fragment>
      : <button key={j} type="button" title="Open his card" onClick={(e) => { e.stopPropagation(); openPlayer?.(x.id!); }}
          className="inline cursor-pointer font-semibold underline decoration-current/40 decoration-dotted underline-offset-[3px] hover:decoration-solid">{x.text}</button>))}</Fragment>;
  };
  const brand = useBrand();
  const bot = brand.bot.name;
  // realtime checks a row's league without this tab's league (the x-league header rides on REST only), so with two
  // pools open another pool's messages would arrive here: a row from another league is dropped on sight
  const lid = league?.league_id ?? null;
  const theirs = (row: { league_id?: number | null } | null | undefined) => lid != null && row?.league_id != null && row.league_id !== lid;
  const chirps = CHIRPS.map((c) => c.replace('{booby}', brand.booby.replace(/^The /, 'the ')));
  const feed = channel === 'feed';
  const all = channel === 'all' || feed;
  const what = feed ? filter?.what ?? 'all' : 'all';
  const gm = feed && filter?.gm != null ? team(filter.gm) ?? null : null;
  const mentions = !!filter?.mentions;
  const dmWith = (id: number) => `dm:${Math.min(id, me?.id ?? 0)}-${Math.max(id, me?.id ?? 0)}`;
  // where a new message goes from the one feed: the filter suggests it (the voice's private line, the draft room, a
  // GM's DM), the composer's "To" changes it; everything else is the league's main room
  const suggested = !feed ? null : what === 'garry' && me ? `garry:${me.id}` : what === 'draft' ? 'draft'
    : what === 'private' && gm && me && gm.id !== me.id && can('dm') ? dmWith(gm.id) : 'general';
  const [to, setTo] = useState<string | null>(suggested);
  useEffect(() => { setTo(suggested); }, [suggested]);
  const postTo = feed ? to ?? 'general' : all ? 'general' : channel;
  const muted = !can('chat') || (postTo.startsWith('dm:') && !can('dm'));
  // who a private line is with, whichever way it came to be the one written on
  const withWhom = (c: string) => (c.startsWith('dm:') ? team(c.slice(3).split('-').map(Number).find((id) => id !== me?.id)) : undefined);
  const now = useNow(30_000);
  const toast = useToast();
  const said = (why: string | null) => { if (why) toast(why, 'err'); };
  const [read, setMsgs] = useState<Message[]>([]);
  // a pool's own lines in a pool's words (co-host, never co-commissioner)
  const msgs = useMemo(() => (kind === 'predict' ? read.map(poolWords) : read), [read, kind]);
  const [reactions, setReactions] = useState<Reaction[]>([]);
  // a member the reader blocked is left out of everything this chat draws; `asking` is the block waiting for its yes
  const [asking, setAsking] = useState<number | null>(null);
  const [text, setText] = useState('');
  // What was being typed survives a look at another page (docs/DEVELOPMENT.md §9.112): kept in this tab, by the place
  // it was going, so words written on a private line are only ever handed back on that line, never into the league's
  // room. Sent or cleared, it is gone; signing out clears every one (src/lib/keep.ts).
  const unsentKey = me && lid != null ? draftKey(lid, me.id, postTo) : null;
  const unsentAt = useRef<string | null>(null);
  const textNow = useRef('');
  textNow.current = text;
  const editingNow = useRef(false);   // a message being fixed is not an unsent one: its words are never kept as a note
  useEffect(() => {
    const was = unsentAt.current;
    unsentAt.current = unsentKey;
    if (!unsentKey || was === unsentKey) return;
    try {
      // words carried to a new place by changing "To" mid-sentence go with the member: the old place lets go of them
      if (textNow.current) { if (was) sessionStorage.removeItem(was); return; }
      const kept = sessionStorage.getItem(unsentKey);
      if (kept) setText(kept.slice(0, 2000));
    } catch { /* storage switched off: nothing is kept */ }
  }, [unsentKey]);
  useEffect(() => {
    if (!unsentKey || unsentAt.current !== unsentKey || editingNow.current) return;
    try { if (text.trim()) sessionStorage.setItem(unsentKey, text.slice(0, 2000)); else sessionStorage.removeItem(unsentKey); } catch { /* as above */ }
  }, [text, unsentKey]);
  useEffect(() => { if (draft) { setText(draft.slice(0, 2000)); onDrafted?.(); } }, [draft]); // eslint-disable-line react-hooks/exhaustive-deps
  const [picker, setPicker] = useState<number | null>(null);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  // the message being fixed: its words are in the box, and what was being typed before waits in `aside`
  const [editing, setEditing] = useState<Message | null>(null);
  const aside = useRef('');
  // the box itself. A message picked to be answered or fixed puts the cursor in it, during the tap: an iPhone brings up its
  // keys for nothing later than that
  const [box, setBox] = useState<HTMLTextAreaElement | null>(null);
  const write = () => box?.focus({ preventScroll: true });
  // whether they keep what they write from the AI (aiAllowed.ts)
  const noAi = useAiAnswer(session?.user.id) === 'no';
  const [tray, setTray] = useState(false), [polling, setPolling] = useState(false);
  const [older, setOlder] = useState(true);
  // jumped back in time: newer messages exist that aren't loaded (realtime waits until you come back to the latest)
  const [gap, setGap] = useState(false);
  const [lit, setLit] = useState<number | null>(null);
  const [below, setBelow] = useState(0);   // new messages that arrived while you were scrolled up
  const [photo, setPhoto] = useState<{ preview: string; ready: Promise<{ photo: ChatImage; blob: Blob } | null> } | null>(null);
  const [sending, setSending] = useState(false);
  const [viewer, setViewer] = useState<{ url: string; m: Message } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const scroller = useRef<HTMLDivElement>(null), inner = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  const page = feed ? 150 : 80;
  const loading = useRef(false);
  // which messages this chat reads: the one feed leaves out the game threads (each game's chat lives beside its score),
  // the merged feed the draft room too, a channel only itself
  const base = useCallback(() => {
    const q = supabase.from('messages').select('*');
    return feed ? q.not('channel', 'like', 'game:%') : all ? q.neq('channel', 'draft').not('channel', 'like', 'game:%') : q.eq('channel', channel);
  }, [channel, all, feed]);
  // null when they couldn't be read: the ones on the screen stay
  const reactionsTo = async (rows: Message[]): Promise<Reaction[] | null> => {
    if (!rows.length) return [];
    const { data, error } = await supabase.from('reactions').select('message_id,team_id,emoji').in('message_id', rows.map((r) => r.id));
    return error ? null : (data ?? []) as Reaction[];
  };
  const layReactions = (rows: Message[], rx: Reaction[] | null) => {
    if (!rx) return;
    const ids = new Set(rows.map((m) => m.id));
    setReactions((r) => [...r.filter((x) => !ids.has(x.message_id)), ...rx]);
  };
  // the newest page as this phone last read it (src/lib/keep.ts, docs/DEVELOPMENT.md §9.87): the chat opens on it and
  // the read below lands over it
  // (not a game's thread: there is one per game, and nobody opens last week's twice)
  const keptKey = session && league && !channel.startsWith('game:') ? `page:${session.user.id}:${league.league_id}:chat.${channel}` : null;
  const landed = useRef(false);
  // whether the chat has been read since it opened: until then an empty screen means nothing yet, and it never says there are no messages
  const [readYet, setReadYet] = useState<'no' | 'yes' | 'lost'>('no');
  // whether there is anything on the screen yet, and what arrived live while the newest page was being read
  const bare = useRef(true), arrived = useRef<Message[]>([]), here = useRef<Message[]>([]);
  bare.current = !read.length;
  here.current = read;
  // how far what is being read stands from the foot of the chat, when older messages are about to go in above it
  const foot = useRef<number | null>(null);
  // a message come in: down the live line, or as the answer to one of the member's own. One read while the newest page is on
  // its way is kept to go after it
  const comeIn = (m: Message) => { if (loading.current) arrived.current.push(m); setMsgs((l) => withRow(l, m)); };
  // answers why it didn't come back, or null
  const load = useCallback(async (before?: number): Promise<string | null> => {
    loading.current = true;
    if (!before) arrived.current = [];
    let q = base().order('id', { ascending: false }).limit(page);
    if (before) q = q.lt('id', before);
    const { data, error } = await q;
    // a read that didn't come back leaves what's on screen (the kept copy, most often) alone
    if (error) { loading.current = false; if (!before) setReadYet('lost'); return error.message; }
    const rows = ((data ?? []) as Message[]).reverse(), asked = reactionsTo(rows);
    // from nothing, or above what is being read, the messages come on with their reactions: a row of them landing a moment
    // later makes its bubble taller and moves every line on the screen (docs/DEVELOPMENT.md §9.152)
    if (bare.current || before) await asked;
    loading.current = false;
    if (rows.length < page) setOlder(false);
    if (!before) { setGap(false); setBelow(0); landed.current = true; setReadYet('yes'); }
    const last = rows[rows.length - 1]?.id ?? 0, el = scroller.current;
    foot.current = before && el ? el.scrollHeight - el.scrollTop : null;
    setMsgs((m) => (before ? [...rows, ...m] : [...rows, ...arrived.current.filter((n) => n.id > last)]));
    const rx = await asked;
    layReactions(rows, rx);
    if (!before && keptKey && rx) keepPage(keptKey, { msgs: rows, reactions: rx });
    return null;
  }, [base, page, keptKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // open the chat at one message: the 60 before it and what came after (up to 200; more than that leaves a gap)
  const loadAround = useCallback(async (id: number) => {
    loading.current = true;
    const [{ data: b, error: up }, { data: a, error: down }] = await Promise.all([
      base().lte('id', id).order('id', { ascending: false }).limit(60),
      base().gt('id', id).order('id', { ascending: true }).limit(200),
    ]);
    loading.current = false;
    const no = up ?? down;
    // not to be had: the chat on the screen stays as it is, and one that was opened at this message waits for it
    if (no) { if (bare.current) setReadYet('lost'); else { target.current = null; toast(no.message, 'err'); } return; }
    const rows = [...((b ?? []) as Message[]).reverse(), ...((a ?? []) as Message[])];
    setReadYet('yes');
    stick.current = false;
    setOlder((b ?? []).length >= 60);
    setGap((a ?? []).length >= 200);
    setMsgs(rows);
    setLit(id);
    layReactions(rows, await reactionsTo(rows));
  }, [base]); // eslint-disable-line react-hooks/exhaustive-deps
  // What the member has said and the server hasn't answered for yet (src/lib/outbox.ts, docs/DEVELOPMENT.md §9.162): at the
  // foot of the chat from the moment it is sent, until its own row is there in its place
  const inHere = (c: string) => (feed ? !c.startsWith('game:') : all ? c !== 'draft' && !c.startsWith('game:') : c === channel);
  // Words that come back to the box go with where they were going, and with what they answered: without it a reply to a private
  // message would go to the whole league the second time. False when this chat can't promise that
  const giveBack = (x: Unsent): boolean => {
    const answered = x.reply_to != null ? here.current.find((m) => m.id === x.reply_to) : undefined;
    if ((!answered && !feed && x.channel !== postTo) || (x.photo && photo)) return false;
    setReplyTo(answered ?? null);
    if (!answered && feed) setTo(x.channel);
    const blob = x.photo && pictureNow(x.photo.path);
    if (x.photo && blob) setPhoto({ preview: URL.createObjectURL(blob), ready: Promise.resolve({ photo: x.photo, blob }) });
    if (x.photo && x.body === IMAGE_BODY) return true;
    if (editingNow.current) aside.current = under(x.body, aside.current); else setText((t) => under(x.body, t));
    return true;
  };
  const onTheWay = useUnsent((n) => {
    if ('back' in n) {
      if (n.back.league !== lid || n.back.team !== me?.id || !inHere(n.back.channel) || !giveBack(n.back)) return false;
      toast(n.why, 'err');
      return true;
    }
    if (n.was.league !== lid || !inHere(n.row.channel)) return false;
    if (gapRef.current && !loading.current) void load(); else comeIn(n.row as Message);
  });
  const takeBack = (id: number) => {
    if (photo && onTheWay.some((x) => x.id === id && x.photo)) { toast('There is a photo in the box already: send that one first, or take it off', 'err'); return; }
    const x = take(id);
    if (x) giveBack(x);
  };
  const { out, waits } = useMemo(() => {
    const mine = onTheWay.filter((x) => x.league === lid && x.team === me?.id && inHere(x.channel)), there = inChat(mine, read);
    const out = mine.filter((x) => !there.has(x));
    // one that waits, here or in another room, holds back what was said after it, and they wait for the same thing. A photo
    // holds back nothing
    const first = onTheWay.find((x) => x.user === session?.user.id && x.waiting && !x.photo && !tooOld(x, now));
    return { out, waits: new Map(out.flatMap((x) => { const why = tooOld(x, now) ? 'old' : first && x.id <= first.id ? first.waiting : x.waiting; return why ? [[x.id, why] as const] : []; })) };
  }, [onTheWay, read, lid, me?.id, session?.user.id, channel, now]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (onTheWay.length) settle(read); }, [read]); // eslint-disable-line react-hooks/exhaustive-deps
  // what the chat was opened for, asked for again: the message it was opened at, or the newest
  const open = useCallback(() => { if (!loading.current) void (target.current ? loadAround(target.current) : load()); }, [load, loadAround]);
  useWhenBack(readYet === 'lost', open);

  const gapRef = useRef(false);
  gapRef.current = gap;
  // Where the member left off (docs/DEVELOPMENT.md §9.115): worked out once each time the chat opens, as its newest
  // page lands and before that page is marked read, and kept until they leave, so the line doesn't walk as they read.
  const marksNow = useMarks(lid);
  const [newAt, setNewAt] = useState<{ id: number; n: number } | null>(null);
  const placed = useRef(false);
  const newLine = useRef<HTMLDivElement | null>(null);
  // the message a jump opened at, kept until the GM heads back to the latest, so a reload (the league arriving late)
  // opens at it again rather than at the newest
  const target = useRef<number | null>(null);
  // whether a new message would show under the filter, for the "new" count (kept current below)
  const showRef = useRef<(m: Message) => boolean>(() => true);
  // What was said while the phone slept, in a tunnel, or on another network never came down the live line: the newest page is
  // read again and laid over what is here (28 December 2026, docs/DEVELOPMENT.md §9.156)
  const catching = useRef(false), [owed, setOwed] = useState(false);
  const catchUp = async () => {
    // looking at an older stretch: the way back to the latest reads it anyway
    if (catching.current || gapRef.current) return;
    if (bare.current || !(landed.current || target.current)) { open(); return; }
    catching.current = true;
    const { data, error } = await base().order('id', { ascending: false }).limit(page);
    const rows = ((data ?? []) as Message[]).reverse(), rx = error ? null : await reactionsTo(rows);
    catching.current = false;
    setOwed(!!error);
    if (error || gapRef.current || !rows.length) return;
    const whole = rows.length < page, newest = here.current[here.current.length - 1]?.id ?? 0;
    const fresh = rows.filter((m) => m.id > newest && m.team_id !== me?.id && showRef.current(m)).length;
    // more was said than one page holds: read from the foot, the page stands alone with the rest to load above it; further
    // up, what is being read stays, and the way to the latest is there
    const { hole } = caughtUp(here.current, rows, whole);
    if (!stick.current && fresh) setBelow((x) => x + fresh);
    if (hole && !stick.current) { setGap(true); return; }
    if (hole) setOlder(true);
    // the line goes above the first of what is new now
    if (fresh) placed.current = false;
    setMsgs((m) => caughtUp(m, rows, whole).msgs);
    layReactions(rows, rx);
    if (keptKey && rx) keepPage(keptKey, { msgs: rows, reactions: rx });
  };
  const catchNow = useRef(catchUp);
  catchNow.current = catchUp;
  useWhenBack(owed, catchUp);
  useEffect(() => {
    let left = 0;
    const turned = () => {
      if (document.visibilityState === 'hidden') left = Date.now();
      else if (left && Date.now() - left > 3000) void catchNow.current();
    };
    document.addEventListener('visibilitychange', turned);
    const off = onRefresh(() => void catchNow.current());
    return () => { document.removeEventListener('visibilitychange', turned); off(); };
  }, []);
  useEffect(() => {
    let alive = true;
    landed.current = false;
    const opening = !target.current && !jump;
    const had = opening && keptKey ? (pages.get(keptKey) as { msgs: Message[]; reactions: Reaction[] } | undefined) : undefined;
    setMsgs(had?.msgs ?? []); setReactions(had?.reactions ?? []); setOlder(true); stick.current = true;
    placed.current = false; setNewAt(null); setReadYet('no');
    if (opening && keptKey && !had) {
      void keepRead<{ msgs: Message[]; reactions: Reaction[] }>(keptKey).then((k) => {
        if (!alive || !k || landed.current || target.current) return;
        setMsgs(k.data.msgs ?? []); setReactions(k.data.reactions ?? []);
      });
    }
    if (target.current) void loadAround(target.current);
    else if (!jump) void load();
    const ch = realtimeChannel(`chat-${channel}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', ...(all ? {} : { filter: `channel=eq.${channel}` }) }, (p) => {
        const n = p.new as Message;
        if (theirs(n) || (all && ((!feed && n.channel === 'draft') || n.channel.startsWith('game:')))) return;
        const seen = showRef.current(n);
        if (gapRef.current) { if (seen) setBelow((x) => x + 1); return; }
        if (!stick.current && seen) setBelow((x) => x + 1);
        comeIn(n);
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages', ...(all ? {} : { filter: `channel=eq.${channel}` }) }, (p) => {
        if (theirs(p.new as Message)) return;
        // laid over the one held: a long field that didn't change isn't sent
        setMsgs((m) => m.map((x) => (x.id === (p.new as Message).id ? { ...x, ...(p.new as Message) } : x)));
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'reactions' }, (p) => {
        // your own is on the screen from the tap: it comes down the line too, and counts once
        if (p.eventType === 'INSERT' && !theirs(p.new as Reaction)) setReactions((r) => (r.some(same(p.new as Reaction)) ? r : [...r, p.new as Reaction]));
        if (p.eventType === 'DELETE') {
          const o = p.old as Reaction;
          setReactions((r) => r.filter((x) => !same(o)(x)));
        }
      })
      .subscribe(reopened(() => catchNow.current()));
    return () => { alive = false; supabase.removeChannel(ch); };
  }, [channel, load, lid]); // eslint-disable-line react-hooks/exhaustive-deps

  // a jump asked for (a search result, a shared link): load around it, then let the caller clear it
  useEffect(() => {
    if (!jump) return;
    target.current = jump;
    const el = document.getElementById(`msg-${jump}`);
    if (el && msgs.some((m) => m.id === jump)) { stick.current = false; setLit(jump); }
    else void loadAround(jump);
    onJumped?.();
  }, [jump]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    if (lit == null) return;
    document.getElementById(`msg-${lit}`)?.scrollIntoView({ block: 'center' });
    const t = setTimeout(() => setLit(null), 2600);
    return () => clearTimeout(t);
  }, [lit, msgs.length]);

  // keep pinned to the bottom unless the user scrolled up
  useLayoutEffect(() => {
    const el = scroller.current, from = foot.current;
    foot.current = null;
    if (!el || lit != null) return;
    if (stick.current) el.scrollTop = el.scrollHeight;
    // older messages went in above what is being read: it stays where it was
    else if (from != null) el.scrollTop = el.scrollHeight - from;
  }, [msgs, out.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const opening = useRef(0), placeNow = useRef<() => void>(undefined);   // until when the chat is still opening, and how it finds its place
  const moved = useFoot(scroller, inner, stick, picker == null ? null : `msg-${picker}`, () => placeNow.current?.());
  const toBottom = () => {
    setBelow(0);
    target.current = null;
    stick.current = true; opening.current = 0;
    if (gap) { void load().then(said); return; }
    const el = scroller.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  };

  // mark read
  const lastId = msgs[msgs.length - 1]?.id;
  useEffect(() => {
    if (!me || !lastId || gap) return;
    // tell the app shell straight away (the badge), then the server
    const rows = new Map<string, number>();
    if (!all) rows.set(channel, lastId);
    else for (const m of msgs) rows.set(m.channel, Math.max(rows.get(m.channel) ?? 0, m.id));   // the merged feed reads every channel it showed
    for (const [c, id] of rows) window.dispatchEvent(new CustomEvent('sak:read', { detail: { channel: c, id } }));
    supabase.from('chat_reads').upsert([...rows].map(([c, id]) => ({ team_id: me.id, channel: c, last_read_id: id }))).then(() => {});
  }, [lastId, me?.id, channel]); // eslint-disable-line react-hooks/exhaustive-deps

  // A photo picked, taken or pasted: shown above the composer until it goes with the message (or is taken off), and made
  // ready while its caption is written. One that can't go says so now, and not once it has been sent
  const pickPhoto = (f: File | null | undefined) => {
    if (!f || !me || lid == null) return;
    const preview = URL.createObjectURL(f);
    const ready = readyPhoto(lid, me.id, f).catch((e: Error) => { toast(e.message, 'err'); setPhoto((p) => (p?.preview === preview ? null : p)); return null; });
    setPhoto((p) => { if (p) URL.revokeObjectURL(p.preview); return { preview, ready }; });
  };
  const dropPhoto = () => setPhoto((p) => { if (p) URL.revokeObjectURL(p.preview); return null; });

  // which messages their writer can still fix: their own words, in the last fifteen minutes, not on the voice's line
  // (it has already answered what was asked), and never a photo with no caption or anything that is more than words
  // (a card, a poll, a trade's line)
  const canEdit = (m: Message) => !!me && m.kind === 'user' && m.team_id === me.id && !m.deleted && !muted && m.body !== IMAGE_BODY
    && !m.channel.startsWith('garry:') && !(m.meta && Object.keys(m.meta).some((k) => k !== 'image' && k !== 'no_ai')) && Date.now() - new Date(m.created_at).getTime() < EDIT_MINUTES * 60_000;
  const startEdit = (m: Message) => {
    if (!editing) aside.current = text;
    editingNow.current = true;
    setEditing(m); setReplyTo(null); setTray(false); setPicker(null); setText(m.body);
    write();
  };
  const answer = (m: Message) => { setReplyTo(m); setPicker(null); write(); };
  const stopEdit = () => { setEditing(null); setText(aside.current); aside.current = ''; setTimeout(() => { editingNow.current = false; }, 0); };
  const saveEdit = async (raw: string) => {
    const m = editing, body = raw.trim();
    if (!m || sending) return;
    if (!body || body === m.body) { stopEdit(); return; }
    if (!mayPost(body)) { toast(POST_REFUSED, 'err'); return; }
    if (!canEdit(m)) { toast(`A message can be changed for ${EDIT_MINUTES} minutes`, 'err'); stopEdit(); return; }
    // its new words are the AI's to read, unless it was sent marked (aiAllowed.ts)
    if (!m.channel.startsWith('dm:') && !m.meta?.no_ai && !(await askAi())) return;
    setSending(true);
    const edited_at = new Date().toISOString();
    const { error } = await supabase.from('messages').update({ body, edited_at }).eq('id', m.id);
    setSending(false);
    if (error) { toast(error.message, 'err'); return; }
    setMsgs((list) => list.map((x) => (x.id === m.id ? { ...x, body, edited_at } : x)));
    stopEdit();
  };

  // a second tap before the box has been drawn empty is the same one, and so is one while a photo is still being made ready
  const tapped = useRef<string | null>(null), gone = useRef<unknown>(null);
  useEffect(() => { tapped.current = null; });
  const send = async (raw: string) => {
    if (editing) return saveEdit(raw);
    const body = raw.trim();
    if ((!body && !photo) || !me || !session || lid == null || sending || tapped.current === raw || (photo && gone.current === photo)) return;
    const dest = all && replyTo ? replyTo.channel : postTo;   // replying from the merged feed answers in the message's own channel
    if (!mayPost(body)) { toast(POST_REFUSED, 'err'); return; }
    tapped.current = raw;
    gone.current = photo;
    // in the store app the AI that reads this room is named before the first message reaches it: a no sends it too, marked so
    // the AI never reads it, and only the question put aside keeps it here (aiAllowed.ts)
    const read = dest.startsWith('dm:') || await aiMayRead();
    const picture = read === null ? null : photo ? await photo.ready : undefined;
    if (picture === null) { tapped.current = gone.current = null; return; }
    setText((t) => (t.startsWith(raw) ? t.slice(raw.length).trimStart() : t));   // what was typed since is the next one's
    setReplyTo(null); setTray(false); dropPhoto();
    stick.current = true; opening.current = 0;   // it goes to what was just said, even while it was still finding where to open
    // said while reading something further back: the chat goes to its newest, where it will be
    if (gap) { target.current = null; void load(); }
    say({ user: session.user.id, league: lid, team: me.id, channel: dest, body: body || IMAGE_BODY, reply_to: replyTo?.id ?? null, after: here.current[here.current.length - 1]?.id ?? 0, photo: picture?.photo, no_ai: read ? undefined : true }, picture?.blob);
  };

  const react = async (m: Message, emoji: string) => {
    setPicker(null);
    if (!me || muted) return;
    const row = { message_id: m.id, team_id: me.id, emoji }, is = same(row), mine = reactions.some(is);
    const put = () => setReactions((r) => (r.some(is) ? r : [...r, row])), take = () => setReactions((r) => r.filter((x) => !is(x)));
    if (mine) take(); else put();
    const { error } = mine ? await supabase.from('reactions').delete().match(row) : await supabase.from('reactions').insert(row);
    // it didn't get there: back as it was, and said (one already there, from another of their screens, is there)
    if (error && error.code !== '23505') { if (mine) put(); else take(); toast(error.message, 'err'); }
  };

  const remove = async (m: Message) => {
    setPicker(null);
    if (!confirm('Delete this message?')) return;
    const gone = { deleted: true, body: '(deleted)' };
    const { error } = await supabase.from('messages').update(gone).eq('id', m.id);
    if (error) toast(error.message, 'err');
    else setMsgs((list) => list.map((x) => (x.id === m.id ? { ...x, ...gone } : x)));
  };

  // a message out of the league, to a group chat or a friend: who said it, what, and a link back to it here
  // inside the store app this page's own address is capacitor://localhost: the link is the one app's
  const linkTo = (m: Message) => (isNativeApp() ? appLink(`/chat?m=${m.id}`) : `${location.origin}${location.pathname}#/chat?m=${m.id}`);
  const share = async (m: Message, image?: string | null) => {
    setPicker(null);
    const who = m.kind === 'bot' ? bot : m.kind === 'system' ? (league?.name ?? 'The league') : team(m.team_id)?.gm_name ?? 'Someone';
    const body = m.body === IMAGE_BODY ? '' : m.body;
    const how = await shareOut({ title: `${who} in ${league?.name ?? 'the chat'}`, text: body ? `${who}: “${body}”` : `${who} posted a photo`, url: linkTo(m), image });
    if (how === 'copied') toast('Copied: paste it anywhere');
  };
  const copy = async (m: Message) => {
    setPicker(null);
    try { await navigator.clipboard.writeText(m.body); toast('Copied'); } catch { toast('Couldn’t copy', 'err'); }
  };

  const byId = useMemo(() => new Map(msgs.map((m) => [m.id, m])), [msgs]);
  // the comments on each trade line: the replies to it (a trade's card shows the latest and counts them)
  const comments = useMemo(() => {
    const c = new Map<number, Message[]>();
    for (const m of msgs) if (m.reply_to != null && m.kind === 'user' && tradeOf(byId.get(m.reply_to))) c.set(m.reply_to, [...(c.get(m.reply_to) ?? []), m]);
    return c;
  }, [msgs, byId]);
  // a reply's quote of what it answers: a league line (a trade) has no GM, so it shows as the line
  const quoteOf = (p: Message) => p.kind === 'system' ? (tradeOf(p) ? `💬 On the trade: ${p.body.replace(/^(🔄 TRADE! |🤝 )/u, '')}` : p.body.slice(0, 90)) : `${team(p.team_id)?.gm_name}: ${p.body === IMAGE_BODY ? '📷 Photo' : p.body.slice(0, 80)}`;
  // a new filter starts at the newest of what it shows
  useEffect(() => {
    if (!feed) return;
    stick.current = true; opening.current = 0;
    requestAnimationFrame(() => { const el = scroller.current; if (el) el.scrollTop = el.scrollHeight; });
  }, [feed, what, gm?.id, mentions]);
  // Escape closes a photo, and Android's Back
  useLayoutEffect(() => {
    if (!viewer) return;
    const me = { close: () => setViewer(null) }, away = bringFront(me);
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && inFront(me)) setViewer(null); };
    document.addEventListener('keydown', k);
    return () => { away(); document.removeEventListener('keydown', k); };
  }, [viewer]);
  // what the filter lets through; a sparse filter reaches back on its own until it has a screenful or the start
  const blocks = useBlocks(lid);
  // behind by a good few messages when the app opened: offer the catch-up over the feed, until it's closed or the chat is left
  const behind = useSince(feed ? lid : null);
  useEffect(() => () => { if (feed && lid != null) clearSince(lid); }, [feed, lid]);
  const seen = useMemo(() => (blocks.blocked.size ? msgs.filter((m) => m.kind !== 'user' || m.team_id == null || !blocks.blocked.has(m.team_id)) : msgs), [msgs, blocks.blocked]);
  const shown = useMemo(() => (feed && (what !== 'all' || gm) ? seen.filter((m) => chatMatch(m, what, gm, mentions, (id) => byId.get(id))) : seen), [seen, feed, what, gm, mentions, byId]);
  showRef.current = (m) => !(feed && (what !== 'all' || gm)) || chatMatch(m, what, gm, mentions, (id) => byId.get(id));
  // and at its foot what is on its way: under a filter that would leave it out too, once it has to wait, so nobody thinks it went
  const drawn = [...shown, ...out.map((x) => asMessage(x, now)).filter((m) => waits.has(m.id) || showRef.current(m))];
  const [stuck, setStuck] = useState(false), sparse = feed && shown.length < 30 && older;
  const further = () => { const first = here.current[0]; if (first && !loading.current) void load(first.id).then((no) => setStuck(!!no)); };
  useEffect(() => {
    if (!sparse || !msgs.length || loading.current) return;
    stick.current = shown.length === 0;
    further();
  }, [sparse, shown.length, msgs.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useWhenBack(sparse && stuck, further);
  useLayoutEffect(() => {
    if (placed.current || !landed.current || !me || !marksNow || target.current || jump) return;
    placed.current = true;
    setNewAt(leftOff(shown, marksNow, me.id));
  }, [shown, marksNow]); // eslint-disable-line react-hooks/exhaustive-deps
  // The chat opens on the newest message; with more new ones than fit on the screen it opens on the line instead, so they are
  // read in the order they were written, and the button to the latest says how many there are. A poll or a trade is read a
  // moment after its line and can be what makes them not fit, so it is placed again until it has settled or a finger is on it.
  const place = () => {
    const el = scroller.current, line = newLine.current;
    if (!newAt || !el || !line || performance.now() > opening.current) return;
    el.scrollTop = el.scrollHeight;
    const up = el.getBoundingClientRect().top - line.getBoundingClientRect().top;
    stick.current = up <= 0;
    if (up > 0) { el.scrollTop -= up + 10; setBelow(newAt.n); }
  };
  placeNow.current = place;
  useLayoutEffect(() => { if (newAt && stick.current) { opening.current = performance.now() + 4000; place(); } }, [newAt?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const mention = /@(\w*)$/.exec(text)?.[1];
  const suggestions = mention !== undefined ? [...teams.map((t) => t.gm_name), bot, 'everyone'].filter((n) => n.toLowerCase().startsWith(mention.toLowerCase())) : [];

  // the week's chirp: the post with the most reactions in the last seven days, two at least, pinned over the feed
  const chirp = useMemo(() => {
    if (!feed || what !== 'all' || gm) return null;
    const since = now - 7 * 86_400_000;
    const n = new Map<number, number>();
    for (const r of reactions) n.set(r.message_id, (n.get(r.message_id) ?? 0) + 1);
    let best: { m: Message; n: number } | null = null;
    for (const m of msgs) {
      if (m.kind !== 'user' || m.deleted || Date.parse(m.created_at) < since) continue;
      const k = n.get(m.id) ?? 0;
      if (k >= 2 && (!best || k > best.n)) best = { m, n: k };
    }
    return best;
  }, [feed, what, gm, msgs, reactions, now]);

  // who's typing where this chat shows: the feed shows the main room and the draft room, a channel itself
  const typing = useTyping(lid, (c) => (feed || all ? c === 'general' || (feed && c === 'draft') : c === channel)).filter((id) => id !== me?.id && !blocks.blocked.has(id));

  // the league's own line opens on its mark, drawn like every other icon; a member's emoji stays as they sent it
  const leagueLine = (line: string) => { const body = saidLine(line), said = words(body); return said === body ? highlight(body) : <>{lead(body.slice(0, body.length - said.length))} {highlight(said)}</>; };
  // whether a message's words hold something to tap: a page, a link, a player's name
  const holds = (body: string) => body.split(CUTS).some((part) => part.startsWith('👉') || URL_RE.test(part) || (!part.startsWith('@') && namesIn(part).some((x) => x.id != null)));
  const highlight = (body: string) =>
    body.split(CUTS).map((part, i) => part.startsWith('👉')
      ? <Link key={i} to={part.replace(/^👉\s*#/u, '').replace(/[.,!?)]+$/, '')} onClick={(e) => e.stopPropagation()} className="mx-0.5 inline-flex items-center gap-1 rounded-full bg-emerald-400/20 px-2 py-1 text-xs font-bold text-emerald-200 ring-1 ring-inset ring-emerald-400/40 hover:bg-emerald-400/30">👉 {linkLabel(part.replace(/^👉\s*#/u, ''))}</Link>
      : URL_RE.test(part)
      ? <a key={i} href={part.replace(/[.,!?)]+$/, '')} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="break-all font-semibold text-sky-300 underline decoration-sky-300/40 underline-offset-2">{part.replace(/^https?:\/\/(www\.)?/, '').slice(0, 48)}{part.replace(/^https?:\/\/(www\.)?/, '').length > 48 ? '…' : ''}</a>
      : part.startsWith('@')
      ? <span key={i} data-at className={`font-semibold ${me && part.slice(1).toLowerCase() === me.gm_name.toLowerCase() ? 'rounded bg-amber-400/30 px-0.5 text-amber-200' : 'text-sky-300'}`}>{part}</span>
      : named(part, i));

  // an empty screen: still being read, not to be had, or truly nothing here
  const unread = !msgs.length && readYet === 'no', lost = !msgs.length && readYet === 'lost', none = drawn.length === 0 && !unread && !lost;
  // where a message came from, shown on the merged feed
  const tagOf = (c: string) => {
    if (c === 'general') return { label: 'Trash Talk', cls: 'bg-goal/20 text-rose-200' };
    if (c === 'draft') return { label: 'Draft room', cls: 'bg-amber-400/20 text-amber-200' };
    if (c.startsWith('garry:')) return { label: '🔒 Only you', cls: 'bg-emerald-500/20 text-emerald-200' };
    if (c.startsWith('dm:')) return { label: `DM · ${withWhom(c)?.gm_name ?? '?'}`, cls: 'bg-sky-500/20 text-sky-200' };
    return { label: c, cls: 'bg-white/10 text-slate-300' };
  };
  // and who reads a reply to it
  const answerTo = (c: string) => (c === 'general' ? 'to everyone' : c === 'draft' ? 'in the draft room' : c.startsWith('garry:') ? `to ${bot}` : c.startsWith('dm:') ? `to ${tagOf(c).label.replace('DM · ', '')}` : 'here');
  // in the one feed the main room needs no label: only the draft room and the private lines say where they are
  const Tag = ({ c }: { c: string }) => { if (!all || (feed && c === 'general')) return null; const t = tagOf(c); return <span className={`rounded px-1 py-px text-[10px] font-semibold ${t.cls}`}>{lead(t.label)}</span>; };
  const isGarry = postTo.startsWith('garry:');
  // what the empty box says, as much of it as the box has room for
  const hint = useHint(box, photo ? ['Add a caption…'] : replyTo && all ? [`Reply ${answerTo(replyTo.channel)}…`, 'Reply…'] : isGarry ? (noAi ? [`Ask ${bot} about the ${pool ? 'pool' : 'league'}…`, 'Ask…'] : [`Ask ${bot} anything…`, 'Ask anything…'])
    : postTo === 'draft' ? ['Chirp the picks…'] : postTo.startsWith('dm:') ? [`Message ${withWhom(postTo)?.gm_name ?? 'them'} privately…`, 'Just the two of you…', 'Private…'] : all ? [`Post, or ask ${bot}…`, 'Post, or ask…', 'Post…']
      : channel.startsWith('game:') ? ['Talk about the game…', 'The game…'] : [`Talk trash, or ask ${bot}…`, 'Talk trash…']);
  const roastTarget = useMemo(() => { const others = teams.filter((t) => t.id !== me?.id && t.role !== 'spectator'); return others.length ? others[Math.floor(Math.random() * others.length)].gm_name : null; }, [teams, me?.id]);
  // Garry is "typing" for a bit after someone asks him something: anything said on his own line, or his name in a room he
  // reads. The message says where that was; the box may be pointed somewhere else by now
  const last = msgs[msgs.length - 1];
  const asked = !!last && last.kind === 'user' && last.team_id === me?.id && (last.channel.startsWith('garry:')
    || (!last.channel.startsWith('dm:') && new RegExp(`\\b${bot.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(last.body)));
  const [, tick] = useState(0);
  useEffect(() => { if (!asked) return; const t = setTimeout(() => tick((n) => n + 1), 25_000); return () => clearTimeout(t); }, [asked, last?.id]);
  const garryTyping = asked && Date.now() - new Date(last!.created_at).getTime() < 25_000;
  // don't rely on realtime alone for his answer: poll briefly while he's "typing"
  useEffect(() => {
    if (!garryTyping || !last) return;
    const i = setInterval(async () => {
      const { data } = await supabase.from('messages').select('*').eq('channel', last.channel).gt('id', last.id).order('id');
      if (data?.length) setMsgs((m) => [...m, ...(data as Message[]).filter((x) => !m.some((y) => y.id === x.id))]);
    }, 3000);
    return () => clearInterval(i);
  }, [garryTyping, last?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // chat_report tells whoever runs the pool, unless the message is theirs, and Super Pools either way
  const toldWho = (m: Message) => (teams.find((t) => t.id === m.team_id)?.is_commish ? 'Thanks. It’s been reported to Super Pools.' : kind === 'predict' ? 'Thanks. The host has been told.' : 'Thanks. The commissioner has been told.');
  const reportMsg = async (m: Message) => {
    setPicker(null);
    try { await blocks.report(m.id); toast(toldWho(m)); }
    catch (e) { toast((e as Error).message.replace(/^.*?ERROR:\s*/, ''), 'err'); }
  };
  const blockTeam = async (id: number) => {
    setAsking(null); setPicker(null);
    try { await blocks.block(id); toast('Blocked. You won’t see their messages.'); }
    catch (e) { toast((e as Error).message.replace(/^.*?ERROR:\s*/, ''), 'err'); }
  };
  // the actions under a message once it's tapped: reactions, then reply, copy, share and (your own) delete
  const actions = (m: Message, mine: boolean, image?: ChatImage | null) => picker === m.id && (
    <div onMouseDown={keepsCursor} className="animate-pop mt-1 flex w-max max-w-[calc(100vw-var(--sal)-var(--sar)-3.5rem)] flex-wrap items-center gap-1 rounded-2xl border border-white/10 bg-[#16213b]/95 px-2 py-1 shadow-2xl backdrop-blur">
      {m.kind === 'user' && REACTIONS.map((e) => <button key={e} type="button" aria-label={`React ${e}`} className="relative text-lg transition after:absolute after:-inset-x-0.5 after:-inset-y-2 after:content-[''] hover:scale-125" onClick={() => react(m, e)}>{e}</button>)}
      <span className="mx-0.5 h-5 w-px bg-white/10" />
      {m.kind === 'user' && !muted && <button className="relative grid h-7 w-7 place-items-center rounded-full after:absolute after:-inset-x-0.5 after:-inset-y-2 after:content-[''] text-slate-300 hover:bg-white/10" title="Reply" aria-label="Reply" onClick={() => answer(m)}><Reply size={15} /></button>}
      {!image && <button className="relative grid h-7 w-7 place-items-center rounded-full after:absolute after:-inset-x-0.5 after:-inset-y-2 after:content-[''] text-slate-300 hover:bg-white/10" title="Copy" aria-label="Copy" onClick={() => copy(m)}><Copy size={14} /></button>}
      <button className="relative grid h-7 w-7 place-items-center rounded-full after:absolute after:-inset-x-0.5 after:-inset-y-2 after:content-[''] text-slate-300 hover:bg-white/10" title="Share to another app" aria-label="Share" onClick={async () => share(m, image ? await signedUrl(image.path) : null)}><Share2 size={14} /></button>
      {mine && canEdit(m) && <button className="relative grid h-7 w-7 place-items-center rounded-full after:absolute after:-inset-x-0.5 after:-inset-y-2 after:content-[''] text-slate-300 hover:bg-white/10" title={`Fix this message (for ${EDIT_MINUTES} minutes after it's sent)`} aria-label="Edit" onClick={() => startEdit(m)}><Pencil size={14} /></button>}
      {mine && !m.deleted && <button className="relative grid h-7 w-7 place-items-center rounded-full after:absolute after:-inset-x-0.5 after:-inset-y-2 after:content-[''] text-red-300 hover:bg-white/10" title="Delete" aria-label="Delete" onClick={() => remove(m)}><Trash2 size={14} /></button>}
      {/* someone else's message: report it to the commissioner, or stop seeing that member (migration 398) */}
      {blocks.ready && !mine && m.kind === 'user' && m.team_id != null && !m.deleted && (asking === m.id ? (
        <span className="flex basis-full flex-wrap items-center gap-1.5 pt-1 text-xs text-slate-200">
          <span className="min-w-0 flex-1">Block {team(m.team_id)?.gm_name ?? 'this member'}? You won’t see their messages. Unblock on your Profile.</span>
          <button className="rounded-full bg-red-500/20 px-2.5 py-1 font-semibold text-red-200 ring-1 ring-red-400/30" onClick={() => blockTeam(m.team_id!)}>Block</button>
          <button className="rounded-full px-2 py-1 text-mute" onClick={() => setAsking(null)}>Cancel</button>
        </span>
      ) : (
        <>
          <button className="relative grid h-7 w-7 place-items-center rounded-full after:absolute after:-inset-x-0.5 after:-inset-y-2 after:content-[''] text-slate-300 hover:bg-white/10" title="Report this message" aria-label="Report this message" onClick={() => reportMsg(m)}><Flag size={14} /></button>
          <button className="relative grid h-7 w-7 place-items-center rounded-full after:absolute after:-inset-x-0.5 after:-inset-y-2 after:content-[''] text-slate-300 hover:bg-white/10" title="Block this member" aria-label="Block this member" onClick={() => setAsking(m.id)}><Ban size={14} /></button>
        </>
      ))}
    </div>
  );

  let prevDay = '';
  const own = bubble(me?.color);   // your own messages, in your team's colour with words that read on it
  return (
    <div className={`flex min-h-0 flex-col ${className}`}>
      <div className="relative flex min-h-0 flex-1 flex-col">
      {/* over the feed, not in it: the chat opens at its newest message, and the offer has to be seen from there */}
      {behind && lid != null && what === 'all' && !gm && worthCatchingUp(behind.missed) && (
        <div className="max-h-[85%] shrink-0 overflow-y-auto px-2 pt-2">
          <CatchUpCard league={lid} since={behind.since} missed={behind.missed} onClose={() => clearSince(lid)}
            onOpen={(id) => { stick.current = false; opening.current = 0; if (msgs.some((m) => m.id === id)) setLit(id); else loadAround(id); }} />
        </div>
      )}
      {/* `relative`: a message's button for a screen reader is drawn out of sight, and without it is laid out as far down the
          window as the feed is long, which let the whole chat be scrolled off the screen */}
      <div ref={scroller} className="relative min-h-0 flex-1 overflow-y-auto px-2 py-3"
        onPointerDown={() => { opening.current = 0; }} onWheel={() => { opening.current = 0; }} onScroll={(e) => { if (moved(e.currentTarget) && !gap) setBelow(0); }}>
        <div ref={inner} className="space-y-1">
        {older && msgs.length > 0 && (
          <button className="btn-ghost btn-sm mx-auto mb-2 flex" onClick={() => { stick.current = false; void load(msgs[0]?.id).then(said); }}>Load older</button>
        )}
        {chirp && (
          <button type="button" onClick={() => { stick.current = false; setLit(chirp.m.id); }}
            className="mx-auto mb-2 flex w-full max-w-md items-center gap-2.5 rounded-2xl border border-gold/30 bg-gradient-to-r from-gold/[.14] via-gold/[.06] to-transparent px-3 py-2 text-left">
            <span className="text-xl"><Ico e="🏆" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[10px] font-black uppercase tracking-[.16em] text-gold">Chirp of the week</span>
              <span className="block truncate text-sm"><b>{team(chirp.m.team_id)?.gm_name}</b>: {chirp.m.body === IMAGE_BODY ? <><Ico e="📷" /> a photo</> : chirp.m.body}</span>
            </span>
            <span className="num shrink-0 rounded-full bg-white/[.08] px-2 py-0.5 text-xs font-bold">{chirp.n} reactions</span>
          </button>
        )}
        {unread && <OnTheirWay />}
        {lost && <LoadError what="the chat" onRetry={open} />}
        {none && !isGarry && (!feed || (what === 'all' && !gm)) && <div className="py-10 text-center text-sm text-mute">{kind === 'predict' ? 'No messages yet. Say something about your first call.' : <>No messages yet. Fire the first shot. <Ico e="🏒" /></>}</div>}
        {feed && none && !isGarry && (what !== 'all' || gm) && (older && stuck ? <LoadError what="older messages" onRetry={further} /> : (
          <div className="py-10 text-center text-sm text-mute">{older ? 'Looking further back…' : `Nothing here yet${gm ? ` from ${gm.gm_name}` : ''}.${gm && !mentions ? ' Turn on “and mentions” to see the league’s lines about them.' : ' Try another filter.'}`}</div>
        ))}
        {isGarry && none && (
          <div className="px-3 py-8 text-center">
            <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-500/15 text-4xl ring-1 ring-emerald-400/30"><Ico e={brand.bot.emoji} /></div>
            <div className="mt-2 font-semibold">Your private line to {bot}</div>
            <div className="mx-auto mt-1 max-w-sm text-sm text-mute">{pool ? 'Ask who’s winning, what closes next, how your calls are doing, what you missed or how the pool scores.'
              : ours`Ask about standings, your lineup, any player, tonight’s games, trades, pickups, the draft, bets${showsFeature(league, 'money') ? ', rules or the prize money' : ' or the rules'}.`} Only you can see this. Expect some cheek.</div>
          </div>
        )}
        {drawn.map((m, i) => {
          const day = dayKey(m.created_at);
          const daySep = day !== prevDay ? (
            <div key={`d-${day}`} className="flex justify-center py-1.5">
              <span className="rounded-full border border-white/10 bg-[#0d1528]/90 px-3 py-0.5 text-[11px] font-bold text-slate-300 shadow backdrop-blur">{dayWords(day, now)}</span>
            </div>
          ) : null;
          // the line where the member left off, above the first message that came after
          const sep = newAt?.id !== m.id ? daySep : (
            <>{daySep}
              <div ref={newLine} role="separator" aria-label={`${newAt.n} new since you were here`} className="flex items-center gap-2 px-1 py-1.5">
                <span className="h-px flex-1 bg-gradient-to-r from-transparent to-gold/60" />
                <span className="rounded-full bg-gold/[.14] px-2.5 py-0.5 text-[10px] font-black uppercase tracking-[.14em] text-gold ring-1 ring-gold/30">{newAt.n} new since you were here</span>
                <span className="h-px flex-1 bg-gradient-to-l from-transparent to-gold/60" />
              </div>
            </>
          );
          const newDay = day !== prevDay;
          prevDay = day;
          const glow = lit === m.id ? 'rounded-2xl ring-2 ring-gold/70 bg-gold/[.08] transition' : '';
          if (m.kind === 'system') {
            const pollId = typeof m.meta?.poll === 'number' ? m.meta.poll : null;
            const tradeId = tradeOf(m);
            if (tradeId != null) return (
              <Fragment key={m.id}>{sep}
                <div id={`msg-${m.id}`} className={`flex flex-col items-center px-1 py-1.5 ${glow}`}>
                  <TradeChatCard id={tradeId} m={m} comments={comments.get(m.id) ?? []} reactions={reactions.filter((r) => r.message_id === m.id)} muted={muted || !me}
                    onReact={(e) => react(m, e)} onComment={() => answer(m)} onJump={(id) => { stick.current = false; setLit(id); }} />
                  {pollId != null && <PollCard id={pollId} />}
                </div>
              </Fragment>
            );
            const line = <Bubble open={picker === m.id} onTap={() => setPicker(picker === m.id ? null : m.id)} holds={holds(m.body)} className={`max-w-[92%] cursor-pointer whitespace-pre-line rounded-full border border-white/10 bg-white/[.05] px-3.5 py-1.5 text-center text-xs font-medium text-slate-300 ${compact ? '' : 'sm:text-sm'}`}><Tag c={m.channel} /> {leagueLine(m.body)}</Bubble>;
            return (
              <Fragment key={m.id}>{sep}
                <div id={`msg-${m.id}`} className={`flex flex-col items-center py-1 ${glow}`}>
                  {pollId != null ? <PollCard id={pollId} tag={<Tag c={m.channel} />}>{line}</PollCard> : line}
                  {actions(m, false)}
                </div>
              </Fragment>
            );
          }
          if (m.kind === 'bot') {
            const parent = m.reply_to ? byId.get(m.reply_to) : undefined;
            return (
              <Fragment key={m.id}>{sep}
                <div id={`msg-${m.id}`} className={`flex gap-2 pt-2 ${glow}`}>
                  <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gradient-to-br from-emerald-300 to-emerald-800 text-sm shadow-[0_4px_14px_-4px_rgba(52,211,153,.9)] ring-1 ring-emerald-300/40"><Ico e={brand.bot.emoji} plain className="text-white" /></div>
                  <div className="max-w-[85%]">
                    <div className="mb-0.5 px-1 text-[11px]"><span className="font-semibold text-emerald-300">{bot}</span> <span className="text-mute">· {pool ? 'the pool’s voice' : 'league bot'} · {ago(m.created_at, now)}</span> <Tag c={m.channel} /></div>
                    <Bubble open={picker === m.id} onTap={() => setPicker(picker === m.id ? null : m.id)} holds={holds(m.body)} className="cursor-pointer rounded-2xl rounded-bl-md border border-emerald-400/25 bg-gradient-to-br from-emerald-500/20 to-emerald-900/30 px-3 py-2 text-[15px] leading-snug shadow-[0_8px_24px_-14px_rgba(52,211,153,.8)]">
                      {parent && <div className="mb-1 border-l-2 border-emerald-500/50 pl-2 text-xs opacity-75">{team(parent.team_id)?.gm_name}: {parent.body.slice(0, 80)}</div>}
                      <span className="whitespace-pre-wrap break-words">{highlight(saidLine(m.body))}</span>
                    </Bubble>
                    {actions(m, false)}
                  </div>
                </div>
              </Fragment>
            );
          }
          const t = team(m.team_id);
          const mine = m.team_id === me?.id;
          const prev = drawn[i - 1], going = m.id < 0;
          const grouped = !newDay && prev && prev.kind === 'user' && prev.team_id === m.team_id && prev.channel === m.channel && new Date(m.created_at).getTime() - new Date(prev.created_at).getTime() < 5 * 60_000;
          const rx = reactions.filter((r) => r.message_id === m.id);
          const counts = REACTIONS.map((e) => ({ e, n: rx.filter((r) => r.emoji === e).length, me: rx.some((r) => r.emoji === e && r.team_id === me?.id), who: rx.filter((r) => r.emoji === e).map((r) => team(r.team_id)?.gm_name).filter(Boolean).join(', ') })).filter((x) => x.n);
          const parent = m.reply_to ? byId.get(m.reply_to) : undefined;
          const img = m.deleted ? null : imageOf(m.meta, lid);
          const words = img && m.body === IMAGE_BODY ? '' : m.body;
          // a pool posted from its own page (migration 311) shows as a card to join, in place of the bubble
          const pc = m.deleted ? null : poolCardOf(m.meta);
          return (
            <Fragment key={m.id}>{sep}
              <div id={`msg-${m.id}`} className={`flex gap-2 ${mine ? 'flex-row-reverse' : ''} ${grouped ? '' : 'pt-2'} ${glow}`}>
                <div className="w-7 shrink-0">{!grouped && !mine && t && <Link to={sideOf(t.id)} aria-label={pool ? t.gm_name : t.name}><TeamBadge team={t} size={28} /></Link>}</div>
                <div className={`flex max-w-[80%] flex-col ${mine ? 'items-end' : 'items-start'}`}>
                  {!grouped && !mine && (
                    <div className="mb-0.5 px-1 text-[11px]"><Link to={sideOf(t?.id)} className="reach font-semibold hover:underline" style={{ color: readable(t?.color ?? '#888') }}>{t?.gm_name}</Link> <span className="text-mute">· {ago(m.created_at, now)}</span> <Tag c={m.channel} /></div>
                  )}
                  {!grouped && mine && all && <div className="mb-0.5 px-1 text-[11px]"><Tag c={m.channel} /> {!going && <span className="text-mute">{ago(m.created_at, now)}</span>}</div>}
                  {pc ? <Bubble open={picker === m.id} onTap={() => setPicker(picker === m.id ? null : m.id)} holds><PoolInviteCard card={pc} mine={mine} /></Bubble> : <Bubble open={picker === m.id} onTap={() => setPicker(picker === m.id ? null : m.id)} holds={!!img || holds(words)} still={going}
                    className={`rounded-2xl text-left text-[15px] leading-snug ${going ? '' : 'cursor-pointer transition active:scale-[.98]'} ${img ? `p-1 ${words ? 'min-w-44' : ''}` : 'px-3 py-1.5'} ${m.deleted ? 'italic text-mute' : ''} ${mine ? 'rounded-br-md [&_[data-at]]:text-current! [&_a]:text-current!' : 'rounded-bl-md border border-white/[.07] bg-white/[.06]'}`}
                    style={mine ? { color: own.ink, background: own.background, boxShadow: `inset 0 1px 0 rgba(255,255,255,.2), 0 8px 20px -12px ${me?.color}` } : undefined}>
                    {parent && <div className={`mb-1 border-l-2 pl-2 text-xs opacity-75 ${tradeOf(parent) ? 'line-clamp-2 border-gold' : 'border-white/40'} ${img ? 'mx-2 mt-1 [contain:inline-size]' : ''}`}>{quoteOf(parent)}</div>}
                    {img && <Photo img={img} onOpen={going ? undefined : (url) => setViewer({ url, m })} />}
                    {words && <span className={`whitespace-pre-wrap break-words ${img ? 'block px-2 pb-1 pt-0.5 [contain:inline-size]' : ''}`}>{highlight(words)}{m.edited_at && !m.deleted && <span className="ml-1.5 whitespace-nowrap align-baseline text-[10px] font-normal opacity-75" title={`Changed ${ago(m.edited_at, now)}`}>edited</span>}</span>}
                  </Bubble>}
                  {counts.length > 0 && (
                    <div className="-mt-1 flex flex-wrap gap-1 px-1">
                      {counts.map((c) => (
                        <button key={c.e} type="button" title={c.who} aria-label={`${c.e} ${c.n}: ${c.who}`} aria-pressed={c.me} onClick={() => react(m, c.e)} className={`relative rounded-full border px-2 py-1 text-xs leading-4 after:absolute after:-inset-1 after:content-[''] ${c.me ? 'border-sky-400 bg-sky-500/20' : 'border-line bg-rink'}`}>{c.e} {c.n}</button>
                      ))}
                    </div>
                  )}
                  {actions(m, mine, img)}
                  {waits.has(m.id) && <Waiting why={waits.get(m.id)!} foot={i === drawn.length - 1} onNow={() => anyway(m.id)} onBack={() => takeBack(m.id)} />}
                </div>
                {going && !waits.has(m.id) && <span role="img" aria-label="Sending" className="late mb-1.5 self-end text-mute" style={{ animationDelay: '1.2s' }}><Clock size={13} /></span>}
              </div>
            </Fragment>
          );
        })}
        </div>
      </div>

      {/* back to the latest: new messages below while you read back, or a jump that left a gap */}
      {(below > 0 || gap) && (
        <button type="button" onClick={toBottom} className="animate-pop absolute bottom-3 right-3 z-10 flex items-center gap-1 rounded-full bg-sky-500 px-3 py-1.5 text-xs font-bold text-white shadow-[0_8px_24px_-6px_rgba(14,165,233,.8)]">
          <ArrowDown size={14} />{below > 0 ? `${below} new` : 'Latest'}
        </button>
      )}
      </div>

      {(garryTyping || typing.length > 0) && (
        <div className="flex items-center gap-2 px-4 pb-1 text-xs">
          {garryTyping && <span className="flex items-center gap-1 text-emerald-300"><span className="animate-pulse"><Ico e={brand.bot.emoji} /></span> {bot} is typing…</span>}
          {typing.length > 0 && (
            <span className="flex items-center gap-1.5 text-slate-300">
              <span className="flex -space-x-1.5">{typing.slice(0, 3).map((id) => { const t = team(id); return t ? <TeamBadge key={id} team={t} size={16} /> : null; })}</span>
              {typing.map((id) => team(id)?.gm_name).filter(Boolean).slice(0, 2).join(' and ')}{typing.length > 2 ? ` and ${typing.length - 2} more` : ''} {typing.length > 1 ? 'are' : 'is'} typing
              <span className="inline-flex gap-0.5"><span className="h-1 w-1 animate-bounce rounded-full bg-slate-300" /><span className="h-1 w-1 animate-bounce rounded-full bg-slate-300 [animation-delay:.15s]" /><span className="h-1 w-1 animate-bounce rounded-full bg-slate-300 [animation-delay:.3s]" /></span>
            </span>
          )}
        </div>
      )}
      <div onMouseDown={keepsCursor} className="border-t border-white/[.07] bg-[#0b1222]/70 p-2 backdrop-blur-xl">
        {isGarry && !text && <>
          {noAi && <p className="mb-1.5 px-1 text-xs leading-relaxed text-mute">You keep your messages from the AI, so {bot} answers from the {pool ? 'pool' : 'league'}’s own numbers. <button type="button" className="reach link font-semibold" onClick={() => void askAi()}>Let the AI answer</button></p>}
          <div className="scroll-x mb-1 flex gap-1">
            {[...ASK_GARRY.slice(0, 1), ...(roastTarget ? [`Roast ${roastTarget}`] : []), ...(kind === 'predict' ? ASK_POOL : ASK_GARRY.filter((q) => q !== ASK_MONEY || showsFeature(league, 'money'))).slice(1)].map((q) => <button key={q} className="chip shrink-0 py-1 text-xs" onClick={() => send(q)}>{q}</button>)}
          </div>
        </>}
        {editing && (
          <div className="mb-1 flex items-center gap-2 rounded-lg bg-amber-400/10 px-2 py-1 text-xs text-amber-100 ring-1 ring-amber-300/20">
            <Pencil size={12} className="shrink-0" />
            <span className="min-w-0 flex-1 truncate"><b>Fixing your message</b> · {editing.body}</span>
            <button type="button" aria-label="Leave it as it was" className="relative px-1 after:absolute after:-inset-2 after:content-['']" onClick={stopEdit}>✕</button>
          </div>
        )}
        {replyTo && (
          <div className="mb-1 flex items-center gap-2 rounded-lg bg-boards px-2 py-1 text-xs">
            <span className="flex-1 truncate">{tradeOf(replyTo) ? quoteOf(replyTo) : <><Ico e="↩" /> {`${quoteOf(replyTo)}`}</>}</span>
            <button type="button" aria-label="Not a reply after all" className="relative px-1 after:absolute after:-inset-2 after:content-['']" onClick={() => setReplyTo(null)}>✕</button>
          </div>
        )}
        {suggestions.length > 0 && (
          <div className="scroll-x mb-1 flex gap-1">
            {suggestions.map((s) => <button key={s} className="chip" onClick={() => setText(text.replace(/@\w*$/, '@' + s + ' '))}>@{s}</button>)}
          </div>
        )}
        {feed && me && !replyTo && !editing && (
          <div role="group" aria-label="Send to" className="scroll-x mb-1.5 flex items-center gap-1.5 text-xs">
            <span aria-hidden className="shrink-0 font-semibold text-mute">To</span>
            {[{ c: 'general', label: '🔥 Everyone', tip: pool ? 'The whole pool' : 'The whole league' }, { c: `garry:${me.id}`, label: `🔒 ${bot}`, tip: `Your private line to ${bot}` },
              ...(what === 'draft' || postTo === 'draft' ? [{ c: 'draft', label: '📋 Draft room', tip: 'The draft room' }] : []),
              ...[...new Set([...(gm && gm.id !== me.id && can('dm') ? [dmWith(gm.id)] : []), ...(postTo.startsWith('dm:') ? [postTo] : [])])]
                .map((c) => ({ c, label: `🔒 ${withWhom(c)?.gm_name ?? 'Private'}`, tip: `Just you and ${withWhom(c)?.gm_name ?? 'them'}` }))].map((d) => (
              <button key={d.c} type="button" title={d.tip} aria-pressed={postTo === d.c} onClick={() => setTo(d.c)}
                className={`shrink-0 rounded-full px-3 py-1.5 font-semibold transition ${postTo === d.c ? 'bg-white text-ice' : 'border border-white/[.08] bg-white/[.05] text-slate-300'}`}>{lead(d.label)}</button>
            ))}
          </div>
        )}
        {tray && (
          <div className="scroll-x mb-1.5 flex gap-1.5">
            {!isGarry && !muted && !postTo.startsWith('dm:') && <button type="button" className="chip shrink-0 border-sky-300/40 bg-sky-400/15 px-2.5 py-1 text-xs text-sky-100" onClick={() => setPolling(true)}>{lead('📊 Start a poll')}</button>}
            {chirps.map((c) => <button key={c} className="chip shrink-0 py-1 text-xs" onClick={() => send(c)}>{c}</button>)}
          </div>
        )}
        {photo && (
          <div className="mb-1.5 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[.04] p-1.5">
            <img src={photo.preview} alt="" className="h-14 w-14 rounded-lg object-cover" />
            <span className="min-w-0 flex-1 text-xs text-slate-300">Add a caption, or send it as it is</span>
            <button type="button" onClick={dropPhoto} aria-label="Remove the photo" className="grid h-8 w-8 place-items-center rounded-full text-mute hover:bg-white/10"><X size={16} /></button>
          </div>
        )}
        {muted ? <div className="rounded-xl border border-white/10 bg-white/[.04] px-3 py-2.5 text-center text-sm text-mute"><Ico e="🔇" /> The commissioner has switched off {postTo.startsWith('dm:') ? 'DMs' : 'chat'} for your spectator pass.</div> : (
        <form className="flex items-end gap-1.5" onSubmit={(e) => { e.preventDefault(); send(text); }}>
          {/* the extras, in a row over the box: a poll and quick chirps */}
          <button aria-expanded={tray} type="button" className={`btn-ghost h-10 w-10 shrink-0 p-0 ${tray ? 'text-sky-300' : ''}`} onClick={() => setTray(!tray)} title="Chirps and polls" aria-label="Chirps and polls"><Plus size={20} className={`transition ${tray ? 'rotate-45' : ''}`} /></button>
          {!isGarry && <button type="button" className="btn-ghost h-10 w-10 shrink-0 p-0" onClick={() => fileRef.current?.click()} title="Send a photo" aria-label="Send a photo"><ImagePlus size={19} /></button>}
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { pickPhoto(e.target.files?.[0]); e.target.value = ''; }} />
          <Grow
            ref={setBox} className="input max-h-32 min-h-10 min-w-0 flex-1 py-2 placeholder:truncate" across={24} value={text} maxLength={2000}
            placeholder={hint}
            onChange={(e) => { setText(e.target.value); if (me && e.target.value) pingTyping(me.id, postTo); }}
            onPaste={(e) => { const f = [...e.clipboardData.files].find((x) => x.type.startsWith('image/')); if (f && !isGarry) { e.preventDefault(); pickPhoto(f); } }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(text); }
              else if (e.key === 'Escape' && editing) { e.preventDefault(); stopEdit(); }
              // on a keyboard, the up arrow in an empty box takes back the last thing you said
              else if (e.key === 'ArrowUp' && !text && !editing && !photo) { const last = [...shown].reverse().find(canEdit); if (last) { e.preventDefault(); startEdit(last); } }
            }}
          />
          <button className="btn-primary h-10 w-10 shrink-0 p-0" disabled={(!text.trim() && !photo) || sending} aria-label={editing ? 'Save the change' : 'Send'}>{editing ? <Check size={18} /> : <SendHorizontal size={18} />}</button>
        </form>)}
      </div>

      <PollSheet open={polling} onClose={() => setPolling(false)} channel={postTo} onStarted={() => { setTray(false); stick.current = true; opening.current = 0; }} />
      {/* a photo full size, with share and save */}
      {viewer && (
        <div className="px-safe-0 fixed inset-0 z-[60] flex flex-col bg-black/95 backdrop-blur" onClick={() => setViewer(null)}>
          <div className="pt-safe flex items-center gap-2 px-3 py-2" onClick={(e) => e.stopPropagation()}>
            {team(viewer.m.team_id) && <TeamBadge team={team(viewer.m.team_id)} size={28} />}
            <div className="min-w-0 flex-1 text-sm"><div className="truncate font-semibold">{team(viewer.m.team_id)?.gm_name}</div><div className="text-xs text-mute">{ago(viewer.m.created_at, now)}</div></div>
            <button type="button" className="grid h-10 w-10 place-items-center rounded-full bg-white/10" aria-label="Share" onClick={() => share(viewer.m, viewer.url)}><Share2 size={18} /></button>
            <a className="grid h-10 w-10 place-items-center rounded-full bg-white/10" aria-label="Save" href={viewer.url} target="_blank" rel="noopener noreferrer" download><Download size={18} /></a>
            <button type="button" className="grid h-10 w-10 place-items-center rounded-full bg-white/10" aria-label="Close" onClick={() => setViewer(null)}><X size={18} /></button>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center p-2"><img src={viewer.url} alt="" className="max-h-full max-w-full rounded-lg object-contain" /></div>
          {viewer.m.body !== IMAGE_BODY && <div className="pb-safe px-4 py-3 text-center text-sm text-slate-200" onClick={(e) => e.stopPropagation()}>{viewer.m.body}</div>}
        </div>
      )}
    </div>
  );
}
