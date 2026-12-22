// The name-only seat's cookie (worker/seat.ts, docs/DEVELOPMENT.md §9.131): kept by the server, handed back to this
// address's own pages and to nobody else, forgotten when asked.
import assert from 'node:assert/strict';
import { seat } from '../../worker/seat.ts';

const URL_ = 'https://app.superpoolsai.com/api/seat';
const own = { origin: 'https://app.superpoolsai.com', 'content-type': 'application/json' };
const call = (method, headers = own, body) => seat(new Request(URL_, { method, headers, body: body ? JSON.stringify(body) : undefined }));

const put = await call('PUT', own, { t: 'v1.abc-DEF_123456' });
assert.equal(put.status, 200);
const c = put.headers.get('set-cookie');
assert.match(c, /^__Host-sp_seat=v1\.abc-DEF_123456; /);
for (const x of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/']) assert.ok(c.includes(x), x);
// far longer than the seven days Safari gives a script's own storage
assert.ok(Number(/Max-Age=(\d+)/.exec(c)[1]) >= 180 * 86400);
assert.match(put.headers.get('cache-control'), /no-store/);

const back = await call('POST', { ...own, cookie: 'other=1; __Host-sp_seat=v1.abc-DEF_123456; more=2' });
assert.deepEqual(await back.json(), { t: 'v1.abc-DEF_123456' });
assert.match(back.headers.get('cache-control'), /no-store/);
assert.deepEqual(await (await call('POST')).json(), { t: null });

// another site's page gets nothing and changes nothing, and neither does a request with no page behind it
for (const headers of [{ ...own, origin: 'https://evil.example' }, { ...own, origin: 'https://superpoolsai.com' }, { ...own, origin: 'null' }, { 'content-type': 'application/json' }]) {
  for (const m of ['POST', 'PUT', 'DELETE']) {
    const r = await call(m, { ...headers, cookie: '__Host-sp_seat=v1.abc-DEF_123456' }, m === 'PUT' ? { t: 'attacker-token' } : undefined);
    assert.equal(r.status, 403);
    assert.equal(r.headers.get('set-cookie'), null);
    assert.ok(!(await r.text()).includes('abc-DEF'));
  }
}
// nothing that could write a second cookie attribute goes in
for (const t of ['a; Domain=x.com', 'line\nbreak-token', '', 'short', 42, null]) assert.equal((await call('PUT', own, { t })).status, 400);
assert.equal((await call('GET', { cookie: '__Host-sp_seat=v1.abc-DEF_123456' })).status, 405);
assert.match((await call('DELETE')).headers.get('set-cookie'), /^__Host-sp_seat=; .*Max-Age=0/);
console.log('seat cookie tests passed');
