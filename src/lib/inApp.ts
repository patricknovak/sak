// A browser inside another app: what opens when a link is tapped in Instagram, Facebook or TikTok. It keeps its own
// storage, so a seat joined there is only there; it has no share sheet, often no printing, and hands a file over only
// from a real address, if at all (docs/DEVELOPMENT.md §9.142). Told by the user agent. The browser a mail app opens on
// an iPhone calls itself Safari and can't be told apart, so nothing may rest on this alone. Free of imports for the tests.
const NAMED: [RegExp, string][] = [
  [/Instagram/i, 'Instagram'], [/FB_IAB\/MESSENGER|MessengerForiOS|MessengerLite/i, 'Messenger'], [/FBAN|FBAV|FB_IAB/i, 'Facebook'],
  [/musical_ly|BytedanceWebview|TikTok|trill_/i, 'TikTok'], [/LinkedInApp/i, 'LinkedIn'], [/Snapchat/i, 'Snapchat'], [/Twitter/i, 'X'], [/Pinterest/i, 'Pinterest'], [/\bLine\//i, 'LINE'],
];
// the app's name, 'this app' for one that doesn't say, or null in a browser of its own
export function inAppName(ua: string, standalone = false): string | null {
  // a copy on the Home Screen has a web view's user agent too
  if (standalone) return null;
  for (const [re, name] of NAMED) if (re.test(ua)) return name;
  return /iP(hone|ad|od).*AppleWebKit(?!.*Safari)|Android.*; ?wv\)/.test(ua) ? 'this app' : null;
}
// "Instagram’s own browser", "this app’s own browser"
export const ownBrowser = (name: string) => `${name}’${/s$/.test(name) ? '' : 's'} own browser`;
export const properBrowser = (ua: string) => (/iP(hone|ad|od)/.test(ua) ? 'Safari' : 'Chrome');
