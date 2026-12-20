// "Say what it's about" on superpoolsai.com sends a visitor's sentence to the start page as ?about= in the link. It is
// the visitor's own words, so it leaves the address before anything else reads the address (the analytics page view,
// an error report, a copied link): kept for this tab only, and the start page reads it from here.
const KEY = 'sp-new-about';

export function takeAboutFromLink() {
  try {
    const h = location.hash;
    const qi = h.indexOf('?');
    if (qi < 0) return;
    const q = new URLSearchParams(h.slice(qi + 1));
    const about = q.get('about');
    if (about === null) return;
    q.delete('about');
    const text = about.trim().slice(0, 600);
    if (text) sessionStorage.setItem(KEY, text);
    const rest = q.toString();
    history.replaceState(history.state, '', `${location.pathname}${location.search}${h.slice(0, qi)}${rest ? `?${rest}` : ''}`);
  } catch { /* a private window, or no address to read: the start page just opens empty */ }
}

export function linkAbout(): string { try { return sessionStorage.getItem(KEY) ?? ''; } catch { return ''; } }
export function dropLinkAbout() { try { sessionStorage.removeItem(KEY); } catch { /* nothing kept */ } }
