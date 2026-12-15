// The words of the lifecycle emails (supabase/functions/_shared/lifecycleCopy.ts): every step renders, carries one
// tagged link, the unsubscribe link, the postal address and the reason it was sent, fits a phone's subject line, and
// never uses a wagering word (the public line is free to play, Supercoins, never money).
import assert from 'node:assert/strict';
import { render, STEPS, lockTime, poolLink, unsubscribeLink } from '../functions/_shared/lifecycleCopy.ts';

const ADDRESS = '123 Example Street, Vancouver, BC V0V 0V0';
const base = { id: 7, status: 'queued', email: 'dana@example.com', unsub: 'a'.repeat(32), league: 12, pool: 'Friday Night Pool',
  slug: 'friday-night-pool', name: 'Dana Smith', members: 2, invite: 'abc123def456', game: 'Weekly pick\'em', round: 'Week 16',
  locks_at: '2026-12-20T18:00:00Z' };
const seq = { picks_lock: 'picks_lock', invite_reminder: 'host_activation', invite_last_call: 'host_activation', first_call: 'first_call' };
const BANNED = /\b(odds|bet|bets|betting|wager|wagers|gamble|gambling|cash out|pay out|payout|winnings|jackpot)\b/i;

for (const step of STEPS) {
  for (const row of [{ ...base, step, sequence: seq[step] },
    { ...base, step, sequence: seq[step], members: 1, invite: null, name: null, round: null, pool: 'The Extremely Long Named Office Playoff Prediction Pool of 2027' }]) {
    const m = render(row, ADDRESS);
    assert.ok(m, `${step} renders`);
    assert.ok(m.subject.length <= 60, `${step} subject fits a phone: ${m.subject.length} "${m.subject}"`);
    assert.ok(!/[!—]/.test(m.subject + m.text), `${step}: no exclamation marks or em dashes`);
    assert.ok(!BANNED.test(m.subject + ' ' + m.text), `${step}: no wagering words`);
    for (const part of [m.text, m.html]) {
      assert.ok(part.includes('utm_medium=lifecycle') && part.includes(`utm_campaign=sp_lc_${seq[step]}`) && part.includes(`utm_content=${step}`), `${step}: the pool link is tagged`);
      assert.ok(part.includes('/u?e=dana%40example.com&amp;s=') || part.includes('/u?e=dana%40example.com&s='), `${step}: unsubscribe link`);
      assert.ok(part.includes('Planetterrian Ventures Inc., 123 Example Street'), `${step}: postal address`);
      assert.ok(part.includes("You're getting this because") || part.includes('You&#39;re getting this because'), `${step}: says why`);
      assert.ok(part.includes('never money'), `${step}: never money`);
    }
    assert.equal(m.unsubscribe, unsubscribeLink('dana@example.com', 'a'.repeat(32)));
    assert.equal(m.campaign, `sp_lc_${seq[step]}`);
    assert.ok(!m.text.includes('undefined') && !m.text.includes('null'), `${step}: no holes in the copy`);
  }
}
// a host's email carries the pool's invite link as itself, to copy into a group chat
assert.ok(render({ ...base, step: 'invite_reminder', sequence: 'host_activation' }, ADDRESS).text.includes('https://app.superpoolsai.com/j/abc123def456'));
// the tags sit before the hash (where the app reads them) and the pool in the hash (where it routes)
assert.match(poolLink({ slug: 'friday-night-pool', sequence: 'first_call', step: 'first_call' }), /^https:\/\/app\.superpoolsai\.com\/\?utm_source=superpools&utm_medium=lifecycle&utm_campaign=sp_lc_first_call&utm_content=first_call#\/p\/friday-night-pool$/);
assert.equal(lockTime('2026-12-20T18:00:00Z'), 'Sunday at 1:00 PM ET');
assert.equal(lockTime(null), 'soon');
assert.equal(render({ ...base, step: 'nope', sequence: 'x' }, ADDRESS), null);
console.log('lifecycle copy ok');
