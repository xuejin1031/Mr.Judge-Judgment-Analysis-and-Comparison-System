# Judgement Analysis 判決書分析系統

Rust 後端使用 Axum、Tokio 和 SQLx，提供分析、判決與法條查詢、帳號和歷史紀錄 API，並直接提供原有的 HTML、CSS 與 JavaScript 網頁。PDF 文字擷取仍在瀏覽器執行。

## 本機啟動

安裝 Rust stable 與 Cargo，在專案根目錄執行下列指令。首次編譯會下載套件。

```sh
cargo run --locked
```

開啟 [首頁](http://localhost:3000/)，或直接進入[單篇分析](http://localhost:3000/pages/index.html)、[雙文比較](http://localhost:3000/pages/dualindex.html)、[法條資料庫](http://localhost:3000/pages/law-libary.html)。按 Ctrl+C 停止服務。執行網站無須 Node.js，已有 npm 的環境也可使用 `npm start`。

- 預設只監聽本機 `127.0.0.1`。可在根目錄的 `.env` 設定 `PORT`，網頁會沿用目前的連接埠。請透過 Rust 服務開啟頁面。
- 未設定 `USE_MOCK` 時預設使用 `true`。模擬模式下請先按「Sign up」註冊，再按「Login」登入。系統會驗證密碼，帳號、頭像和歷史紀錄只存於記憶體，重啟服務後就會清空。判決查詢與分析仍使用固定範例，不會呼叫 Gemini 或寄信。
- 網頁上的 PDF.js、jQuery 和部分樣式使用外部 CDN，相關功能需要連網。背景影片放在 `assets/videos/`，未包含在 Git 版本中。

## 使用既有資料庫與 Gemini

1. 已有 `.env` 可直接修改。新環境可複製 `.env.example` 為 `.env`。系統環境變數優先於檔案設定。
2. 設定 `DB_HOST`、`DB_PORT`、`DB_USER`、`DB_PASSWORD`、`DB_NAME` 與 `DB_CONNECTION_LIMIT`。所有查詢都使用 `DB_NAME` 指定的同一個 MySQL 資料庫。若原資料在 `判決書分析比對系統_db`，請將 `DB_NAME` 指向它。
3. 在新資料庫可執行 [backend/schema.sql](backend/schema.sql) 建立空表，再匯入判決與法條資料。系統不會自動建表或改動既有結構。舊資料庫請確認 `Accounts.PASSWORD` 能容納 Argon2id 字串，建議使用 `VARCHAR(255)`，並確認 `EMAIL` 有唯一索引。舊明文密碼可登入，使用者改密碼後才會改存雜湊。新註冊帳號直接使用雜湊。
4. 設定 `GEMINI_API_KEY` 和該帳號可用的 `GEMINI_MODEL`。API 會呼叫 `GEMINI_API_URL/v1/models/{模型名稱}:generateContent`。正式模式會把分析文字傳送至設定的 Gemini 服務。
5. 如需 Gmail 登入通知，填入 `MAIL_USER` 和 `MAIL_PASS`，可另設 `MAIL_FROM`。未設定時會略過寄信。
6. 設定 `USE_MOCK=false` 並重新啟動。若有獨立 API 用戶端，可將 `CORS_ORIGIN` 設定為確切來源，含通訊協定與連接埠。

## API 與登入狀態

| 功能 | 路由 |
| --- | --- |
| Gemini 分析 | POST `/gemini` |
| 判決與法官統計 | GET `/getCases`、`/getJudgeResults` |
| 進階查詢 | POST `/searchCases`、`/searchLaws` |
| 登入狀態 | GET `/session` |
| 帳號 | POST `/register`、`/login`、`/logout`、`/loginNotification` |
| 個人設定 | POST `/updateName`、`/verifyPassword`、`/updatePassword`、`/uploadProfilePic` |
| 歷史紀錄 | POST `/save-history`、`/historicalRecord` |

兩種模式登入後，瀏覽器都會保留 HttpOnly Cookie。登入狀態存於伺服器記憶體，8 小時後或伺服器重啟時失效。操作個人設定、歷史紀錄或登入通知時，必須同時提供 Cookie 和符合登入帳號的 `userId`。更新密碼時需送出 `currentPassword` 與 `newPassword`。頭像使用 multipart 欄位 `profile-pic` 與 `userId`，正式模式轉為 Base64 存入 MySQL。每次請求上限為 8 MiB。

## 測試

```sh
cargo fmt --check
cargo clippy --locked --all-targets -- -D warnings
cargo test --locked
```

Rust 測試使用範例資料及本機模擬的 Gemini 服務，不需要 MySQL、金鑰或信箱。

瀏覽器測試另需 Node.js 和 npm，會自動在本機連接埠 39123 啟動模擬服務，驗證單篇分析、雙文比較、帳號操作、手機登入視窗及法條查詢。

```sh
npm ci
npx playwright install chromium
npm run test:playwright
```
