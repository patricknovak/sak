// A pool's calendar address (worker/calendar.ts), run by worker/test/run.sh under wrangler dev against the stand-in
// database: a seat's token gets a calendar a phone can subscribe to, with the pool's deadlines and nothing kept by
// anything in between; any other address gets nothing.
const B = 'http://127.0.0.1:8787';
const check = (c, m) => { if (!c) { console.error('FAIL', m); process.exit(1); } console.log('ok  ', m); };

const r = await fetch(`${B}/cal/${'ab'.repeat(32)}.ics`);
const text = await r.text();
check(r.status === 200 && (r.headers.get('content-type') ?? '').startsWith('text/calendar'), 'a seat\'s address answers a calendar');
check(/no-store/.test(r.headers.get('cache-control') ?? '') && r.headers.get('x-robots-tag') === 'noindex', 'kept by nothing in between, listed nowhere');
check(text.startsWith('BEGIN:VCALENDAR\r\n') && text.includes('X-WR-CALNAME:Pod Squad on Super Pools') && text.includes('REFRESH-INTERVAL;VALUE=DURATION:PT4H'), 'named for the pool, read again every four hours');
check((text.match(/BEGIN:VEVENT/g) ?? []).length === 3 && text.includes('BEGIN:VALARM'), 'two locks and a closing question, each with a reminder');
const flat = text.replace(/\r\n /g, '');
check(flat.includes('URL:https://app.superpoolsai.com/#/p/pod-squad/picks?g=3') && flat.includes('URL:https://app.superpoolsai.com/#/p/pod-squad/survivor'), 'each lock opens where its picks are made, in that pool');
check(flat.includes('Who wins\\, Chiefs\\; or Bills?'), 'a question keeps its punctuation');

const head = await fetch(`${B}/cal/${'ab'.repeat(32)}.ics`, { method: 'HEAD' });
check(head.status === 200 && (await head.text()) === '', 'a calendar app may ask for the headers alone');
for (const bad of [`/cal/${'cd'.repeat(32)}.ics`, '/cal/short.ics', `/cal/${'ab'.repeat(32)}`, `/cal/${'AB'.repeat(32)}.ics`]) {
  const x = await fetch(B + bad);
  check(x.status === 404 && !(x.headers.get('content-type') ?? '').includes('calendar'), `nothing at ${bad.slice(0, 16)}…`);
}
const post = await fetch(`${B}/cal/${'ab'.repeat(32)}.ics`, { method: 'POST' });
check(post.status === 405, 'and it only reads');
console.log('calendar address tests passed');
