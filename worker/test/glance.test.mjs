// The widget's own address (worker/glance.ts), run by worker/test/run.sh under wrangler dev against the stand-in
// database: a seat's token gets the few words the phone's widget draws, worded by the app's own rule and kept by
// nothing in between; any other address gets nothing.
const B = 'http://127.0.0.1:8787';
const check = (c, m) => { if (!c) { console.error('FAIL', m); process.exit(1); } console.log('ok  ', m); };

const r = await fetch(`${B}/api/glance/${'fa'.repeat(32)}`);
const f = await r.json();
check(r.status === 200 && (r.headers.get('content-type') ?? '').startsWith('application/json'), 'a fantasy seat\'s address answers');
check(/no-store/.test(r.headers.get('cache-control') ?? '') && r.headers.get('x-robots-tag') === 'noindex', 'kept by nothing in between, listed nowhere');
check(f.league === 'SaK' && f.place === '3rd' && f.of === 'of 8' && f.score === '1,412.5 pts' && f.next === 'Puck drops' && f.nextAt > Date.now() && f.route === '/team', 'the place, the points and the next puck drop, in the app\'s words');
check(f.alert === '2 starters are out tonight' && f.alertRoute === '/team?best=1' && f.alertUntil > f.nextAt, 'and the starters who are out tonight, until the last of their games starts');

const p = await (await fetch(`${B}/api/glance/${'b0'.repeat(32)}`)).json();
check(p.league === 'Pod Squad' && p.place === '2nd' && p.of === 'of 6' && p.score === '41 pts' && p.next === 'Week 16 locks' && p.route === '/picks?g=3', 'a pool seat: its place in the main game and the soonest lock');
check(p.alert === 'Your week 16 picks aren’t in' && p.alertRoute === '/picks?g=3' && p.alertUntil === p.nextAt, 'picks that aren\'t in, until they lock');
check(!JSON.stringify(p).includes('still_to_pick') && !('slug' in p), 'nothing the widget doesn\'t draw');

for (const bad of [`/api/glance/${'cd'.repeat(32)}`, '/api/glance/short', `/api/glance/${'FA'.repeat(32)}`, `/api/glance/${'fa'.repeat(32)}/x`]) {
  const x = await fetch(B + bad);
  check(x.status === 404, `nothing at ${bad.slice(0, 22)}…`);
}
const down = await fetch(`${B}/api/glance/${'dd'.repeat(32)}`);
check(down.status === 503, 'a database out of reach is a try-again, so the phone keeps its address');
const post = await fetch(`${B}/api/glance/${'fa'.repeat(32)}`, { method: 'POST' });
check(post.status === 405, 'and it only reads');
console.log('widget address tests passed');
