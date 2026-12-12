import type { AppVersions } from '@shared/ipc/domains/app.ipc'
import { app } from 'electron'

export class AppService {
  getVersions(): AppVersions {
    return {
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node
    }
  }

  ping(): void {
    console.log('pong')
  }

  exit(): void {
    app.exit(0)
  }
}
