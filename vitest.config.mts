import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const src = fileURLToPath(new URL('./src', import.meta.url))

export default defineConfig({
  resolve: {
    alias: {
      '@main': `${src}/main`,
      '@preload': `${src}/preload`,
      '@shared': `${src}/shared`,
      '@domain': `${src}/domain`,
      '@renderer': `${src}/renderer`,
      '@lyric': `${src}/renderer-lyric`,
      '@static': `${src}/static`,
      '@common': `${src}/common`,
      '@root': src,
    },
  },
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.ts'],
    clearMocks: true,
  },
})
