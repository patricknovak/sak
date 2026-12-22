// The code inside whatever a friend sent (src/lib/inviteCode.ts, docs/DEVELOPMENT.md §9.116).
import assert from 'node:assert/strict';
import { inviteCode } from '../../src/lib/inviteCode.ts';

assert.equal(inviteCode('https://app.superpoolsai.com/j/3f9a1c22b7d0'), '3f9a1c22b7d0');
assert.equal(inviteCode('app.superpoolsai.com/j/3f9a1c22b7d0?src=share'), '3f9a1c22b7d0');
assert.equal(inviteCode('  https://app.superpoolsai.com/j/3f9a1c22b7d0/  '), '3f9a1c22b7d0');
assert.equal(inviteCode('https://app.superpoolsai.com/#/join/3f9a1c22b7d0'), '3f9a1c22b7d0');
assert.equal(inviteCode('https://podsquad.superpoolsai.com/#/join/AbC-123-xyz'), 'AbC-123-xyz');
// pasted with the words of the message around it
assert.equal(inviteCode('Join my pool: https://app.superpoolsai.com/j/3f9a1c22b7d0 see you there'), '3f9a1c22b7d0');
// the code by itself
assert.equal(inviteCode('3f9a1c22b7d0'), '3f9a1c22b7d0');
// not an invite
assert.equal(inviteCode(''), null);
assert.equal(inviteCode('   '), null);
assert.equal(inviteCode('my friend said to join'), null);
assert.equal(inviteCode('https://app.superpoolsai.com/p/podsquad'), null);
assert.equal(inviteCode('sam@example.com'), null);
assert.equal(inviteCode('https://example.com/j/'), null);
assert.equal(inviteCode('abc'), null);

console.log('invite-code tests passed');
