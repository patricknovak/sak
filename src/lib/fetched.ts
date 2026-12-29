// A page's own file that doesn't come (28 December 2026, docs/DEVELOPMENT.md §9.163). There are two reasons, and they want
// opposite things. No way through: loading the site again gets nothing and takes away what was on the screen, so whoever
// asked is told, and can ask again. Or a new version of the site replaced the file: then the whole of it is loaded again,
// once. Which it is, the site itself says by answering or not. Pure, so `supabase/tests/fetched.test.mjs` can hold it.
import { NO_LINE } from './line.ts';

export async function fetched<T>(load: () => Promise<T>, { there, reload }: {
  there: () => Promise<boolean>; // whether the site itself answers
  reload: () => boolean; // loads it again; false when that was only just done, and the file is missing all the same
}): Promise<T> {
  try { return await load(); } catch { /* why is asked next */ }
  if (!(await there())) throw new Error(NO_LINE);
  // something gets through: it was a moment's bad luck, or the file is gone
  try { return await load(); } catch (e) {
    if (reload()) return new Promise<T>(() => {}); // the page is on its way out: nothing more to say
    throw e;
  }
}
