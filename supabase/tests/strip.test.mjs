// The strip a folding iPhone keeps down one side for its clock and camera (src/lib/strip.ts, docs/DEVELOPMENT.md §9.145):
// which screens have one, by what each keeps clear at the left and the right, in points.
import assert from 'node:assert/strict';
import { stripOf } from '../../src/lib/strip.ts';

// the folding iPhone: closed, and open on its side; beside another app each has the strip on its own outer edge
assert.equal(stripOf(0, 84), 'right');
assert.equal(stripOf(84, 0), 'left');
// open and held upright its clock is along the top, like every other phone's and tablet's
assert.equal(stripOf(0, 0), null);
// a phone turned on its side keeps as much clear at both ends, for a camera that is only at one of them
for (const side of [47, 59, 62]) assert.equal(stripOf(side, side), null);
// an Android phone on its side: the camera at one end, its three buttons at the other, or either alone
for (const [l, r] of [[36, 0], [0, 48], [36, 48], [48, 36]]) assert.equal(stripOf(l, r), null);
console.log('strip test passed');
