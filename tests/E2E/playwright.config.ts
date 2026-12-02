import { defineConfig, devices } from '@playwright/test'
import {
  accounts,
  apiProject,
  apiUrl,
  e2eConnectionString,
  jwtSigningKey,
  webappDir,
  webPort,
  webUrl,
} from './support/env'

const isCI = Boolean(process.env.CI)

export default defineConfig({
  testDir: './specs',
  globalSetup: './global-setup.ts',
  fullyParallel: true,
  workers: isCI ? 2 : 4,
  retries: isCI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  forbidOnly: isCI,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: webUrl,
    // Fixed time zone and locale, so dates in the UI and in exports are predictable.
    timezoneId: 'Asia/Kolkata',
    locale: 'en-IN',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    { name: 'setup', testMatch: /.*\.setup\.ts/ },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
      dependencies: ['setup'],
    },
  ],
  webServer: [
    {
      // The API under test, on its own port and its own database. Environment variables override
      // appsettings and user-secrets, so the developer's database and keys are never used.
      command: `dotnet run --project "${apiProject}" --no-launch-profile --urls ${apiUrl}`,
      url: `${apiUrl}/health`,
      timeout: 180_000,
      reuseExistingServer: !isCI,
      stdout: 'ignore',
      stderr: 'pipe',
      env: {
        ASPNETCORE_ENVIRONMENT: 'Development',
        ConnectionStrings__DefaultConnection: e2eConnectionString(),
        Jwt__SigningKey: jwtSigningKey,
        SeedAdmin__Email: accounts.admin.email,
        SeedAdmin__Password: accounts.admin.password,
        Cors__AllowedOrigins__0: webUrl,
        // Resumes go to Azurite (local Azure Storage emulator, port 10000) in their own container.
        ResumeStorage__ConnectionString: process.env.E2E_RESUME_STORAGE ?? 'UseDevelopmentStorage=true',
        ResumeStorage__ContainerName: 'candidate-resumes-e2e',
        ResumeStorage__MaxFileSizeKb: '1024',
        Logging__LogLevel__Default: 'Warning',
      },
    },
    {
      // The React app, calling the API above directly.
      command: `npm run dev -- --port ${webPort} --strictPort`,
      cwd: webappDir,
      url: webUrl,
      timeout: 120_000,
      reuseExistingServer: !isCI,
      stdout: 'ignore',
      env: {
        VITE_API_BASE_URL: `${apiUrl}/api`,
        VITE_BASE_PATH: '/',
      },
    },
  ],
})
