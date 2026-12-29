// What a member keeps from the AI (28 December 2026, docs/DEVELOPMENT.md §9.164). Somebody who says no to "Can the AI read
// this?" posts in the chat like everybody else, and their messages carry `meta.no_ai`. They were promised that the model is
// never given them: not as talk to throw back at them, not as a thing to remember, not as the question it is answering. So
// in index.ts a read of the chat leaves those messages in the database by itself (`from('messages')`), and the few reads that
// need every message say so (`everyMessage()`) and hand none of its words on.
// No imports: the site reads it too (src/lib/catchLocal.ts), and the node tests.

// as the database takes it: `.is(...UNMARKED)` for the ones the model may have, `.not(NO_AI, 'is', null)` for the others
export const NO_AI = 'meta->>no_ai';
export const UNMARKED = [NO_AI, null] as const;
export const keptFromAi = (m: { meta?: unknown } | null | undefined) => (m?.meta as { no_ai?: unknown } | null | undefined)?.no_ai != null;

// A line the site wrote, as the model may have it. One that says a poll has started ends on its question, which a member
// typed and nobody can mark: it says that there is a poll, and stops there
export const siteLine = (m: { body: string; meta?: unknown }) => {
  const poll = (m.meta as { poll?: unknown } | null | undefined)?.poll != null;
  return poll ? m.body.replace(/( started a poll):[\s\S]*$/, '$1.') : m.body;
};

// what the catch-up's card says of the messages it leaves out
export const keptWords = (n: number) => (n === 1 ? 'One message isn’t in here: whoever wrote it keeps theirs from the AI.' : `${n} messages aren’t in here: whoever wrote them keeps theirs from the AI.`);
