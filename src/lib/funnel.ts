// The front door, counted (migration 361, 24 November 2026): the start page opened and Start pressed, as day totals
// by page and source with nothing that names or follows anyone (no cookie, no account, no hash). The marketing site
// counts its own page views the same way (landing/site.js). Fire and forget: a count that fails is a count missed,
// never an error in front of someone starting a pool. Once per step, page and source per tab, so a reload isn't a visit.
import { supabase } from './supabase';
import { siteHostname } from './platform';

export type FunnelStep = 'start_open' | 'start_go';
const clean = (s: string | null | undefined) => (s ?? '').toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 32);

// Only a visit to the product's own address counts, and never one from a browser driven by a script (18 December 2026).
// The database's logs for 13 to 17 December showed about 65 of the 66 start-page opens counted came from 127.0.0.1:
// this repo's own end-to-end tests on every pull request and the previews run while building, all of which write to
// the live count. So "235 opens and one Start" was mostly the test suite. A test that wants to watch the counts sets
// the session key below and answers the request itself (e2e/app-start-steps.spec.ts).
const TEST_KEY = 'sp-funnel-test';
function countsHere(host: string, driven: boolean, test = false) {
  return test || (/(^|\.)superpoolsai\.com$/.test(host.toLowerCase()) && !driven);
}
const here = () => {
  let test = false;
  try { test = sessionStorage.getItem(TEST_KEY) === '1'; } catch { /* no storage */ }
  return countsHere(siteHostname(), !!navigator.webdriver, test);
};

export function funnelHit(step: FunnelStep, page: string, src?: string | null) {
  if (!here()) return;
  const key = `sp-funnel:${step}:${clean(page)}:${clean(src)}`;
  try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1'); } catch { /* count it anyway */ }
  void supabase.rpc('funnel_hit', { p_step: step, p_page: clean(page), p_src: clean(src) }).then(() => undefined, () => undefined);
}
