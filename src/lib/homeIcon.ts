// The mark on the browser's tab, on a phone's Home Screen and beside "Get the full-screen app" (28 December 2026). The
// site's one icon was drawn for the league it grew out of, so every pool on the product's address went onto a phone as SaK's
// crest under the words Super Pools. The page now opens on the Super Pools mark (index.html), and the founding league has
// its crest back while it is the one open. An iPhone reads these links as Add to Home Screen is pressed; Chrome on Android
// reads the manifest, which is the product's for everybody. A web alert follows the same rule (functions/push).
export interface HomeIcon { tab: string; home: string }
export const PRODUCT_ICON: HomeIcon = { tab: './app.svg', home: './app-180.png' };
const SAK_ICON: HomeIcon = { tab: './icon.svg', home: './icon-192.png' };
export const homeIcon = (leagueId: number | null | undefined): HomeIcon => (leagueId === 1 ? SAK_ICON : PRODUCT_ICON);

export function applyHomeIcon(leagueId: number | null | undefined) {
  const mark = homeIcon(leagueId);
  document.querySelector('link[rel="icon"]')?.setAttribute('href', mark.tab);
  document.querySelector('link[rel="apple-touch-icon"]')?.setAttribute('href', mark.home);
}
