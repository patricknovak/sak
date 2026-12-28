// The letters on a league's round badge: its short name when that fits the ring (SaK, PLC), otherwise the first letter of each
// word of its name, which is what the database makes a new league's short name from. A host may write theirs out in full, up to
// twelve letters, and the first four of them are nobody's initials: Sunday Crew's badge read SUND.
const wordsOf = (s: string) => s.toUpperCase().replace(/[^\p{L}\p{N}\s]/gu, '').split(/\s+/).filter(Boolean).map((w) => [...w]);

export function badgeLetters(short?: string | null, name?: string | null): string {
  const s = (short ?? '').trim();
  if (s && s.length <= 4) return s.toUpperCase();
  const from = [name ?? '', s].map(wordsOf), many = from.find((words) => words.length > 1);
  return (many ? many.map((w) => w[0]).slice(0, 4) : (from[1][0] ?? from[0][0] ?? []).slice(0, 3)).join('');
}
