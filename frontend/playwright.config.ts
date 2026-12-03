import { randomUUID } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";

const databaseUrl = process.env.E2E_DATABASE_URL;
if (!databaseUrl) {
  throw new Error("E2E_DATABASE_URL wajib diisi (database khusus berakhiran _e2e).");
}
// Kata sandi akun uji dibuat per run; worker mewarisi nilai yang sama lewat env.
process.env.E2E_PASSWORD ??= randomUUID();

const apiUrl = "http://localhost:3100";
const webUrl = "http://localhost:3101";

export default defineConfig({
  testDir: "./e2e",
  // Satu alur berurutan pada satu database; retry akan menutupi masalah dan merusak fixture.
  workers: 1,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: webUrl,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  // Keduanya memakai hasil build; jalankan build backend dan frontend lebih dulu.
  webServer: [
    {
      command: "npx tsx backend/test/e2e/reset-db.ts && node backend/dist/server.js",
      cwd: "..",
      url: `${apiUrl}/ready`,
      env: { DATABASE_URL: databaseUrl, E2E_DATABASE_URL: databaseUrl, PORT: "3100" },
      reuseExistingServer: false,
    },
    {
      command: "npm run start -- -p 3101",
      url: `${webUrl}/login`,
      env: { FLOWOPS_API_BASE_URL: apiUrl },
      reuseExistingServer: false,
    },
  ],
});
