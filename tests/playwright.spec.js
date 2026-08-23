const { test, expect } = require('@playwright/test');

// 要求：先啟動靜態前端伺服器（python -m http.server 8000 --directory pages）
// 並啟動後端：USE_MOCK=true node backend/server.js

test('分析文字流程：填寫文字並生成分析', async ({ page }) => {
  await page.goto('http://localhost:8000/index.html');
  await page.waitForSelector('#caseDetails');

  const sampleText = '這是一段測試判決書文字，用於自動化測試。';
  await page.fill('#caseDetails', sampleText);

  // 點擊左側的生成分析按鈕
  await page.click('.left-section .analyze-button');

  // 等待導向到結果頁（index.html 的程式會導向 result-1.html）
  await page.waitForURL(/result-1.html/, { timeout: 10000 });

  // 簡單檢查：結果頁應該包含儲存在 sessionStorage 的分析結果
  const geminiText = await page.evaluate(() => sessionStorage.getItem('geminiText'));
  expect(geminiText).not.toBeNull();
});
