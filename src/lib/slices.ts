// Long work in short pieces, so a finger on the page is never kept waiting (28 December 2026, docs/DEVELOPMENT.md §9.152):
// a function that stops between its parts (a generator) is run for a few milliseconds at a time, and the phone draws and
// scrolls in between. Done in one go, a season's forecast held My Team still for a quarter of a second as it opened.
export async function inSlices<T>(work: Generator<unknown, T>, stopped: () => boolean = () => false, slice = 8): Promise<T | undefined> {
  let until = performance.now() + slice;
  for (;;) {
    if (stopped()) return undefined;
    const step = work.next();
    if (step.done) return step.value;
    if (performance.now() < until) continue;
    await new Promise((go) => setTimeout(go));
    until = performance.now() + slice;
  }
}

// the same work without a pause, where there is no screen to hold up (the Worker, the tests)
export function inOneGo<T>(work: Generator<unknown, T>): T {
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
  }
}
