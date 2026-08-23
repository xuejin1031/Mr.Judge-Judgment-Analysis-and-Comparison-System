# Judgement Analysis

Judgement Analysis 是一個以判決書分析為核心的前端網站專案，提供單篇分析、雙文比較、法條查詢、帳號管理與歷史紀錄等功能，並透過 `backend/server.js` 提供登入、註冊與資料查詢 API。

## 專案結構

```text
.
|- assets/
|  |- images/               # UI 圖示與插圖
|  |- videos/               # 頁面背景影片
|- backend/
|  |- server.js             # Express API
|- css/                     # 頁面樣式
|- images/                  # 網站共用圖片
|- js/
|  |- auth-modal.js         # 登入 / 註冊 modal 動畫
|  |- auth-client.js        # 前端登入與註冊流程
|  |- legacy/               # 舊版腳本
|  |- webflow.js
|- pages/                   # HTML 頁面
|- style/                   # 額外樣式資源
|- uploads/                 # 上傳檔案暫存
```

## 頁面說明

- `pages/homepage.html`：平台首頁
- `pages/indexhome.html`：功能選擇頁
- `pages/index.html`：單篇判決書分析
- `pages/dualindex.html`：雙文分析模式選擇
- `pages/dualindex-dualtext.html`：雙文本分析
- `pages/dualindex-dualpdf.html`：雙 PDF 分析
- `pages/dualindex-text+pdf.html`：文本與 PDF 對照分析
- `pages/law-libary.html`：法條資料庫
- `pages/accountSetting.html`：帳號設定
- `pages/historicalRecord.html`：歷史紀錄
- `pages/result-1.html`、`pages/result-2.html`、`pages/result-3.html`：分析結果頁

## 使用方式

1. 安裝依賴

```bash
npm install
```

2. 依照 `.env.example` 建立 `.env`

3. 啟動專案

```bash
npm start
```

4. 由 `pages/homepage.html` 進入網站

## 檢查

- 檢查 `backend/server.js` 語法：

```bash
npm run check:server
```

## 開發備註

- 盡量將重複的 inline script 收斂為共用 JS。
- 與 Gemini API 互動時，建議將提示詞集中管理，避免散落在多個 HTML 中。
- 如果頁面出現中文亂碼，請確認檔案以 UTF-8 編碼儲存。
