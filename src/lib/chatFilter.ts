import type { Message, Team } from './types';
import { said } from './plainWords.ts';

// The league chat is one feed (14 October 2026, Patrick: "merge all the chat header bar categories into one chat"):
// every message a member can see, the draft room and private lines included, sorted by what it is so a filter can
// show one kind, one GM, or both. Game threads stay beside their game.
export type ChatKind = 'talk' | 'moves' | 'bets' | 'garry' | 'draft' | 'private' | 'news';
export type ChatWhat = ChatKind | 'all';

// the order and the words the filter shows; a pool's chat has no moves, bets or draft, so empty kinds hide. `{bot}` is the
// voice's own name, and a pool's news is the pool's
export const CHAT_KINDS: { k: ChatWhat; label: string; icon: string }[] = [
  { k: 'all', label: 'Everything', icon: '💬' },
  { k: 'talk', label: 'Talk', icon: '🔥' },
  { k: 'moves', label: 'Transactions', icon: '🔄' },
  { k: 'bets', label: said('Bets'), icon: said('🎲') },
  { k: 'garry', label: '{bot}', icon: '🎙️' },
  { k: 'draft', label: 'Draft', icon: '📋' },
  { k: 'private', label: 'Private', icon: '🔒' },
  { k: 'news', label: '{League} news', icon: '📰' },
];

export const kindWords = (what: ChatWhat, bot: string, pool: boolean) => (CHAT_KINDS.find((k) => k.k === what)?.label ?? '').replace('{bot}', bot).replace('{League}', pool ? 'Pool' : 'League');

// what the league's own lines say they are, by the mark they start with (the SQL writes them, `_sys(...)`)
const MOVES = /^(➕|➖|🔄|🚫|🔁|📣|🛠️|🔒|🛡️ .* co-commissioner)/u;
const MOVES_TEXT = /^(🤝 .*\btrade\b|📋 Keepers)/u;
const BETS = /^(🎲|⚖️|🎰|📖|🐔|🔮|💸)/u;
const BETS_TEXT = /^(✅ Bet on|🏆 .*\b(bet|concedes)\b|🏁 The Book|🏒 The Book|🤝 Push)/u;

export function chatKinds(m: Message): Set<ChatKind> {
  const k = new Set<ChatKind>();
  const meta = m.meta ?? {};
  if (m.channel === 'draft') k.add('draft');
  if (m.channel.startsWith('dm:') || m.channel.startsWith('garry:')) k.add('private');
  if (m.channel.startsWith('garry:') || m.kind === 'bot') k.add('garry');
  if (m.kind === 'user') { k.add('talk'); return k; }
  if (m.kind === 'system') {
    // the draft room's own lines (each pick, the order, the start and the end) are the draft, not transactions
    if (m.channel === 'draft' || 'pick' in meta || 'order' in meta) { if (m.channel !== 'draft') k.add('news'); }
    else if ('poll' in meta) k.add('talk');
    else if ('bet' in meta || 'book' in meta || BETS.test(m.body) || BETS_TEXT.test(m.body)) k.add('bets');
    else if ('trade_block' in meta || 'trade' in meta || MOVES.test(m.body) || MOVES_TEXT.test(m.body)) k.add('moves');
    else k.add('news');
  }
  return k;
}

// A pool has a host and co-hosts; the line the database writes when one is named says commissioner, the fantasy league's
// word (commish_set_cocommish, migration 109). Read in a pool, old lines and new, it says what the rest of the pool does.
export const poolWords = <T extends Pick<Message, 'kind' | 'body'>>(m: T): T => m.kind !== 'system' || !m.body.startsWith('🛡️') ? m : {
  ...m, body: m.body.replace(/ is now a co-commissioner\.$/u, ' is now a co-host.').replace(/ stepped down as commissioner\.$/u, ' stepped down as co-host.').replace(/ is no longer a commissioner\.$/u, ' is no longer a co-host.'),
};

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// a message is a GM's when they wrote it, it's a private line with them, or the league's line or the voice names
// them (the lines name the team, the voice @s the GM)
export function aboutGm(m: Message, t: Team): boolean {
  if (m.team_id === t.id) return true;
  if (m.channel.startsWith('dm:')) return m.channel.slice(3).split('-').map(Number).includes(t.id);
  if (m.kind === 'user') return false;
  if (m.body.includes(t.name)) return true;
  return new RegExp(`(^|[^\\p{L}])@?${esc(t.gm_name)}(?![\\p{L}])`, 'u').test(m.body);
}

// a GM's own side of the chat (16 October 2026, Patrick: "chat filters for specific GMs is not working"): what they
// wrote, their private lines, and the voice's answers to them. Picking a GM used to bring in every league line and
// every morning column that named them too, so their own posts were lost among the voice's; those come back with
// "and mentions" (aboutGm). parentOf finds the message an answer replies to.
export function byGm(m: Message, t: Team, parentOf?: (id: number) => Message | undefined): boolean {
  if (m.team_id === t.id) return true;
  if (m.channel.startsWith('dm:')) return m.channel.slice(3).split('-').map(Number).includes(t.id);
  if (m.channel === `garry:${t.id}`) return true;
  if (m.kind === 'bot' && m.reply_to != null) return parentOf?.(m.reply_to)?.team_id === t.id;
  return false;
}

// the trade a league line is about (the "agreed" and "TRADE!" lines carry meta.trade); the chat draws it as a card
export function tradeOf(m: Message | null | undefined): number | null {
  const t = m?.kind === 'system' ? m.meta?.trade : null;
  return typeof t === 'number' ? t : null;
}

export function chatMatch(m: Message, what: ChatWhat, gm: Team | null, mentions = true, parentOf?: (id: number) => Message | undefined): boolean {
  // a comment on a trade is talk, and it stays with the trade under Transactions too
  const onTrade = what === 'moves' && m.reply_to != null && tradeOf(parentOf?.(m.reply_to)) != null;
  if (what !== 'all' && !chatKinds(m).has(what) && !onTrade) return false;
  return !gm || (mentions ? aboutGm(m, gm) || byGm(m, gm, parentOf) : byGm(m, gm, parentOf));
}
