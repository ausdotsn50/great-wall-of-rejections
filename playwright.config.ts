import { defineConfig, devices } from '@playwright/test'

const port = 4319
const portWithAddress = 4320
const outDirWithAddress = 'node_modules/.cache/site-with-address'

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
  webServer: [
    {
      command: `pnpm exec vite preview --port ${port} --strictPort`,
      port,
      reuseExistingServer: false,
    },
    {
      // The same site, built with a site address. The tests that need it use this port. Vite runs only
      // one server per mode, so this one has its own mode.
      command: ['build', `preview --port ${portWithAddress} --strictPort`]
        .map((command) => `pnpm exec vite ${command} --mode with-address --outDir ${outDirWithAddress}`)
        .join(' && '),
      env: { VITE_SITE_ADDRESS: 'wall.example' },
      port: portWithAddress,
      reuseExistingServer: false,
    },
  ],
})
