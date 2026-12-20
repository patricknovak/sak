// The site as the store app carries it (docs/DEVELOPMENT.md §9.66): dist/ from `npm run build`, copied to dist-app/
// without the promo films (17 MB the app plays from app.superpoolsai.com instead, remoteAsset in src/lib/platform.ts).
// `npm run app:sync` runs this and then `cap sync`, which copies dist-app/ into ios/ and android/.
import { cpSync, existsSync, rmSync } from 'node:fs';

if (!existsSync('dist/index.html')) { console.error('dist/ is missing: run npm run build first'); process.exit(1); }
rmSync('dist-app', { recursive: true, force: true });
cpSync('dist', 'dist-app', { recursive: true, filter: (src) => !/\.(mp4|mov|webm)$/i.test(src) });
console.log('dist-app ready');
