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

// The page has its launch mark on the screen the moment its own few lines arrive, and asks for its files itself
// (index.html, docs/DEVELOPMENT.md §9.166). A stylesheet or a font named in it keeps an iPhone's screen white until it has
// come, wherever the link stands: those links are put to sleep here, for the page to wake. The files the first script needs
// are named too, so that they come together and not one after the other. The build names them in modulepreload links, and
// that browser remembers one it couldn't have through every later load of the page (WebKit 270357): a first visit cut off
// half way stayed an empty screen for as long as the tab was open. They are scripts of their own here, after the first one,
// which has run them all by the time their turn comes.
function drawsFirst(): Plugin {
  return {
    name: 'draws-first',
    transformIndexHtml: { order: 'post', handler(html) {
      const first: string[] = [], needs: string[] = [];
      const rest = html
        .replace(/<link rel="(stylesheet|preload)"(?=[^>]*(?:assets\/|as="font"))/g, '<link data-rel="$1"')
        .replace(/\n?[ \t]*(?:<link rel="modulepreload"[^>]*? href="([^"]*assets\/[^"]+)"[^>]*>|<script type="module"[^>]*assets\/[^>]*><\/script>)/g, (tag, file?: string) => {
          if (file) needs.push(`<script type="module" crossorigin src="${file}"></script>`); else first.push(tag.trim());
          return '';
        });
      return first.length ? rest.replace('</body>', () => `  ${[...first, ...needs].join('\n    ')}\n  </body>`) : html;
    } },
  };
}

// relative base so the build works at https://<user>.github.io/<repo>/ and on any custom domain
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [filesFirst(), react(), tailwindcss(), drawsFirst(), storeBanner((loadEnv(mode, process.cwd(), 'VITE_').VITE_IOS_APP_ID ?? '').trim())],
  build: { chunkSizeWarningLimit: 900 },
}));
