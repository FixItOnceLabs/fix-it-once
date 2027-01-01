import { defineConfig, devices } from '@playwright/test'

// BROWSER=chrome, msedge or firefox tests that installed browser. BROWSER_PATH gives its location if it isn't found.
const { BROWSER: name = 'chromium', BROWSER_PATH: executablePath } = process.env
const firefox = name === 'firefox'

export default defineConfig({
  testDir: 'tests/browser',
  reporter: 'list',
  fullyParallel: true,
  retries: 0,
  expect: { timeout: 5000 },
  use: {
    actionTimeout: 8000,
    baseURL: 'http://localhost:4173',
    ...devices['Desktop Chrome'],
    userAgent: undefined,
    viewport: { width: 1280, height: 800 },
    browserName: firefox ? 'firefox' : 'chromium',
    channel: firefox ? 'moz-firefox' : name === 'chromium' || executablePath ? undefined : name,
    launchOptions: { executablePath },
  },
  // Firefox only sends focus events to the front window, so its tests run one at a time.
  workers: firefox ? 1 : undefined,
  webServer: { command: 'npm run build && npm run preview -- --port 4173 --strictPort', url: 'http://localhost:4173', reuseExistingServer: true },
})
