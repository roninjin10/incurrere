import { defineConfig } from 'vite'
import { incurrere } from 'incurrere/vite'

export default defineConfig({
  plugins: [incurrere({ commands: './commands' })],
  build: {
    ssr: './cli.ts',
    outDir: 'dist',
  },
})
