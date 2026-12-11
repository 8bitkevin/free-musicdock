import path from 'node:path'
import { defineConfig } from 'vite'

// 自定义源宿主 preload 必须在 sandbox 下以单文件运行，
// 因此单独构建，避免与主进程入口共享 chunk 后产生 require('./chunks/...')。
export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    lib: {
      entry: path.resolve(import.meta.dirname, 'src/main/modules/userApi/renderer/preload.js'),
      formats: ['cjs'],
      fileName: () => 'user-api-preload.js',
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
