import { resolve } from 'path'
import react from '@vitejs/plugin-react'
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
    passWithNoTests: true,
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          include: ['src/**/*.test.ts', 'scripts/**/*.test.ts']
        }
      },
      {
        extends: true,
        plugins: [react()],
        test: {
          name: 'dom',
          environment: 'happy-dom',
          include: ['src/**/*.test.tsx'],
          setupFiles: ['src/renderer/src/test/setup.ts']
        }
      }
    ],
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
      ],
      thresholds: {
        lines: 60,
        statements: 60,
        functions: 59,
        branches: 50,
        'src/renderer/src/features/**/*.ts': {
          lines: 80,
          statements: 80,
          functions: 80,
          branches: 70
        },
        'src/main/**': {
          lines: 80,
          statements: 80,
          functions: 71,
          branches: 70
        },
        'src/shared/**': {
          lines: 80,
          statements: 80,
          functions: 80,
          branches: 70
        }
      }
    }
  }
})
