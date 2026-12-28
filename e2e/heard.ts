import type { Page } from '@playwright/test';

// What a phone reading the screen aloud would have no words for (docs/DEVELOPMENT.md §9.151): a page with no title of its
// own, something to press with no name, a picture with neither words nor a sign to pass over it, one button inside another.
// The journeys that open every page ask this of each, so a new page that forgets one says which.
export const unsaid = (page: Page) => page.evaluate(() => {
  const PRESS = 'button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=slider], [role=dialog]';
  const shown = (el: Element) => el.checkVisibility() && !el.closest('[aria-hidden=true]');
  // the words an element is read out with: its own label, else what is written in it, pictures by their words
  const inside = (n: Node): string => {
    if (n.nodeType === Node.TEXT_NODE) return n.textContent ?? '';
    if (!(n instanceof Element) || n.getAttribute('aria-hidden') === 'true') return '';
    return n.getAttribute('aria-label') ?? n.getAttribute('alt') ?? [...n.childNodes].map(inside).join(' ');
  };
  const named = (el: Element) => {
    const by = el.getAttribute('aria-labelledby')?.split(' ').map((id) => document.getElementById(id)?.textContent ?? '').join(' ');
    const label = el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement
      ? [...(el.labels ?? [])].map(inside).join(' ') + (el.getAttribute('placeholder') ?? '') : inside(el);
    return (el.getAttribute('aria-label') ?? by ?? '').trim() || label.trim() || (el.getAttribute('title') ?? '').trim();
  };
  const where = (el: Element) => el.outerHTML.replace(/\s+/g, ' ').slice(0, 140);
  const out: string[] = [];
  if (![...document.querySelectorAll('h1')].some((h) => h.textContent?.trim())) out.push('the page has no title (h1)');
  for (const el of document.querySelectorAll(PRESS)) {
    if (!shown(el)) continue;
    if (!named(el)) out.push(`no name: ${where(el)}`);
    if (el.parentElement?.closest('button, a[href]')) out.push(`inside another button: ${where(el)}`);
  }
  for (const el of document.querySelectorAll('img:not([alt])')) if (shown(el)) out.push(`a picture with no words: ${where(el)}`);
  return out;
});
