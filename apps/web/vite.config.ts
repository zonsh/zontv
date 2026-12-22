import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { hostname } from 'node:os'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type UserConfig } from 'vite'
import { discoverServe } from './discoverServe.ts'
import { oldEngines } from './old/index.ts'
import { releasedAssets } from './releasedAssets.ts'

/**
 * The commit a build is made from: release.sh passes it (with "-dirty" when it releases changes
 * not in a commit); otherwise git's, or "dev" outside a checkout.
 */
function commitOf(env: Record<string, string>): string {
  if (env.ZONTV_COMMIT) return env.ZONTV_COMMIT
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    return 'dev'
  }
}

/** The app's version, package.json's: the server's devices page shows it with the commit. */
const version = (JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }).version

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const commit = commitOf(env)
  const jellyfin = env.JELLYFIN_URL || env.JELLYFIN_PROXY_TARGET || 'http://localhost:8096'
  const publicHosts = env.PUBLIC_HOSTS?.split(',').map((host) => host.trim()).filter(Boolean)
  // Same-origin path to Jellyfin, so the app works from any device that can reach the server.
  const proxy = {
    '/jellyfin': {
      target: jellyfin,
      changeOrigin: true,
      ws: true,
      rewrite: (path: string) => path.replace(/^\/jellyfin/, ''),
      // Some answers take minutes the first time: subtitles pulled out of a whole 4K remux.
      timeout: 15 * 60_000,
      proxyTimeout: 15 * 60_000,
    },
  }

  /** What the app is made with, whichever build of it (old/index.ts makes a second one). */
  const shared = (): UserConfig => ({
    plugins: [
      react(),
      tailwindcss(),
      // licht-icons 0.1.0 makes each icon with a call the bundler can't tell is safe to leave out, so
      // all 251 were shipped for the 48 used. Said here, until a release of it says so itself.
      {
        name: 'zontv-icons-used-only',
        transform: {
          filter: { id: /licht-icons\/react\.js/ },
          handler: (code: string) => ({ code: code.replace(/^(export const \w+ = )make\(/gm, '$1/*#__PURE__*/ make('), map: null }),
        },
      },
    ],
    define: { __ZONTV_COMMIT__: JSON.stringify(commit), __ZONTV_VERSION__: JSON.stringify(version) },
    resolve: {
      // jassub brings a stand-in for requestVideoFrameCallback under the GPL, which would then hold
      // for the whole built app: ours in its place.
      alias: { 'rvfc-polyfill': fileURLToPath(new URL('./src/lib/videoFrames.ts', import.meta.url)) },
      // One copy of the runtime @zonsh/ui (from npm) shares with the app: two Reacts break hooks,
      // two Base UIs each other's context.
      dedupe: ['react', 'react-dom', '@base-ui/react', 'lucide-react'],
    },
  })
  const app = shared()

  return {
    ...app,
    plugins: [
      ...app.plugins!,
      releasedAssets(),
      discoverServe(jellyfin),
      oldEngines(shared),
      // Which commit is live, readable in the page's source (and in Settings).
      { name: 'zontv-commit', transformIndexHtml: () => [{ tag: 'meta', attrs: { name: 'zontv-commit', content: commit }, injectTo: 'head' }] },
    ],
    // Pre-bundled when the dev server starts, rather than found on the first page and followed by
    // a reload.
    optimizeDeps: { include: ['@zonsh/ui'] },
    server: {
      host: true,
      port: 5173,
      // Reachable by machine name and over Tailscale (MagicDNS); other names in DEV_HOSTS.
      allowedHosts: [hostname().toLowerCase(), '.ts.net', '.local', ...(env.DEV_HOSTS?.split(',').map((host) => host.trim()).filter(Boolean) ?? [])],
      proxy,
    },
    // The released build (`pnpm release`), with the same proxy. A domain routed to it (a
    // Cloudflare tunnel, say) is named in PUBLIC_HOSTS; without, it answers to the same hosts as
    // the dev server.
    preview: { proxy, ...(publicHosts?.length && { allowedHosts: publicHosts }) },
  }
})
