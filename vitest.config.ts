import { resolve } from 'path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      '@main': resolve('src/main'),
      '@preload': resolve('src/preload'),
      '@renderer': resolve('src/renderer/src'),
      '@shared': resolve('src/shared')
    }
  },
  test: {
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    passWithNoTests: true,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov', 'json-summary', 'json'],
      reportOnFailure: true,
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/renderer/src/shadcn/**',
        'src/renderer/src/routeTree.gen.ts',
        'src/renderer/src/routes/ui-kit.tsx',
        'src/main/index.ts',
        '**/*.d.ts',
        '**/*.test.{ts,tsx}',
        'src/renderer/src/test/**'
      ]
    }
  }
})
