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

// the reminder a pool waiting for its playoffs offers, at an address an iPhone's Chrome and an app's own browser can open
// (docs/DEVELOPMENT.md §9.142). It is over with the event: from the first game there is nothing to remind anyone of.
if (Date.now() < Date.parse('2027-01-11T14:00:00Z')) {
  const c = await fetch(`${B}/cal/coming/nfl-post-2026/redzone1.ics`), words = (await c.text()).replace(/\r\n /g, '');
  check(c.status === 200 && (c.headers.get('content-type') ?? '').startsWith('text/calendar') && /no-store/.test(c.headers.get('cache-control') ?? '') && c.headers.get('x-robots-tag') === 'noindex', 'a friend\'s reminder is a calendar file, kept by nothing and listed nowhere');
  check(words.includes('SUMMARY:Fill in your bracket: Third Floor\\; Pool') && words.includes('UID:opens-77-nfl-post-2026@') && (words.match(/BEGIN:VEVENT/g) ?? []).length === 2, 'the pool\'s name and both dates');
  check(words.includes('Dana has to add it first.') && words.split('URL:https://app.superpoolsai.com/j/redzone1?src=calendar\r').length === 3, 'who adds it, and the way back');
  const h = await fetch(`${B}/cal/coming/nfl-post-2026/redzone1.ics`, { method: 'HEAD' });
  check(h.status === 200 && (h.headers.get('content-type') ?? '').startsWith('text/calendar') && (await h.text()) === '', 'the page asks for the headers before it sends anyone there');
  check((await fetch(`${B}/cal/coming/nfl-post-2026/oldlink1.ics`)).status === 200, 'a member keeps the way back after the link is cancelled');
  const own = (await (await fetch(`${B}/cal/coming/nfl-post-2026.ics`)).text()).replace(/\r\n /g, '');
  check(own.includes('SUMMARY:Add the bracket to your pool') && !own.includes('Third Floor'), 'a host\'s names no pool');
  for (const bad of ['nfl-post-2026/nosuch12', 'nfl-post-2026/fantasy1', 'made-up', 'constructor/redzone1', 'nfl-post-2026/no']) {
    const x = await fetch(`${B}/cal/coming/${bad}.ics`);
    check(x.status === 404 && !(x.headers.get('content-type') ?? '').includes('calendar'), `no reminder at ${bad}`);
  }
}
console.log('calendar address tests passed');
