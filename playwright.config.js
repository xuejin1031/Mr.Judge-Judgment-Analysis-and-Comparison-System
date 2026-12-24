const { defineConfig } = require("@playwright/test");

const baseURL = process.env.TEST_BASE_URL || "http://127.0.0.1:39123";
module.exports = defineConfig({
  testDir: "tests",
  use: { baseURL, browserName: "chromium" },
  webServer: process.env.TEST_BASE_URL ? undefined : {
    command: "cargo run --locked",
    env: { USE_MOCK: "true", PORT: "39123" },
    url: baseURL,
    timeout: 300000,
  },
});
