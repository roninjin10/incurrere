import { defineConfig } from 'vite'
// In your own project: import { incurrere } from 'incurrere/vite'
// (relative import here only because the example links the package as raw TS)
import { incurrere } from '../src/vite.ts'

export default defineConfig({
  plugins: [incurrere({ commands: './commands' })],
  build: {
    ssr: './cli.ts',
    outDir: 'dist',
  },
})
