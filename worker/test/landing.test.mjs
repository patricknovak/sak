// The marketing site's Worker (worker/landing.ts) under wrangler dev: the film comes back in byte ranges, and every
// other path is the files as before. Run by worker/test/run.sh with the address as its argument.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const base = process.argv[2] || 'http://127.0.0.1:8788';
const film = readFileSync(new URL('../../landing/media/vhl-film.mp4', import.meta.url));
const get = (path, headers = {}, method = 'GET') => fetch(base + path, { method, headers, redirect: 'manual' });

{ // the pages, a redirect and the 404 never change
  const page = await get('/vhl');
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type') || '', /text\/html/);
  assert.match(await page.text(), /V Hockey League/);
  const old = await get('/shl');   // the page's first address (the Super Hockey League) forwards to it
  assert.equal(old.status, 302);
  assert.match(old.headers.get('location') || '', /\/vhl$/);
  assert.equal((await get('/')).status, 200);
  assert.equal((await get('/privacy')).status, 302);
  assert.equal((await get('/no-such-page')).status, 404);
}

{ // the whole film, marked as rangeable
  const res = await get('/media/vhl-film.mp4');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('accept-ranges'), 'bytes');
  assert.equal(res.headers.get('content-type'), 'video/mp4');
  assert.ok(Buffer.from(await res.arrayBuffer()).equals(film), 'every byte of the film');
}

{ // what a phone's player asks first
  const res = await get('/media/vhl-film.mp4', { Range: 'bytes=0-1' });
  assert.equal(res.status, 206);
  assert.equal(res.headers.get('content-range'), `bytes 0-1/${film.length}`);
  assert.equal(res.headers.get('content-length'), '2');
  assert.ok(Buffer.from(await res.arrayBuffer()).equals(film.subarray(0, 2)));
}

{ // a seek into the middle, the tail, and an open end
  const mid = await get('/media/vhl-film.mp4', { Range: 'bytes=4096-8191' });
  assert.equal(mid.status, 206);
  assert.ok(Buffer.from(await mid.arrayBuffer()).equals(film.subarray(4096, 8192)));
  const tail = await get('/media/vhl-film.mp4', { Range: 'bytes=-512' });
  assert.equal(tail.headers.get('content-range'), `bytes ${film.length - 512}-${film.length - 1}/${film.length}`);
  assert.ok(Buffer.from(await tail.arrayBuffer()).equals(film.subarray(film.length - 512)));
  const open = await get('/media/vhl-film.mp4', { Range: `bytes=${film.length - 100}-` });
  assert.equal(open.status, 206);
  assert.equal((await open.arrayBuffer()).byteLength, 100);
}

{ // past the end is refused; a HEAD carries the same answer with no body; a film that is not there is a 404
  const past = await get('/media/vhl-film.mp4', { Range: `bytes=${film.length}-` });
  assert.equal(past.status, 416);
  assert.equal(past.headers.get('content-range'), `bytes */${film.length}`);
  const head = await get('/media/vhl-film.mp4', { Range: 'bytes=0-1' }, 'HEAD');
  assert.equal(head.status, 206);
  assert.equal(head.headers.get('content-range'), `bytes 0-1/${film.length}`);
  assert.equal((await get('/media/no-such-film.mp4', { Range: 'bytes=0-1' })).status, 404);
}

console.log('landing worker tests passed');

{ // the NFL playoff picture, drawn into the page at the edge (worker/picture.ts) from the stand-in's standings
  const res = await get('/nfl-playoff-bracket');
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /id="nfl-picture" aria-live="off" data-live="1"/);
  assert.match(html, /AFC Team 1<\/b> hold the 1 seed and the only bye/);
  assert.match(html, /NFC Team 7/);
  assert.doesNotMatch(html, /Evil <script>/);
  assert.doesNotMatch(html, /espncdn/, 'no logo from another company\'s picture host');
  assert.match(html, /<title>NFL Playoff Picture/);
  const old = await get('/nfl-playoff-bracket.html');   // the file's own name still forwards to the page
  assert.ok([301, 307, 308].includes(old.status), `page.html forwards (${old.status})`);
}
console.log('nfl playoff picture drawn at the edge');

{ // the printable bracket: the same seeds in the sheet's own lines, offered beside the blank one and dated
  const res = await get('/printable-nfl-playoff-bracket', { 'If-None-Match': '"anything"' });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('etag'), null, 'nothing to be told "not modified" about');
  const html = await res.text();
  // the season's last Sunday has passed: with no games filed the teams aren't confirmed, and the sheet is the blank one
  if (Date.now() < Date.parse('2027-01-11T05:00:00Z')) {
    assert.match(html, /id="bracket-pick">/);
    assert.match(html, /class="pb printable" id="bracket-sheet"/, 'it opens blank until the field is set');
    assert.match(html, /<b>If the season ended today\.<\/b> Not the final field/);
    assert.equal((html.match(/data-seed="AFC-1">AFC1</g) || []).length, 2, 'the 1 seed on its bye and in the divisional round');
    assert.match(html, /data-seed="NFC-7">NFC7</);
  } else assert.match(html, /id="bracket-pick" hidden>/);
}
console.log('printable bracket: the teams at the edge');
