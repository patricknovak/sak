// "While you were away" (docs/DEVELOPMENT.md §9.103): what a GM back after a couple of days most wants to know, worked
// out from what the league already keeps, with no model and no cost. The nights they missed and how those nights
// ranked, whether their place moved, a player of theirs who went on the injury report, the trades and moves around
// the league, and how much chat is waiting. Pure working-out, so the node tests can load it; the reading is in
// away.ts.

export interface AwayIn {
  since: string;       // when the member was last here on this device (ISO)
  now: number;
  me: number;
  // every team's nights from the day the member left to last night (performance_days, regular season)
  days: { team_id: number; date: string; points: number }[];
  // the table today as the league counts it; empty when the league has no one table (head to head, categories)
  standings: { team_id: number; points: number; rank: number }[];
  teamName: (id: number) => string;
  // the league's transactions since
  moves: { type: string; team_id: number | null; note: string | null }[];
  // the member's own players whose injury is dated since they left
  hurt: { name: string; part?: string | null }[];
  unread: number;      // messages in the main room since they last read it
}
export interface AwayLine { key: 'nights' | 'place' | 'hurt' | 'moves' | 'chat' | 'settled' | 'asked' | 'joined'; icon: string; text: string; link?: string }

export const AWAY_HOURS = 36;
const pts = (x: number) => `${x.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} pts`;
const nth = (n: number) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`; };
const weekday = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });

// "3 days", "2 weeks", "over a month"
export function awaySpan(hours: number) {
  const days = Math.max(2, Math.round(hours / 24));
  return days >= 45 ? 'over a month' : days >= 14 ? `${Math.floor(days / 7)} weeks` : `${days} days`;
}

// Null when the member wasn't away long enough or there is too little to tell (one line is not a card).
export function awayStory(a: AwayIn): { span: string; lines: AwayLine[] } | null {
  const hours = (a.now - new Date(a.since).getTime()) / 3.6e6;
  if (!Number.isFinite(hours) || hours < AWAY_HOURS) return null;
  const lines: AwayLine[] = [];
  const total = new Map<number, number>();
  for (const d of a.days) total.set(d.team_id, (total.get(d.team_id) ?? 0) + d.points);
  const mine = a.days.filter((d) => d.team_id === a.me);
  if (mine.length) {
    const sum = total.get(a.me) ?? 0;
    const place = 1 + [...total.values()].filter((v) => v > sum).length;
    const best = [...mine].sort((x, y) => y.points - x.points)[0];
    lines.push({ key: 'nights', icon: '🌙', link: '/performance',
      text: `${mine.length === 1 ? 'One night' : `${mine.length} nights`} went by: ${pts(sum)}${total.size > 1 ? `, ${place === 1 ? 'the most' : `the ${nth(place)} most`} in the league` : ''}.${mine.length > 1 && best.points > 0 ? ` Your best was ${pts(best.points)} on ${weekday(best.date)}.` : ''}` });
  }
  const row = a.standings.find((s) => s.team_id === a.me);
  if (row && a.standings.length > 1) {
    // where everyone stood when the member left: today's total less the nights since
    const then = a.standings.map((s) => ({ id: s.team_id, was: Number(s.points) - (total.get(s.team_id) ?? 0) }));
    const was = 1 + then.filter((t) => t.was > (then.find((x) => x.id === a.me)?.was ?? 0)).length;
    const top = [...a.standings].sort((x, y) => x.rank - y.rank);
    const moved = was - row.rank;
    const gap = row.rank === 1 ? (top[1] ? `, ${pts(Number(row.points) - Number(top[1].points))} clear of ${a.teamName(top[1].team_id)}` : '')
      : `, ${pts(Number(top[0].points) - Number(row.points))} back of ${a.teamName(top[0].team_id)}`;
    lines.push({ key: 'place', icon: moved > 0 ? '📈' : moved < 0 ? '📉' : '📍', link: '/standings',
      text: moved > 0 ? `You climbed ${moved === 1 ? 'a place' : `${moved} places`} to ${nth(row.rank)}${gap}.`
        : moved < 0 ? `You slipped ${moved === -1 ? 'a place' : `${-moved} places`} to ${nth(row.rank)}${gap}.` : `You’re still ${nth(row.rank)}${gap}.` });
  }
  if (a.hurt.length) {
    const [h, ...more] = a.hurt;
    lines.push({ key: 'hurt', icon: '🩹', link: '/team',
      text: more.length ? `${a.hurt.length} of your players went on the injury report: ${a.hurt.slice(0, 3).map((x) => x.name).join(', ')}${a.hurt.length > 3 ? ' and more' : ''}.`
        : `${h.name} went on the injury report${h.part ? ` (${h.part.toLowerCase()})` : ''}.` });
  }
  // a trade is one line per player with the trade's note on each; a move is an add, a drop or the commissioner's
  const trades = new Set(a.moves.filter((m) => m.type === 'trade').map((m, i) => m.note ?? `#${i}`)).size;
  const moves = a.moves.filter((m) => (m.type === 'add' || m.type === 'drop' || m.type === 'commish') && m.team_id !== a.me).length;
  if (trades + moves > 0) {
    const t = trades ? `${trades === 1 ? 'A trade' : `${trades} trades`}` : '';
    const m = moves ? `${moves === 1 ? (t ? 'a roster move' : 'A roster move') : `${moves} roster moves`}` : '';
    lines.push({ key: 'moves', icon: '🔁', ...(trades ? { link: '/trades' } : {}), text: `${[t, m].filter(Boolean).join(' and ')} around the league.` });
  }
  if (a.unread > 0) lines.push({ key: 'chat', icon: '💬', link: '/chat', text: `${a.unread >= 150 ? '150 or more' : a.unread} new message${a.unread === 1 ? '' : 's'} in the chat.` });
  return lines.length >= 2 ? { span: awaySpan(hours), lines } : null;
}

