// Cloudflare Turnstile 防機器人驗證（目前只用在「聯絡我們」）。
//
// 大部分真人不用做任何事就會自動通過，可疑的才會要求點一下。通過後會拿到一組
// 一次性的驗證碼，跟留言一起送到寄信中繼站（Worker），Worker 再用 Secret Key 向
// Cloudflare 確認是真的才寄信。所以就算有人直接呼叫 Worker，沒有驗證碼也寄不出去。
//
// 只有打開「聯絡我們」頁面時才載入 Cloudflare 的程式，其他頁面不受影響。

// Cloudflare 後台 Turnstile 小工具的「網站金鑰（Site Key）」，本來就是公開的，不是秘密。
// 留空就不顯示驗證（Worker 那邊有設定 Secret 的話，留言會送不出去）。
export const TURNSTILE_SITE_KEY = "0x4AAAAAAGhPPXta19kEXTtB";

const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=__lumifarmTurnstileReady";
const LOAD_TIMEOUT_MS = 15000;

let loadingPromise = null;

function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (loadingPromise) return loadingPromise;
  loadingPromise = new Promise((resolve, reject) => {
    const timer = setTimeout(() => fail(new Error("timeout")), LOAD_TIMEOUT_MS);
    function fail(err) {
      clearTimeout(timer);
      loadingPromise = null; // 下次打開頁面可以再試一次
      reject(err);
    }
    window.__lumifarmTurnstileReady = () => {
      clearTimeout(timer);
      resolve(window.turnstile);
    };
    const s = document.createElement("script");
    s.src = SCRIPT_URL;
    s.async = true;
    s.onerror = () => {
      s.remove();
      fail(new Error("load_failed"));
    };
    document.head.appendChild(s);
  });
  return loadingPromise;
}

// 在 container 裡放一個驗證框。回傳 { getToken, reset, remove }；
// 沒設定 Site Key 時回傳 null（代表不需要驗證）。
// onLoadError：Cloudflare 的程式載入失敗（例如被擋廣告外掛擋掉、網路不通）時呼叫
export function mountTurnstile(container, { action, onLoadError = () => {} } = {}) {
  if (!TURNSTILE_SITE_KEY) return null;

  let widgetId = null;
  let removed = false;

  loadTurnstile()
    .then((turnstile) => {
      if (removed || !container.isConnected) return;
      widgetId = turnstile.render(container, {
        sitekey: TURNSTILE_SITE_KEY,
        action,
        language: "zh-tw",
        theme: "light",
      });
    })
    .catch(() => {
      if (!removed) onLoadError();
    });

  return {
    getToken() {
      if (widgetId === null || !window.turnstile) return "";
      return window.turnstile.getResponse(widgetId) || "";
    },
    // 驗證碼只能用一次：每次送出後（不論成功失敗）都要重新驗證
    reset() {
      if (widgetId !== null && window.turnstile) window.turnstile.reset(widgetId);
    },
    remove() {
      removed = true;
      if (widgetId !== null && window.turnstile) window.turnstile.remove(widgetId);
      widgetId = null;
    },
  };
}
