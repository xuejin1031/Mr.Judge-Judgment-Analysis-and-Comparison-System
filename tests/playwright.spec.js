const { test, expect } = require("@playwright/test");

test.beforeEach(async ({ page, baseURL }) => {
  // Keep the text workflow independent of third-party CDNs.
  await page.route("**/*", route =>
    new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort()
  );
});

test("單篇文字分析與相關案件", async ({ page }) => {
  await page.goto("/pages/index.html");
  await page.fill("#caseDetails", "這是一段測試判決書文字。");
  await page.click(".left-section .analyze-button");
  await expect(page).toHaveURL(/result-1\.html/);
  await expect(page.locator("#geminiText")).toContainText("MOCK 分析結果");
  await expect(page.locator("#caseList .case-item").first()).toContainText("王大明");
});

test("雙文比較", async ({ page }) => {
  await page.goto("/pages/dualindex-dualtext.html");
  await page.fill("#caseDetails1", "第一份判決書");
  await page.fill("#caseDetails2", "第二份判決書");
  await page.click(".analyze-button");
  await expect(page).toHaveURL(/result-2\.html/);
  await expect(page.locator("#geminiText")).toContainText("MOCK 分析結果");
});

async function signIn(page, email, password) {
  await page.fill('#loginForm [name="email"]', email);
  await page.fill('#loginForm [name="password"]', password);
  const response = page.waitForResponse(r => r.url().endsWith("/login"));
  await page.click('#loginForm button[type="submit"]');
  return (await response).status();
}

test("帳號註冊、錯誤密碼、修改資料、歷史、切換與登出", async ({ page }) => {
  test.setTimeout(60000);
  const email = `test-${Date.now()}@example.org`;
  const dialogs = [];
  page.on("dialog", dialog => {
    dialogs.push(dialog.message());
    dialog.accept();
  });
  await page.goto("/pages/index.html");
  await expect(page.locator("#user-info")).toBeHidden();
  await page.click("#signup-button");
  await page.fill('#registerForm [name="username"]', "測試者");
  await page.fill('#registerForm [name="email"]', email);
  await page.fill('#registerForm [name="password"]', "test-password");
  await page.click('#registerForm button[type="submit"]');
  await expect(page.locator("#loginForm")).toBeVisible();
  expect(dialogs[0]).toContain("註冊成功");
  expect(await signIn(page, email, "incorrect")).toBe(401);
  await expect(page.locator("#loginForm")).toBeVisible();
  expect(await signIn(page, email, "test-password")).toBe(200);
  await expect(page.locator("#user-name")).toHaveText("測試者");
  await page.click("#user-avatar");
  await page.click("#accountSettingButton");
  await expect(page.locator("#name")).toHaveValue("測試者");
  await page.click("#name-button");
  await page.fill("#new-name", "新名稱");
  await page.click("#confirm-name");
  await expect(page.locator("#name")).toHaveValue("新名稱");
  await page.setInputFiles("#profile-pic", "images/profile.png");
  await expect(page.locator("#upload-status")).toHaveText("已更新個人照片");
  await page.reload();
  await expect(page.locator("#profile-pic-preview")).toHaveAttribute("src", /^data:image\/png;base64,/);
  await page.click("#change-password");
  await page.fill("#current-password", "bad");
  await page.click("#confirm-password");
  await expect(page.locator("#password-error")).toBeVisible();
  await page.fill("#current-password", "test-password");
  await page.click("#confirm-password");
  await page.fill("#new-password", "new-test-password");
  await page.click("#confirm-password");
  await expect(page.locator("#change-password-modal")).toBeHidden();
  const session = await (await page.request.get("/session")).json();
  const data = {userId: session.id, fullPdfText: "測試判決", geminiText: "測試摘要"};
  expect((await page.request.post("/save-history", {data})).ok()).toBeTruthy();
  await page.click("#view-history");
  await expect(page.locator("#result")).toContainText("測試摘要");
  await page.click("#user-avatar");
  await page.click("#switchAccountButton");
  expect(await signIn(page, email, "test-password")).toBe(401);
  expect(await signIn(page, email, "new-test-password")).toBe(200);
  await expect(page.locator("#loginForm")).toBeHidden();
  await expect(page.locator("#user-name")).toHaveText("新名稱");
  const secondEmail = email.replace("test-", "second-");
  const registered = await page.request.post("/register", {
    data: { username: "第二位", email: secondEmail, password: "second-password" }
  });
  expect(registered.ok()).toBeTruthy();
  await page.click("#user-avatar");
  await page.click("#switchAccountButton");
  expect(await signIn(page, secondEmail, "second-password")).toBe(200);
  await expect(page.locator("#user-name")).toHaveText("第二位");
  await expect(page.locator("#result")).not.toContainText("測試摘要");
  expect((await page.request.post("/historicalRecord", {data})).status()).toBe(401);
  await page.click("#user-avatar");
  await page.click("#logout-button");
  await expect(page).toHaveURL(/homepage\.html/);
  await expect(page.locator("#login-button")).toBeVisible();
  expect((await page.request.post("/historicalRecord", {data})).status()).toBe(401);
});

test("失效的登入標記不能開啟個人設定", async ({page}) => {
  await page.addInitScript(() => {
    localStorage.setItem("isLoggedIn", "true");
    localStorage.setItem("userId", "1");
  });
  await page.goto("/pages/accountSetting.html");
  await expect(page).toHaveURL(/homepage\.html/);
  await expect(page.locator("#user-info")).toBeHidden();
});

test("手機首頁可開啟、切換與關閉登入視窗", async ({page}) => {
  await page.setViewportSize({width: 375, height: 667});
  await page.goto("/");
  await page.click("#login-button");
  await expect(page.locator("#loginForm button")).toBeInViewport();
  await page.click(".set-acc");
  await expect(page.locator("#registerForm button")).toBeInViewport();
  await page.click(".close-button2");
  await expect(page.locator(".animation")).toBeHidden();
});

test("查詢法條", async ({ page }) => {
  await page.goto("/pages/law-libary.html");
  await page.click("#law-search-btn");
  await page.fill("#law-search-input", "民法");
  await page.click('[onclick="submitLawSearch()"]');
  await expect(page.locator(".first-result")).toContainText("民法第xxx條");
});
