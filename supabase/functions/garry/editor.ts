// A second read before a column goes up (30 December 2026). Kept apart from index.ts, with no imports, so the node tests
// can load it.
//
// The checks in beats.ts catch a wrong number or a role given to the wrong GM. They can't catch a sentence that is true
// and makes no sense: "Jason benches his way to the Dangler of the Day" (13 December), "drops -2.6 on an empty-lineup
// night that still beats his real one" (16 December), "drops the Dangler on Cutter and Lehkonen" (17 December), a
// "Still first, though." standing alone (22 December), "The Peter likes the effort" (29 December). Nor the same joke
// every morning. So the draft goes to an editor first, a second call with no voice of its own: it reads the post the way
// a GM would, against the facts it came from, and names the sentences that don't work. The writer gets one go at those;
// what still doesn't work is cut.

export type EditNote = { sentence: string; why: string };

export const EDITOR_SYSTEM = `You are the copy editor for a fantasy hockey league's group chat columnist. He is meant to be funny, biting and right. You don't write jokes and you don't soften them: you catch what would make a reader stop and go "what?". You answer with JSON only.`;

export function editorPrompt(draft: string, facts: string, stale: string[] = []) {
  return `The columnist's draft, and the facts it was written from.

Flag a sentence only when it has one of these problems:
- "muddled": a reader can't tell what happened or who did it (a mixed-up image, a verb that doesn't fit, a sentence that contradicts itself, a line that only makes sense if you know something the post doesn't say).
- "untrue": it says something the facts don't (a number, a cause, who did what), or turns a fact around.
- "worn": it leans on a phrase from this list, already used in his last few posts: ${stale.length ? stale.map((s) => `"${s}"`).join(', ') : '(none)'}.
- "flat": it has no fact and no joke, it's filler.
A joke that is mean, crude or a stretch is fine if it's clear and true. Don't flag style you'd write differently. At most four sentences; most drafts have none or one.

Return JSON only: {"notes": [{"sentence": "<the sentence exactly as written>", "why": "<muddled|untrue|worn|flat>: <a few words on what's wrong>"}]}

Facts:
${facts}

Draft:
${draft}`;
}

const squash = (s: string) => s.toLowerCase().replace(/[’]/g, "'").replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim();

// only notes on sentences that are really in the draft, matched loosely (the editor may drop a quote mark or a tag)
export function readNotes(raw: string | null, draft: string): EditNote[] {
  let j: unknown = null;
  try { j = JSON.parse(raw ?? ''); } catch { return []; }
  const notes = Array.isArray((j as { notes?: unknown })?.notes) ? (j as { notes: unknown[] }).notes : [];
  const body = squash(draft);
  return notes.map((n) => ({ sentence: String((n as EditNote)?.sentence ?? '').trim(), why: String((n as EditNote)?.why ?? '').trim().slice(0, 140) }))
    .filter((n) => n.sentence.length >= 8 && n.why && body.includes(squash(n.sentence))).slice(0, 4);
}

// the writer's second go: the notes, and keep the rest
export function reviseAsk(notes: EditNote[]) {
  return `\nAn editor read your draft and flagged:\n${notes.map((n) => `- "${n.sentence}" (${n.why})`).join('\n')}\nWrite the post again: fix or replace those sentences with something clear, true and sharper, and keep what works.`;
}

// what's left when the second go still trips a check: the draft without the flagged sentences
export function flagged(notes: EditNote[]) {
  const bad = notes.map((n) => squash(n.sentence));
  return (s: string) => (bad.some((b) => squash(s) === b || squash(s).includes(b) || (b.includes(squash(s)) && squash(s).length > 12)) ? 'the editor flagged it' : null);
}
