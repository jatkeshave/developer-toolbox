export const DEFAULT_REMOTE_DEBUGGING_PORT = '19222'

export function ensureDevRemoteDebuggingPort(
  command: 'build' | 'serve',
  env: NodeJS.ProcessEnv = process.env
): string | undefined {
  if (command !== 'serve') {
    return env.REMOTE_DEBUGGING_PORT
  }

  delete env.ELECTRON_RUN_AS_NODE

  if (!env.REMOTE_DEBUGGING_PORT?.trim()) {
    env.REMOTE_DEBUGGING_PORT = DEFAULT_REMOTE_DEBUGGING_PORT
  }

  return env.REMOTE_DEBUGGING_PORT
}
