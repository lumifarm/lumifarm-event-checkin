# 寄信中繼站（Cloudflare Worker）

報名系統所有寄信，以及遊戲網站 game.lumifarm.org 的意見回饋，都經過這個 Worker。每個網站只能用自己需要的寄信類型（寫在 `mailer.js` 的 `ALLOWED_KINDS`）。設計說明見根目錄 `README.md` 的「寄信（EmailJS + 寄信中繼站 Worker）」一節。

## 部署／更新

1. Cloudflare 後台 → **Workers & Pages** → `lumifarm-mailer` → **Edit code**
2. 把 `mailer.js` 整個貼上 → **Deploy**
3. 第一次建立時：**Settings → Variables and Secrets → Add**，Type 選 **Secret**，
   名稱 `EMAILJS_PRIVATE_KEY`，值是 EmailJS 後台 Account → General 的 Private Key。
   Private Key 只放在這裡，不要寫進任何程式碼。
4. 「聯絡我們」防機器人驗證：同一個地方再加一個 Secret，名稱 `TURNSTILE_SECRET_KEY`，
   值是 Cloudflare 後台 **Turnstile** 小工具的密鑰（Secret Key）。
   沒設定時 Worker 不檢查驗證（過渡用）；設定後沒通過驗證的留言一律不寄。
   遊戲意見回饋則一定要有這個 Secret，沒設定就不寄。
5. Turnstile 小工具的「主機名稱」要同時有 `checkin.lumifarm.org` 和 `game.lumifarm.org`（兩個網站共用同一組網站金鑰）。

## 本機測試權限規則

不會真的寄信（Google 公鑰、Firestore、EmailJS 都用假資料代替）：

```bash
cd worker
node mailer.test.js
```
