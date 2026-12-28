// A past season of the NFL and the NBA as the fan zones' history draws it (supabase/functions/_shared/sportSeasons.ts), on
// four real NFL seasons in the order ESPN's tables gave them: the Chiefs' 14-2 listed last in its division, a 9-7 club
// that missed the playoffs carrying a 7-5 postseason, seeds before 2014 that aren't seeds.
import assert from 'node:assert/strict';
import { rightSeason } from '../functions/_shared/sportSeasons.ts';

// "KC 14-2 s1 p2-1": the club, its record, the seed ESPN gave, its postseason
const read = (text) => text.trim().split('\n').flatMap((line) => {
  const [head, clubs] = line.trim().split(': '), conf = head.split(' ')[0];
  return clubs.split(', ').map((c, i) => {
    const [team, rec, ...rest] = c.split(' '), [w, l, d = 0] = rec.split('-').map(Number);
    const seed = rest.find((x) => x[0] === 's'), po = rest.find((x) => x[0] === 'p')?.slice(1).split('-').map(Number);
    return { year: 0, team, w, l, d, pf: 0, pa: 0, seed: seed ? Number(seed.slice(1)) : null, div: head, divRank: i + 1, conf, po: po ? { w: po[0], l: po[1], round: 0, won: false } : null };
  });
});
const nfl = (year, text, champ, runner) => new Map(rightSeason('football', year, read(text), champ, runner, (t) => t).map((r) => [r.team, r]));
const springs = (m, conf) => Object.fromEntries([1, 2, 3, 4, 5].map((k) => [k, [...m.values()].filter((r) => r.conf === conf && r.po?.round === k).map((r) => r.team).sort().join(' ')]));

const y2020 = nfl(2020, `
AFC East: BUF 13-3 s2 p2-1, MIA 10-6 s8, NE 7-9 s10, NYJ 2-14 s15
AFC North: PIT 12-4 s3 p0-1, BAL 11-5 s5 p1-1, CLE 11-5 s6 p1-1, CIN 4-11-1 s13
AFC South: TEN 11-5 s4 p0-1, IND 11-5 s7 p0-1, HOU 4-12 s14, JAX 1-15 s16
AFC West: LV 8-8 s9, LAC 7-9 s11, DEN 5-11 s12, KC 14-2 s1 p2-1
NFC East: WSH 7-9 s4 p0-1, NYG 6-10 s11, DAL 6-10 s12, PHI 4-11-1 s15
NFC North: CHI 8-8 s7 p0-1, MIN 7-9 s9, DET 5-11 s14, GB 13-3 s1 p1-1
NFC South: NO 12-4 s2 p1-1, TB 11-5 s5 p4-0, CAR 5-11 s13, ATL 4-12 s16
NFC West: SEA 12-4 s3 p0-1, LAR 10-6 s6 p1-1, ARI 8-8 s8, SF 6-10 s10`, 'TB', 'KC');
assert.equal(y2020.get('KC').divRank, 1, 'the best record in the division is first in it, wherever it was listed');
assert.equal(y2020.get('LV').divRank, 2);
assert.equal(y2020.get('GB').divRank, 1);
assert.deepEqual([y2020.get('BAL').divRank, y2020.get('CLE').divRank], [2, 3], 'level on record: the better seed is ahead');
assert.deepEqual(springs(y2020, 'AFC'), { 1: 'IND PIT TEN', 2: 'BAL CLE', 3: 'BUF', 4: 'KC', 5: '' });
assert.deepEqual(springs(y2020, 'NFC'), { 1: 'CHI SEA WSH', 2: 'LAR NO', 3: 'GB', 4: '', 5: 'TB' }, 'one bye a conference, to the first seed');
assert.ok(y2020.get('TB').po.won && !y2020.get('KC').po.won);

// two clubs at 12-5: the bye was Tennessee's, so the Chiefs went out a round earlier than their two wins said
const y2021 = nfl(2021, `
AFC East: BUF 11-6 s3 p1-1, NE 10-7 s6 p0-1, MIA 9-8 s9, NYJ 4-13 s14
AFC North: CIN 10-7 s4 p3-1, PIT 9-7-1 s7 p0-1, CLE 8-9 s11, BAL 8-9 s12
AFC South: IND 9-8 s8, HOU 4-13 s15, JAX 3-14 s16, TEN 12-5 s1 p0-1
AFC West: KC 12-5 s2 p2-1, LV 10-7 s5 p0-1, LAC 9-8 s10, DEN 7-10 s13
NFC East: DAL 12-5 s3 p0-1, PHI 9-8 s7 p0-1, WSH 7-10 s10, NYG 4-13 s15
NFC North: MIN 8-9 s9, CHI 6-11 s13, DET 3-13-1 s16, GB 13-4 s1 p0-1
NFC South: TB 13-4 s2 p1-1, NO 9-8 s8, ATL 7-10 s12, CAR 5-12 s14
NFC West: LAR 12-5 s4 p4-0, ARI 11-6 s5 p0-1, SF 10-7 s6 p2-1, SEA 7-10 s11`, 'LAR', 'CIN');
assert.deepEqual(springs(y2021, 'AFC'), { 1: 'LV NE PIT', 2: 'BUF TEN', 3: 'KC', 4: 'CIN', 5: '' });
assert.deepEqual(springs(y2021, 'NFC'), { 1: 'ARI DAL PHI', 2: 'GB TB', 3: 'SF', 4: '', 5: 'LAR' });

