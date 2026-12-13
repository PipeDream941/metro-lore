import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/** Vite's chunk license report skips the fonts, generated CSS and re-export entry point. */
function assetNotices() {
  const require = createRequire(import.meta.url)
  return ['@fontsource/instrument-serif', 'tailwindcss', 'motion'].map((pkg) => {
    const dir = dirname(require.resolve(`${pkg}/package.json`))
    const text = readFileSync(join(dir, pkg === 'motion' ? 'LICENSE.md' : 'LICENSE'), 'utf8')
    return `${pkg}\n\n${text}`
  }).join('\n\n')
}

// The app reads city data straight from /data/cities/* (owned by the data pipeline),
// so the project root doubles as the Vite root. `base: './'` keeps the build portable
// for any static host or sub-path (e.g. GitHub Pages).
export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'metro-lore-notices',
      apply: 'build',
      /** Keep the code grant and data credits with any static distribution. */
      generateBundle() {
        for (const fileName of ['LICENSE', 'NOTICE.md']) {
          const source = readFileSync(new URL(fileName, import.meta.url), 'utf8')
          this.emitFile({ type: 'asset', fileName, source })
        }
        this.emitFile({ type: 'asset', fileName: 'ASSET_LICENSES.txt', source: assetNotices() })
      },
    },
  ],
  build: { license: { fileName: 'THIRD_PARTY_LICENSES.md' } },
  test: {
    include: ['src/**/*.test.ts'],
  },
})
