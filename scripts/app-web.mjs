// The site as the store app carries it (docs/DEVELOPMENT.md §9.66): dist/ from `npm run build`, copied to dist-app/
// without the promo films (17 MB the app doesn't show: src/components/PromoVideo.tsx), its page held at the size of the
// screen (`heldStill`). `npm run app:sync` runs this and then `cap sync`, which copies dist-app/ into ios/ and android/.
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

/**
 * The app's page never zooms, as no app's does (docs/DEVELOPMENT.md §9.157). An iPhone draws a web page larger once a text
 * box with letters under 16 points is tapped, which is every box we have while the phone's own text is set small, and it
 * stays larger after. In a browser two fingers put it back; inside the app nothing could, and the page ran off the screen.
 * The website's own page stays as it is: people zoom in to read there.
 */
export function heldStill(html) {
  const held = /maximum-scale/.test(html) ? html : html.replace(/(<meta name="viewport" content="[^"]*initial-scale=1)(?=[,"])/, '$1, maximum-scale=1');
  if (!/<meta name="viewport" content="[^"]*maximum-scale=1[,"]/.test(held)) throw new Error('app-web: the page has no viewport to hold still, so a tapped text box could zoom the app off the screen');
  return held;
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  if (!existsSync('dist/index.html')) { console.error('dist/ is missing: run npm run build first'); process.exit(1); }
  rmSync('dist-app', { recursive: true, force: true });
  cpSync('dist', 'dist-app', { recursive: true, filter: (src) => !/\.(mp4|mov|webm)$/i.test(src) });
  writeFileSync('dist-app/index.html', heldStill(readFileSync('dist/index.html', 'utf8')));
  console.log('dist-app ready');
}
