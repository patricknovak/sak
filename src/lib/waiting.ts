// What waits for a way through to the server (src/lib/back.ts, docs/DEVELOPMENT.md §9.156), and when each is asked again.
// Pure, so `supabase/tests/waiting.test.mjs` can hold it: nothing here knows a browser or the database.
//
// Two things keep something waiting. No signal: the smallest question there is goes out every ten seconds, and the moment
// it is answered everything waiting is asked at once. Or a reason of its own, the server turning it down while the rest
// goes through: that one is asked for less and less often, by itself, and never holds the others back.
export const SOON = 10_000, LONGEST = 5 * 60_000;

interface Waiting { fn: () => void; tries: number; due: number }

export function waitingList({ through, looking = () => true, first = () => {} }: {
  through: () => Promise<boolean>; // whether anything gets through at all
  looking?: () => boolean; // whether it is worth asking now: the app on screen, the phone not saying it has no connection
  first?: () => void; // done before anything waiting is asked for again
}) {
  const all = new Set<Waiting>();
  let timer: ReturnType<typeof setTimeout> | null = null, at = 0, shut = false;

  const ask = (them: Waiting[]) => {
    if (!them.length) return;
    first();
    for (const w of them) if (all.has(w)) { w.due = Date.now() + Math.min(SOON * 2 ** ++w.tries, LONGEST); w.fn(); }
  };
  const back = () => { shut = false; for (const w of all) w.tries = 0; ask([...all]); };
  const look = async () => {
    timer = null;
    if (all.size && looking()) {
      if (!(await through())) shut = true;
      else if (shut) back();
      else ask([...all].filter((w) => w.due <= Date.now()));
    }
    arm();
  };
  function arm() {
    if (!all.size) return;
    const now = Date.now(), next = Math.max(now + SOON, Math.min(...[...all].map((w) => w.due)));
    if (timer !== null && at <= next) return;
    if (timer !== null) clearTimeout(timer);
    at = next;
    timer = setTimeout(() => void look(), next - now);
  }

  return {
    // `fn` each time there is a way through, until what comes back is called
    wait(fn: () => void): () => void {
      const w = { fn, tries: 0, due: Date.now() + SOON };
      all.add(w);
      arm();
      return () => { all.delete(w); };
    },
    // said by whoever knows it first: there is a way through again
    back,
  };
}