// a 9-7 club that wasn't in it: seven wins and five losses is no postseason
const y2014 = nfl(2014, `
AFC East: NE 12-4 s1 p3-0, BUF 9-7 s10, MIA 8-8 s11, NYJ 4-12 s13
AFC North: PIT 11-5 s3 p0-1, CIN 10-5-1 s5 p0-1, BAL 10-6 s6 p1-1, CLE 7-9 s12
AFC South: IND 11-5 s4 p2-1, HOU 9-7 s8, JAX 3-13 s14, TEN 2-14 s16
AFC West: DEN 12-4 s2 p0-1, KC 9-7 s7 p7-5, LAC 9-7 s9, LV 3-13 s15
NFC East: DAL 12-4 s3 p1-1, PHI 10-6 s7, NYG 6-10 s11, WSH 4-12 s15
NFC North: DET 11-5 s6 p0-1, GB 12-4 s2 p1-1, MIN 7-9 s10, CHI 5-11 s14
NFC South: CAR 7-8-1 s4 p1-1, NO 7-9 s9, ATL 6-10 s12, TB 2-14 s16
NFC West: ARI 11-5 s5 p0-1, SEA 12-4 s1 p2-1, SF 8-8 s8, LAR 6-10 s13`, 'NE', 'SEA');
assert.equal(y2014.get('KC').po, null);
assert.deepEqual(springs(y2014, 'AFC'), { 1: 'CIN PIT', 2: 'BAL DEN', 3: 'IND', 4: '', 5: 'NE' });
assert.deepEqual(springs(y2014, 'NFC'), { 1: 'ARI DET', 2: 'CAR DAL', 3: 'GB', 4: 'SEA', 5: '' });

// before the seeds are true: none is shown, a tie keeps the order it came in, and the byes are the settled ones (Chicago's,
// level with the Giants and Tampa Bay at 11-5)
const y2005 = nfl(2005, `
AFC East: NE 10-6 s6 p1-1, MIA 9-7 s15, BUF 5-11 s23, NYJ 4-12 s28
AFC North: CIN 11-5 s5 p0-1, PIT 11-5 s9 p4-0, BAL 6-10 s19, CLE 6-10 s20
AFC South: JAX 12-4 s7 p0-1, IND 14-2 s11 p0-1, TEN 4-12 s27, HOU 2-14 s32
AFC West: DEN 13-3 s1 p1-1, KC 10-6 s13, LAC 9-7 s17, LV 4-12 s30
NFC East: NYG 11-5 s4 p0-1, WSH 10-6 s10 p1-1, DAL 9-7 s16, PHI 6-10 s22
NFC North: CHI 11-5 s2 p0-1, MIN 9-7 s14, DET 5-11 s25, GB 4-12 s26
NFC South: TB 11-5 s3 p0-1, CAR 11-5 s8 p2-1, ATL 8-8 s18, NO 3-13 s31
NFC West: SEA 13-3 s12 p2-1, LAR 6-10 s21, ARI 5-11 s24, SF 4-12 s29`, 'PIT', 'SEA');
assert.ok([...y2005.values()].every((r) => r.seed === null));
assert.deepEqual([y2005.get('IND').divRank, y2005.get('JAX').divRank, y2005.get('CIN').divRank, y2005.get('PIT').divRank], [1, 2, 1, 2]);
assert.deepEqual(springs(y2005, 'AFC'), { 1: 'CIN JAX', 2: 'IND NE', 3: 'DEN', 4: '', 5: 'PIT' });
assert.deepEqual(springs(y2005, 'NFC'), { 1: 'NYG TB', 2: 'CHI WSH', 3: 'CAR', 4: 'SEA', 5: '' });

// the NBA's divisions come in no order at all; its seeds are true, and its rounds are read from the wins as before
const nba = new Map(rightSeason('basketball', 2024, [
  ['MIN', 56, 26, 3, 9, 7, 3], ['POR', 21, 61, 15], ['DEN', 57, 25, 2, 7, 5, 2], ['UTAH', 31, 51, 12], ['OKC', 57, 25, 1, 6, 4, 2],
  ['LAL', 47, 35, 7, 1, 4, 1], ['PHX', 49, 33, 6, 0, 4, 1], ['LAC', 51, 31, 4, 2, 4, 1], ['NO', 49, 33, 8, 0, 4, 1], ['DAL', 50, 32, 5, 13, 9, 4], ['SAC', 46, 36, 9], ['GS', 46, 36, 10], ['HOU', 41, 41, 11], ['MEM', 27, 55, 13], ['SA', 22, 60, 14],
].map(([team, w, l, seed, pw, pl, round], i) => ({ team, w, l, d: 0, pf: 0, pa: 0, seed, div: i < 5 ? 'Northwest' : i < 8 || ['SAC', 'GS'].includes(team) ? 'Pacific' : 'Southwest', divRank: i + 1, conf: 'West', po: pw == null ? null : { w: pw, l: pl, round, won: false } })), 'BOS', 'DAL', (t) => t).map((r) => [r.team, r]));
assert.deepEqual(['OKC', 'DEN', 'MIN', 'UTAH', 'POR'].map((t) => nba.get(t).divRank), [1, 2, 3, 4, 5]);
assert.deepEqual(['LAC', 'PHX', 'LAL', 'SAC', 'GS'].map((t) => nba.get(t).divRank), [1, 2, 3, 4, 5]);
assert.equal(nba.get('DAL').po.round, 4);
assert.equal(nba.get('OKC').seed, 1);

// soccer's table is left as it is
const table = [{ team: '1', w: 3, l: 0, d: 0, pf: 9, pa: 1, seed: null, div: null, divRank: null, conf: null, po: null }];
assert.equal(rightSeason('soccer', 2024, table, '1', null, (t) => t), table);

console.log('sport seasons: division places, seeds and springs put right on four real seasons: passed');
