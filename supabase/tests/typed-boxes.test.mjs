// What is typed in has letters of at least 16 points in an iPhone's browser (src/index.css, docs/DEVELOPMENT.md §9.157):
// under that, a tap on the box draws the whole page larger and leaves it so. The rule in the stylesheet names the small
// sizes; this reads every box in the site and fails on one it doesn't name.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const src = fileURLToPath(new URL('../../src/', import.meta.url));
const css = readFileSync(`${src}index.css`, 'utf8');
const rule = css.match(/@supports \(-webkit-touch-callout: none\) \{\s*html:not\(\.native-app\) :is\(input, textarea\):is\(([^{]*)\) \{ font-size: 16px; \}/);
assert.ok(rule, 'the stylesheet sets what is typed in to 16 points in an iPhone’s browser');
const named = rule[1].split(',').map((x) => x.trim().replace(/^\./, '').replaceAll('\\', ''));

// a tag from its first letter to its own closing bracket: a handler inside it has brackets and arrows too
function tag(code, from) {
  let deep = 0;
  for (let i = from; i < code.length; i++) {
    if (code[i] === '{') deep++;
    else if (code[i] === '}') deep--;
    else if (code[i] === '>' && deep === 0 && code[i - 1] !== '=') return code.slice(from, i + 1);
  }
  return code.slice(from);
}
const points = { 'text-xs': 12, 'text-sm': 14, 'text-base': 16 };
const NOT_TYPED = /type="(checkbox|radio|range|file|hidden|color|button|submit)"/;
const boxes = [], small = [];
for (const f of readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((x) => x.endsWith('.tsx'))) {
  const code = readFileSync(src + f, 'utf8');
  for (const m of code.matchAll(/<(input|textarea|Grow)\b/g)) {
    const t = tag(code, m.index);
    if (NOT_TYPED.test(t)) continue;
    const at = `${f}:${code.slice(0, m.index).split('\n').length}`;
    boxes.push(at);
    for (const [size] of t.matchAll(/(?<![\w:-])text-(?:xs|sm|base|\[\d+(?:\.\d+)?px\])(?![\w-])/g)) {
      if ((points[size] ?? parseFloat(size.slice(6))) < 16) small.push({ at, size });
    }
  }
}
assert.ok(boxes.length > 40, `found the boxes: ${boxes.length}`);
assert.ok(small.length > 10, 'and the small ones among them');
assert.deepEqual(small.filter((x) => !named.includes(x.size)), [], 'a box with small letters the rule in src/index.css does not name: add its size there');
console.log('typed boxes tests passed');
