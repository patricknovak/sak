// The NFL playoff picture and bracket the marketing site draws at the edge (worker/picture.ts, 15 December 2026).
import assert from 'node:assert/strict';
import { pictureHtml, bracketHtml, seedsOf, esc, sheetField, sheetWords } from '../../worker/picture.ts';

const clubs = [];
for (const conf of ['AFC', 'NFC']) for (let seed = 1; seed <= 16; seed++)
  clubs.push({ name: `${conf} Team ${seed}`, short: `${conf}${seed}`, conf, seed, w: 17 - seed, l: seed - 1, d: 0, logo: 'https://a.espncdn.com/i/teamlogos/nfl/500/mia.png', note: seed === 1 ? 'Clinched <b>' : null });

{ // the picture: seven seeds a conference, the bye, the three wild card games, the hunt
  const h = pictureHtml(clubs, '2026-12-14T15:56:00Z');
  assert.ok(h);
  assert.match(h, /AFC Team 1<\/b> hold the 1 seed and the only bye/);
  for (const [hi, lo] of [[2, 7], [3, 6], [4, 5]]) assert.match(h, new RegExp(`<b>AFC${lo}</b></span><span class="pc-at">at</span><span class="pc-side"><span class="pc-seed">${hi}</span>`), `${lo} at ${hi}`);
  assert.match(h, /In the hunt/);
  assert.match(h, /AFC Team 10/);
  assert.doesNotMatch(h, /AFC Team 11/, 'three teams in the hunt');
  assert.match(h, /Clinched &lt;b&gt;/, 'a note from the feed is escaped');
  // dated by when the standings were read, never by when the page was drawn; with no time on them, no date is made up
  assert.match(h, /The standings as of Monday 14 December 2026, 10:56 am Eastern\./);
  for (const none of [null, undefined, '', 'yesterday']) assert.match(pictureHtml(clubs, none), /The standings as we last read them\./);
}

{ // a field that isn't whole draws nothing (the page's own words stand)
  assert.equal(pictureHtml(clubs.filter((c) => !(c.conf === 'NFC' && c.seed === 4)), 'x'), null);
  assert.equal(pictureHtml([], 'x'), null);
  assert.equal(seedsOf(clubs.map((c) => ({ ...c, seed: null }))), null);
}

{ // no team's logo, and nothing loaded from another company's address: a team is its seed and its name
  const h = pictureHtml(clubs, 'x');
  assert.doesNotMatch(h, /<img|espncdn|https?:/);
}

