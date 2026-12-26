import { _electron as electron, expect, test } from '@playwright/test'

const SIDE_NAV_TOOLS = [
  'JSON Formatter',
  'Base64 Encoder',
  'Regex Debugger',
  'JWT Decoder',
  'Hash Generator',
  'Color Converter',
  'Date & Time',
  'Text Codec'
] as const

test('launches app and navigates every side-nav tool without console errors', async () => {
  const executablePath = process.env.E2E_EXECUTABLE
  const electronApp = await electron.launch(executablePath ? { executablePath } : { args: ['.'] })

  const consoleErrors: string[] = []
  const pageErrors: string[] = []

  try {
    const window = await electronApp.firstWindow()
    window.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text())
      }
    })
    window.on('pageerror', (err) => {
      pageErrors.push(err.message)
    })

    await window.waitForLoadState('domcontentloaded')
    expect(await window.title()).toBeTruthy()
    await expect(window.getByRole('heading', { name: 'Developer Toolbox' })).toBeVisible()
    await expect(window.locator('main').getByRole('heading', { name: 'Home' })).toBeVisible()

    const nav = window.getByRole('complementary', { name: 'Primary navigation' })
    for (const toolName of SIDE_NAV_TOOLS) {
      await nav.getByRole('link', { name: new RegExp(`^${toolName}`) }).click()
      await expect(
        window.locator('main').getByText(toolName, { exact: true }).first()
      ).toBeVisible()
    }

    await nav.getByRole('link', { name: 'Settings' }).click()
    await expect(window.locator('main').getByRole('heading', { name: 'Settings' })).toBeVisible()

    expect(consoleErrors).toEqual([])
    expect(pageErrors).toEqual([])
  } finally {
    await electronApp.close()
  }
})
