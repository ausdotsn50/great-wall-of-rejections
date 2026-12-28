import { defineConfig, devices } from '@playwright/test'

const port = 4319

// The browser tests run against the built site: run `pnpm build` first.
export default defineConfig({
  testDir: 'tests',
  forbidOnly: true,
  reporter: 'list',
  use: { baseURL: `http://localhost:${port}` },
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    { name: 'webkit', use: devices['Desktop Safari'] },
  ],
  webServer: {
    command: `pnpm exec vite preview --port ${port} --strictPort`,
    port,
    reuseExistingServer: false,
  },
})
