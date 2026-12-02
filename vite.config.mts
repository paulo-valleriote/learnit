import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  root: 'src/renderer',
  base: './',
  plugins: [react()],
  // Os ícones vão como arquivos, não como data: embutido.
  build: { outDir: '../../out/renderer', emptyOutDir: true, assetsInlineLimit: 0 },
})
