import { resolve } from 'path'
import { defineConfig, type UserConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'
import { ensureDevRemoteDebuggingPort } from './src/shared/config/dev-debug'

export default defineConfig(({ command }): UserConfig => {
  ensureDevRemoteDebuggingPort(command)

  return {
    main: {
      resolve: {
        alias: {
          '@main': resolve('src/main'),
          '@shared': resolve('src/shared')
        }
      }
    },
    preload: {
      resolve: {
        alias: {
          '@preload': resolve('src/preload'),
          '@shared': resolve('src/shared')
        }
      }
    },
    renderer: {
      resolve: {
        alias: {
          '@renderer': resolve('src/renderer/src'),
          '@shared': resolve('src/shared')
        }
      },
      plugins: [
        tanstackRouter({
          target: 'react',
          autoCodeSplitting: true,
          routesDirectory: resolve('src/renderer/src/routes'),
          generatedRouteTree: resolve('src/renderer/src/routeTree.gen.ts')
        }),
        react(),
        tailwindcss()
      ]
    }
  }
})
