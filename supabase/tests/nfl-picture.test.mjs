// The NFL playoff picture and bracket the marketing site draws at the edge (worker/picture.ts, 15 December 2026).
import assert from 'node:assert/strict';
import { pictureHtml, bracketHtml, seedsOf, esc } from '../../worker/picture.ts';

const clubs = [];
for (const conf of ['AFC', 'NFC']) for (let seed = 1; seed <= 16; seed++)
  clubs.push({ name: `${conf} Team ${seed}`, short: `${conf}${seed}`, conf, seed, w: 17 - seed, l: seed - 1, d: 0, logo: 'https://a.espncdn.com/i/teamlogos/nfl/500/mia.png', note: seed === 1 ? 'Clinched <b>' : null });

{ // the picture: seven seeds a conference, the bye, the three wild card games, the hunt
  const h = pictureHtml(clubs, 'Monday, December 14');
  assert.ok(h);
  assert.match(h, /AFC Team 1<\/b> hold the 1 seed and the only bye/);
  for (const [hi, lo] of [[2, 7], [3, 6], [4, 5]]) assert.match(h, new RegExp(`<b>AFC${lo}</b></span><span class="pc-at">at</span><span class="pc-side"><span class="pc-seed">${hi}</span>`), `${lo} at ${hi}`);
  assert.match(h, /In the hunt/);
  assert.match(h, /AFC Team 10/);
  assert.doesNotMatch(h, /AFC Team 11/, 'three teams in the hunt');
  assert.match(h, /Clinched &lt;b&gt;/, 'a note from the feed is escaped');
  assert.match(h, /as of Monday, December 14/);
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
console.log('nfl picture tests passed');
