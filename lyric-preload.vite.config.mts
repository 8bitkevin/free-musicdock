import path from 'node:path'
import { defineConfig } from 'vite'

// 沙箱 preload 必须单文件运行，独立构建以避免共享 chunk。
export default defineConfig({
  resolve: {
    alias: {
      '@root': path.resolve(import.meta.dirname, 'src'),
      '@common': path.resolve(import.meta.dirname, 'src/common'),
      '@shared': path.resolve(import.meta.dirname, 'src/shared'),
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    lib: {
      entry: path.resolve(import.meta.dirname, 'src/preload/lyric.ts'),
      formats: ['cjs'],
      fileName: () => 'lyric-preload.js',
    },
    rollupOptions: {
      external: ['electron'],
      output: {
        codeSplitting: false,
      },
    },
    minify: false,
    target: 'node20',
  },
})
