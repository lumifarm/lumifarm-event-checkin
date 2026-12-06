// Cloudflare Web Analytics：不用 Cookie、不記錄個別訪客，只算總瀏覽量和從哪個網站連過來
// （例如有多少人從食農新日常遊戲點進活動列表）。
//
// 報名系統存有身分證字號，所以刻意收得很窄：
// - 只在「一打開就是公開頁面」（活動列表、活動頁、常見問題、聯絡我們）時才載入；
//   一打開就是主辦專區、報到、我的票券、個人資料等頁面時完全不載入。
// - spa 設為 false：只記錄第一次打開的那一頁，之後在站內切換畫面不再回報。
// - 公開頁面的網址只有活動代碼，沒有個資；統計程式也不讀表單內容。
// - 只在正式網域載入，本機測試不載入。
//
// TOKEN 是公開的網站代碼（會出現在網頁原始碼），不是密鑰。留空就完全不載入。
// 和官網、遊戲共用 Cloudflare 後台的 lumifarm.org 統計，後台可以用「網站／主機名稱」篩選。
//
// Cloudflare 對 lumifarm.org 整個網域開了「自動加入統計程式」，搬到 Cloudflare Pages 後
// 會把統計程式塞進每一頁（包括主辦專區）。_headers 的 Cache-Control: no-transform 就是要
// 擋掉自動加入，只留這支程式決定什麼時候載入。
const CF_ANALYTICS_TOKEN = "45f609750cf54e33b8e2a731fe363ca1";

const PUBLIC_ROUTES = ["", "/", "/events", "/event", "/faq", "/contact"];

export function initAnalytics() {
  if (!CF_ANALYTICS_TOKEN) return;
  if (location.hostname !== "checkin.lumifarm.org") return;
  if (location.pathname !== "/" && location.pathname !== "/index.html") return;
  const route = location.hash.replace(/^#/, "").split("?")[0];
  if (!PUBLIC_ROUTES.includes(route)) return;

  const s = document.createElement("script");
  s.defer = true;
  s.src = "https://static.cloudflareinsights.com/beacon.min.js";
  // 設定照抄 Cloudflare 自動加入時用的（含 version）：beacon.min.js 看到 version 才會回報到
  // 自己網站的 /cdn-cgi/rum；沒有 version 會送到 cloudflareinsights.com，被 Cloudflare 以 CORS 拒收。
  s.dataset.cfBeacon = JSON.stringify({ version: "2024.11.0", token: CF_ANALYTICS_TOKEN, r: 1, spa: false });
  document.head.appendChild(s);
}
