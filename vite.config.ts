import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Safari's own banner for the store app (a Smart App Banner: "Open" when the app is on the phone, "View" in the App
// Store when it isn't), on every page, once VITE_IOS_APP_ID is set in .env.production (docs/DEVELOPMENT.md §9.118).
// Left out while it's empty: the app isn't on sale yet, and the tag has to be in the page as it arrives for Safari to
// read it.
function storeBanner(id: string): Plugin {
  return {
    name: 'store-banner',
    transformIndexHtml: (html) => (/^\d+$/.test(id) ? html.replace('</title>', `</title>\n    <meta name="apple-itunes-app" content="app-id=${id}" />`) : html),
  };
}

// Every `import()` in the built site goes through a helper of Vite's that names a page's files in links before it asks for
// the page. Ours takes its place: it fetches them first (src/lib/filesFirst.ts says why).
function filesFirst(): Plugin {
  let ours = false;
  return {
    name: 'files-first', apply: 'build', enforce: 'pre',
    load(id) {
      if (!id.endsWith('vite/preload-helper.js')) return undefined;
      ours = true;
      return `export { filesFirst as __vitePreload } from ${JSON.stringify(fileURLToPath(new URL('./src/lib/filesFirst.ts', import.meta.url)))};`;
    },
    generateBundle() { if (!ours) this.error('Vite keeps its preload helper somewhere else now, and src/lib/filesFirst.ts is not in the build'); },
  };
}

// relative base so the build works at https://<user>.github.io/<repo>/ and on any custom domain
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [filesFirst(), react(), tailwindcss(), storeBanner((loadEnv(mode, process.cwd(), 'VITE_').VITE_IOS_APP_ID ?? '').trim())],
  build: { chunkSizeWarningLimit: 900 },
}));
