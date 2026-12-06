# 光農報名系統（checkin.lumifarm.org）

回覆一律使用**繁體中文**（包含工作中途的進度說明）。

- 架構、資料結構、寄信、資安設計都寫在 `README.md`，動手前先讀相關章節。
- 這個系統存有會員的身分證字號（投保用）。改程式時：
  - 使用者能輸入的文字（姓名、備註、留言、同行孩童姓名等）一律用 `textContent` 或 `js/escape.js` 的 `escapeHtml`，不可直接拼進 `innerHTML`。主辦方填的活動標題、內容、講師、地點、報名問題、標籤名稱也一樣要跳脫，海報網址用 `safeImageUrl`；下拉選單用 `admin-view.js` 的 `setSelectOptions()`。
  - 不要從外部 CDN 載入新的程式；需要函式庫就放進 `vendor/`（見 README「樣式與外部函式庫」）。
  - 寄信一律走 `js/notify.js` → 寄信中繼站 Worker（`worker/mailer.js`），不要在前端直接呼叫 EmailJS。
- **新增或修改 Tailwind class 後要重新產生 `css/tailwind.css`**（指令在 README）。
- 改了 `css/`、`vendor/` 或 `index.html` 的外部資源，`sw.js` 的 `VERSION` 要加一版。
- `index.html` 有 CSP（meta）。新增外部 API／iframe／腳本來源時要同步加進 CSP，不要加 `'unsafe-inline'` 到 `script-src`。
- 推到 `main` 就會由 Cloudflare Pages（專案 `lumifarm-event-checkin`）上線（約 1 分鐘）。回應標頭在 `_headers`。驗證正式站用背景指令輪詢，不要用 sleep。
