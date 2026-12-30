// Solo QA local (087): la app de este worktree contra la base local (56321), sin cambiar vite.config.ts.
import { defineConfig, mergeConfig } from 'vite'
import base from '../../../vite.config'

const target = { target: 'http://127.0.0.1:56321', changeOrigin: true }
export default defineConfig(mergeConfig(base, {
  // Las claves locales viven solo en el checkout principal (.env.local → 127.0.0.1:56321).
  envDir: '/Users/daniel/Documents/RB-union/captacionRiberBulma',
  server: {
    port: 5187,
    strictPort: true,
    proxy: { '/auth/v1': target, '/rest/v1': target, '/functions/v1': target },
    fs: { allow: ['/Users/daniel/Documents/RB-union'] },
  },
}))
