import { defineConfig } from 'vite'

export default defineConfig(({ mode }) => ({
  base: './',
  publicDir: mode === 'hosted' ? false : 'public',
  build: { outDir: mode === 'hosted' ? 'dist-vercel' : 'dist' },
}))