// A prediction pool's member back after a couple of days: the questions settled and how theirs went, where they stand
// against where this device last saw them stand, what has been asked since, who has joined and the chat waiting.
export interface PoolAwayIn {
  since: string; now: number;
  // where the member stood in the pool's main game when this device last had the pool open, and where they stand now;
  // `level` while nobody is ahead of anybody, when there is no place to have climbed from or to
  then: { game: string; rank: number; members: number; level?: boolean } | null;
  place: { game: string; rank: number; members: number; level?: boolean } | null;
  // questions settled since (`called`: the member held an answer; `right`: it was the winning one), void ones left out
  settled: { called: boolean; right: boolean }[];
  // questions asked since that are still open, and whether the member has called each
  asked: { called: boolean }[];
  unread: number;
}
export function poolAwayStory(a: PoolAwayIn): { span: string; lines: AwayLine[] } | null {
  const hours = (a.now - new Date(a.since).getTime()) / 3.6e6;
  if (!Number.isFinite(hours) || hours < AWAY_HOURS) return null;
  const lines: AwayLine[] = [];
  if (a.settled.length) {
    const n = a.settled.length, called = a.settled.filter((x) => x.called).length, right = a.settled.filter((x) => x.called && x.right).length;
    const were = n === 1 ? 'One question was settled' : `${n} questions were settled`;
    lines.push({ key: 'settled', icon: right > 0 ? '🎯' : '🔮', link: '/questions?tab=settled',
      text: called === 0 ? `${were}. You hadn’t called ${n === 1 ? 'it' : 'any of them'}.`
        : n === 1 ? `${were}, and you called it ${right ? 'right' : 'wrong'}.`
        : `${were}: you called ${called === n ? '' : `${called} of them and got `}${right === called ? (called === 1 ? 'it right' : called === n ? 'every one right' : `${called === 2 ? 'both' : 'all'} right`) : right === 0 ? (called === n ? 'none of them right' : 'none right') : `${right} ${called === n ? `of ${n} ` : ''}right`}.` });
  }
  const p = a.place, t = a.then && p && a.then.game === p.game ? a.then : null;
  if (p && p.members > 1) {
    const of = `${nth(p.rank)} of ${p.members}`;
    const moved = t && !t.level ? t.rank - p.rank : 0;
    // with nothing to compare against (a first visit on this phone) the place alone isn't news; the first one there is, is
    if (t && !p.level) lines.push({ key: 'place', icon: moved > 0 ? '📈' : moved < 0 ? '📉' : '📍', link: '/leaders',
      text: moved > 0 ? `You climbed ${moved === 1 ? 'a place' : `${moved} places`} to ${of}.` : moved < 0 ? `You slipped ${moved === -1 ? 'a place' : `${-moved} places`} to ${of}.` : t.level ? `You’re ${of}.` : `You’re still ${of}.` });
    const more = t ? p.members - t.members : 0;
    if (more > 0) lines.push({ key: 'joined', icon: '👋', link: '/leaders', text: `${more === 1 ? 'One more person' : `${more} more people`} joined: ${p.members} in the pool now.` });
  }
  if (a.asked.length) {
    const n = a.asked.length, wait = a.asked.filter((x) => !x.called).length;
    lines.push({ key: 'asked', icon: '🆕', link: '/questions',
      text: `${n === 1 ? 'One new question was asked' : `${n} new questions were asked`}${wait === 0 ? (n === 1 ? ', and you have called it' : ', and you have called them all') : wait === n ? (n === 1 ? ', and it’s waiting for your call' : ', and they’re all waiting for your call') : `; ${wait} still ${wait === 1 ? 'waits' : 'wait'} for your call`}.` });
  }
  if (a.unread > 0) lines.push({ key: 'chat', icon: '💬', link: '/chat', text: `${a.unread >= 150 ? '150 or more' : a.unread} new message${a.unread === 1 ? '' : 's'} in the chat.` });
  return lines.length >= 2 ? { span: awaySpan(hours), lines } : null;
}