{ // the bracket, once the field is set: rounds in order, the winner marked, a time in Eastern for a game to come
  const series = [
    { round: 1, label: 'AFC Wild Card', sort: 1, high_club: 1, low_club: 2, winner: 1, state: 'final', starts_at: '2027-01-16T21:30:00Z' },
    { round: 1, label: 'AFC Wild Card', sort: 2, high_club: 3, low_club: 4, winner: null, state: 'scheduled', starts_at: '2027-01-17T18:00:00Z' },
    { round: 2, label: 'AFC Divisional Round', sort: 1, high_club: 5, low_club: null, winner: null, state: 'scheduled', starts_at: null },
  ];
  const named = [{ id: 1, name: 'AFC Team 2', short: 'AFC2' }, { id: 2, name: 'AFC Team 7', short: 'AFC7' }, { id: 3, name: 'AFC Team 3', short: 'AFC3' }, { id: 4, name: 'AFC Team 6', short: '<i>' }, { id: 5, name: 'AFC Team 1', short: 'AFC1' }];
  const h = bracketHtml(series, named, new Map([['AFC Team 2', 2], ['AFC Team 7', 7]]));
  assert.ok(h);
  assert.ok(h.indexOf('Wild Card') < h.indexOf('Divisional Round'), 'rounds in order');
  assert.doesNotMatch(h, /AFC Wild Card/, 'the round is named once, without its conference');
  assert.match(h, /pc-side won"><span class="pc-seed">2<\/span>/);
  assert.match(h, /pc-side lost"><span class="pc-seed">7<\/span>/);
  assert.match(h, /Sun, Jan 17, 1:00 PM ET/);
  assert.match(h, /To be decided/);
  assert.match(h, /&lt;i&gt;/);
  assert.doesNotMatch(bracketHtml(series, named.map((c) => ({ ...c, logo: 'https://a.espncdn.com/i/teamlogos/nfl/500/mia.png' }))), /<img|espncdn/, 'no logos on the bracket either');
  assert.equal(bracketHtml([{ round: 1, high_club: null, low_club: null }], []), null, 'no game with both teams is no bracket');
}

assert.equal(esc(`<a href="x">'&`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;');

{ // the printable sheet (27 December 2026): paper can't be corrected, so teams are on it only when every line is vouched for
  const at = (iso) => Date.parse(iso), LAST = '2027-01-11T06:00:00Z';
  const id = (conf, seed) => (conf === 'AFC' ? 100 : 200) + seed;
  const named = clubs.filter((c) => c.seed <= 7).map((c) => ({ id: id(c.conf, c.seed), name: c.name, short: 'X' }));
  const wild = ['AFC', 'NFC'].flatMap((cf) => [[2, 7], [3, 6], [4, 5]].map(([h, l]) => ({ round: 1, high_club: id(cf, h), low_club: id(cf, l) })));
  // before: the seeds as they stand, dated by when they were read, not by when the page was opened
  const dec = sheetField(clubs, '2026-12-27T15:56:00Z', [], [], at('2026-12-27T18:00:00Z'));
  assert.equal(dec.state, 'projected');
  assert.deepEqual(dec.teams.NFC, [1, 2, 3, 4, 5, 6, 7].map((n) => `NFC${n}`));
  assert.match(sheetWords(dec).note, /If the season ended today\.<\/b> Not the final field\. These are the seeds as of Sunday 27 December 2026, 10:56 am Eastern/);
  // a day in New York, not in Greenwich
  assert.match(sheetWords({ ...dec, at: '2026-12-28T03:30:00Z' }).note, /Sunday 27 December 2026, 10:30 pm/);
  // old standings, no date on them, part of a field, or the same team twice: blank
  assert.equal(sheetField(clubs, '2026-12-27T02:00:00Z', [], [], at('2026-12-27T18:00:00Z')), null);
  for (const bad of [undefined, null, '', 'yesterday']) assert.equal(sheetField(clubs, bad, [], [], at('2026-12-27T18:00:00Z')), null);
  assert.equal(sheetField(clubs.slice(1), '2026-12-27T15:56:00Z', [], [], at('2026-12-27T18:00:00Z')), null);
  assert.equal(sheetField(clubs.map((c) => (c.name === 'NFC Team 3' ? { ...c, name: 'AFC Team 3' } : c)), '2026-12-27T15:56:00Z', [], [], at('2026-12-27T18:00:00Z')), null);
  // the season is over and the games aren't filed yet: not confirmed, so blank
  assert.equal(sheetField(clubs, LAST, [], [], at('2027-01-11T07:00:00Z')), null);
  // the field is set: 11 January, and still right when the playoffs are on
  for (const day of ['2027-01-11T14:00:00Z', '2027-01-18T14:00:00Z', '2027-02-10T14:00:00Z']) {
    const f = sheetField(clubs, LAST, wild, named, at(day));
    assert.equal(f?.state, 'set', day);
    assert.equal(f.teams.AFC[5], 'AFC6');
  }
  assert.match(sheetWords(sheetField(clubs, LAST, wild, named)).note, /The field is set/);
  // seeds read before the last game ended, a game missing, two teams swapped, a team we don't know: blank
  const now = at('2027-01-11T14:00:00Z');
  assert.equal(sheetField(clubs, '2027-01-10T18:00:00Z', wild, named, now), null);
  assert.equal(sheetField(clubs, LAST, wild.slice(1), named, now), null);
  assert.equal(sheetField(clubs, LAST, wild.map((x, i) => (i === 0 ? { ...x, low_club: id('AFC', 6) } : i === 1 ? { ...x, low_club: id('AFC', 7) } : x)), named, now), null);
  assert.equal(sheetField(clubs, LAST, wild.map((x, i) => (i === 0 ? { ...x, low_club: id('NFC', 7) } : x)), named, now), null);
  assert.equal(sheetField(clubs, LAST, [...wild.slice(1), wild[1]], named, now), null);
  assert.equal(sheetField(clubs, LAST, wild, named.filter((c) => c.name !== 'NFC Team 4'), now), null);
}

{ // the host's own sheet in the app (src/lib/bracketSheet.ts): who has one to print, and the pool's teams on it
  const { sheetFor, sheetTeams } = await import('../../src/lib/bracketSheet.ts');
  const g = { id: 41, kind: 'bracket', status: 'open', competition: 'nfl-post-2026', from_round: 1, locked: false, next_lock: '2027-01-16T21:30:00Z' };
  const t = (iso) => Date.parse(iso);
  assert.equal(sheetFor([], 'nfl-post-2026', t('2026-12-29T12:00:00Z')), 'coming');
  assert.equal(sheetFor([], null, t('2026-12-29T12:00:00Z')), null, 'a pool on another sport has none');
  assert.equal(sheetFor([], 'nfl-post-2026', t('2027-01-12T12:00:00Z')), null, 'open and not added: the home asks for that first');
  assert.equal(sheetFor([g], null, t('2027-01-12T12:00:00Z')), g);
  assert.equal(sheetFor([g], null, t('2027-01-16T21:31:00Z')), null, 'nothing to hand out after the lock');
  assert.equal(sheetFor([{ ...g, from_round: 2 }], null, t('2027-01-12T12:00:00Z')), null, 'a bracket from the second round is another shape');
  assert.equal(sheetFor([{ ...g, competition: 'nhl-post-2027' }], null, t('2027-01-12T12:00:00Z')), null);
  const club = (conf, seed) => ({ id: (conf === 'AFC' ? 100 : 200) + seed, name: `${conf} City Team${seed}` });
  const b = { series: ['AFC', 'NFC'].flatMap((conf) => [[2, 7], [3, 6], [4, 5]].map(([h, l]) => ({ round: 1, conf, high: club(conf, h), low: club(conf, l) }))),
    reseed: { seeds: Object.fromEntries(['AFC', 'NFC'].flatMap((c) => [1, 2, 3, 4, 5, 6, 7].map((s) => [String(club(c, s).id), s]))), byes: ['AFC', 'NFC'].map((conf) => ({ conf, club: club(conf, 1) })) } };
  assert.deepEqual(sheetTeams(b).AFC, [1, 2, 3, 4, 5, 6, 7].map((n) => `Team${n}`));
  assert.equal(sheetTeams({ ...b, reseed: null }), null);
  assert.equal(sheetTeams({ ...b, series: b.series.slice(1) }), null, 'a team missing leaves every line to write on');
}

console.log('nfl picture tests passed');
