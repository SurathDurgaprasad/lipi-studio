// @ts-check
const { defineConfig } = require("@playwright/test");
const path = require("path");

const PORT = 8799;
const python = process.platform === "win32"
  ? path.join(__dirname, ".venv", "Scripts", "python.exe")
  : path.join(__dirname, ".venv", "bin", "python");

module.exports = defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: `http://127.0.0.1:${PORT}`, browserName: "chromium", headless: true, acceptDownloads: true },
  webServer: {
    command: `"${python}" e2e/serve_e2e.py ${PORT}`,
    url: `http://127.0.0.1:${PORT}/api/health`,
    reuseExistingServer: false,
    env: { ANTHROPIC_API_KEY: "" },
    timeout: 30_000,
  },
});
