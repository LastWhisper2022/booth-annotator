import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { viteStaticCopy } from 'vite-plugin-static-copy'

export default defineConfig(({ mode }) => ({
  base: './',
  publicDir: mode === 'hosted' ? false : 'public',
  build: { outDir: mode === 'hosted' ? 'dist-vercel' : 'dist' },
  plugins: [tailwindcss(), viteStaticCopy({
    targets: ['cmaps', 'standard_fonts', 'wasm', 'iccs'].map(directory => ({
      src: 'node_modules/pdfjs-dist/' + directory,
      dest: 'pdfjs',
      rename: { stripBase: 2 },

    })),
  })],
}))
