// =====================================================================
// 光農報名系統：寄信中繼站（Cloudflare Worker，單一檔案、不依賴任何套件）
//
// 為什麼需要它：
//   原本報名系統直接從瀏覽器用 EmailJS 寄信，金鑰與樣板 ID 都在公開的程式碼裡，
//   「寄給會員」的樣板收件人又是變數，任何人都能拿去冒用光農名義寄信給任何人。
//   現在改成：EmailJS 的 Private Key 只存在這個 Worker 的 Secret 裡，
//   報名系統要寄信時帶著 Firebase 登入憑證來問，由這裡決定能不能寄、能寄給誰。
//
// 權限規則：
//   kind = "admin-notice"（通知主辦方）：需登入且信箱驗證過；收件人寫死在 EmailJS 樣板裡
//   kind = "member"（寄給會員）：需登入
//       主辦方（Firestore admins/{uid} 存在）→ 可寄給任何人
//       一般會員 → 只能寄給自己登入的 Email
//   kind = "contact"（聯絡我們）：不需登入；收件人固定是 CONTACT_EMAIL；
//       要通過 Cloudflare Turnstile 防機器人驗證（設定了 TURNSTILE_SECRET_KEY 才會檢查）
//   kind = "game-feedback"（遊戲意見回饋）：只接受遊戲網站 game.lumifarm.org 送來；不需登入；
//       收件人固定是 CONTACT_EMAIL，主旨固定加上「【食農新日常 遊戲回饋】」；
//       一定要通過 Turnstile（沒設定 TURNSTILE_SECRET_KEY 就一律不寄）
//   kind = "preorder"（光農小舖預購）：只接受官網 www.lumifarm.org 送來；不需登入；
//       收件人固定是 CONTACT_EMAIL，主旨固定加上「【光農小舖 預購】」；買家 Email 必填（回信確認訂單用）；
//       一定要通過 Turnstile（沒設定 TURNSTILE_SECRET_KEY 就一律不寄）
//
// 每個網站只能用自己需要的類型：報名系統不能送遊戲回饋，遊戲網站也不能寄給會員或通知主辦方。
//
// 部署（Cloudflare 後台）：
//   1. Workers & Pages → Create → Create Worker → 名稱 lumifarm-mailer → Deploy
//   2. Edit code → 把這整個檔案貼上 → Deploy
//   3. Settings → Variables and Secrets → Add → Type 選 Secret
//      名稱 EMAILJS_PRIVATE_KEY，值是 EmailJS 後台 Account → General 的 Private Key
//      （Private Key 只放在這裡，不要寫進任何程式碼或傳給別人）
//   4. 同一個地方再加一個 Secret：名稱 TURNSTILE_SECRET_KEY，值是 Cloudflare 後台
//      Turnstile 小工具的「密鑰（Secret Key）」。加了之後「聯絡我們」才會開始檢查防機器人驗證。
// =====================================================================

// 允許呼叫的網站，以及各自能用的寄信類型
const ALLOWED_KINDS = {
  "https://checkin.lumifarm.org": ["admin-notice", "member", "contact"],
  "https://game.lumifarm.org": ["game-feedback"],
  "https://www.lumifarm.org": ["preorder"],
};
const FIREBASE_PROJECT_ID = "lumifarm-event-checkin";
const CONTACT_EMAIL = "info@lumifarm.org";

// 以下三個值本來就公開在報名系統的程式碼裡（js/notify.js），不是秘密
const EMAILJS_PUBLIC_KEY = "BcWO0rGunj8MWbrKk";
const EMAILJS_SERVICE_ID = "service_tyvivco";
const EMAILJS_ADMIN_TEMPLATE_ID = "template_lu5fryg";
const EMAILJS_MEMBER_TEMPLATE_ID = "template_5gxt22g";

// Turnstile 驗證通過時，Cloudflare 會回報使用者是在哪個網站、哪個表單通過的，兩個都要對
const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const TURNSTILE_EXPECT = {
  contact: { hostname: "checkin.lumifarm.org", action: "contact" },
  "game-feedback": { hostname: "game.lumifarm.org", action: "game-feedback" },
  preorder: { hostname: "www.lumifarm.org", action: "preorder" },
};
const GAME_FEEDBACK_SUBJECT = "【食農新日常 遊戲回饋】";
const PREORDER_SUBJECT = "【光農小舖 預購】";

const MAX_LINES = 200;
const MAX_TEXT = 5000; // 單一欄位最多字數，避免被塞超大內容

const JWKS_URL =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

// ---------------------------------------------------------------- 小工具

function isAllowedOrigin(origin) {
  return Object.prototype.hasOwnProperty.call(ALLOWED_KINDS, origin);
}

function corsHeaders(origin) {
  return isAllowedOrigin(origin)
    ? {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
        "Access-Control-Max-Age": "86400",
        Vary: "Origin",
      }
    : { Vary: "Origin" };
}

function json(body, status, origin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json;charset=UTF-8", ...corsHeaders(origin) },
  });
}

function escapeHtml(str) {
  return String(str ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
  );
}

// EmailJS 的 {{變數}} 會把 / & < > " ' ` = 轉成 HTML 編碼，主旨是純文字會看到編碼，
// 所以先換成外觀一樣的全形字（跟報名系統 js/notify.js 原本的 subjectSafe 相同）
const SUBJECT_CHAR_MAP = { "/": "／", "&": "＆", "<": "＜", ">": "＞", '"': "＂", "'": "＇", "`": "｀", "=": "＝" };
function subjectSafe(str) {
  return String(str ?? "").replace(/[/&<>"'`=]/g, (c) => SUBJECT_CHAR_MAP[c]);
}

function text(v, max = MAX_TEXT) {
  return String(v ?? "").slice(0, max);
}

function isEmail(v) {
  return typeof v === "string" && v.length <= 254 && /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(v);
}

function b64urlToBytes(s) {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

function b64urlToJson(s) {
  return JSON.parse(new TextDecoder().decode(b64urlToBytes(s)));
}

// ---------------------------------------------------------------- Firebase 登入憑證驗證

let jwksCache = { keys: null, expires: 0 };

async function getGoogleKeys() {
  if (jwksCache.keys && Date.now() < jwksCache.expires) return jwksCache.keys;
  const res = await fetch(JWKS_URL);
  if (!res.ok) throw new Error("無法取得 Google 公鑰");
  const { keys } = await res.json();
  const maxAge = Number((res.headers.get("cache-control") || "").match(/max-age=(\d+)/)?.[1] || 3600);
  jwksCache = { keys, expires: Date.now() + maxAge * 1000 };
  return keys;
}

// 驗證成功回傳 { uid, email, emailVerified }，失敗回傳 null
async function verifyFirebaseIdToken(token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return null;
  let header, payload;
  try {
    header = b64urlToJson(parts[0]);
    payload = b64urlToJson(parts[1]);
  } catch {
    return null;
  }
  if (header.alg !== "RS256" || !header.kid) return null;

  const jwk = (await getGoogleKeys()).find((k) => k.kid === header.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"]
  );
  const ok = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key,
    b64urlToBytes(parts[2]),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
  );
  if (!ok) return null;

  const now = Math.floor(Date.now() / 1000);
  const skew = 300;
  if (payload.aud !== FIREBASE_PROJECT_ID) return null;
  if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) return null;
  if (typeof payload.sub !== "string" || !payload.sub) return null;
  if (!(payload.exp > now)) return null;
  if (!(payload.iat <= now + skew)) return null;
  if (payload.auth_time && !(payload.auth_time <= now + skew)) return null;

  return { uid: payload.sub, email: payload.email || "", emailVerified: payload.email_verified === true };
}

// 用呼叫者自己的憑證去讀 Firestore 的 admins/{uid}：讀得到就是主辦方。
// （Firestore 規則允許登入者讀取自己的 admins 文件）
async function isAdmin(uid, idToken) {
  const url =
    `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}` +
    `/databases/(default)/documents/admins/${encodeURIComponent(uid)}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${idToken}` } });
  return res.status === 200;
}

// ---------------------------------------------------------------- Turnstile 防機器人驗證

// 用 Secret Key 向 Cloudflare 確認前端送來的驗證碼是真的、沒用過、而且是在指定網站的
// 指定表單（expect：{ hostname, action }）通過的。每個驗證碼只能用一次，5 分鐘後失效。
async function verifyTurnstile(secret, token, remoteIp, expect) {
  if (typeof token !== "string" || !token || token.length > 2048) return false;
  const form = new FormData();
  form.append("secret", secret);
  form.append("response", token);
  if (remoteIp) form.append("remoteip", remoteIp);
  try {
    const res = await fetch(TURNSTILE_VERIFY_URL, { method: "POST", body: form });
    if (!res.ok) return false;
    const data = await res.json();
    return data.success === true && data.hostname === expect.hostname && data.action === expect.action;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- EmailJS

async function sendViaEmailJS(env, templateId, templateParams) {
  const res = await fetch("https://api.emailjs.com/api/v1.0/email/send", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      service_id: EMAILJS_SERVICE_ID,
      template_id: templateId,
      user_id: EMAILJS_PUBLIC_KEY,
      accessToken: env.EMAILJS_PRIVATE_KEY,
      template_params: templateParams,
    }),
  });
  if (res.ok) return { ok: true };
  const detail = (await res.text()).slice(0, 300);
  return { ok: false, status: res.status, detail };
}

function linesToHtml(lines) {
  if (!Array.isArray(lines)) return "";
  return lines.slice(0, MAX_LINES).map((l) => escapeHtml(text(l))).join("<br>");
}

// ---------------------------------------------------------------- 主程式

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";

    if (request.method === "OPTIONS") {
      return new Response(null, { status: isAllowedOrigin(origin) ? 204 : 403, headers: corsHeaders(origin) });
    }
    if (request.method !== "POST" || new URL(request.url).pathname !== "/send") {
      return json({ ok: false, error: "not_found" }, 404, origin);
    }
    // 瀏覽器一定會帶 Origin；不是光農網站來的一律拒絕（真正的把關還是下面的登入與防機器人驗證）
    if (!isAllowedOrigin(origin)) {
      return json({ ok: false, error: "forbidden_origin" }, 403, origin);
    }
    if (!env.EMAILJS_PRIVATE_KEY) {
      return json({ ok: false, error: "server_not_configured" }, 500, origin);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ ok: false, error: "bad_json" }, 400, origin);
    }
    if (!body || !ALLOWED_KINDS[origin].includes(body.kind)) {
      return json({ ok: false, error: "bad_kind" }, 400, origin);
    }

    // 登入憑證（contact 以外都需要）
    const idToken = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const user = idToken ? await verifyFirebaseIdToken(idToken).catch(() => null) : null;

    let templateId, params;

    if (body.kind === "admin-notice") {
      if (!user) return json({ ok: false, error: "login_required" }, 401, origin);
      // 開放 Email 註冊後，任何信箱都能建立帳號；沒驗證過的不能寄，避免被拿來灌信、用光額度
      if (!user.emailVerified) return json({ ok: false, error: "email_not_verified" }, 403, origin);
      templateId = EMAILJS_ADMIN_TEMPLATE_ID;
      params = {
        notice_type: subjectSafe(text(body.notice_type, 100)),
        event_title: subjectSafe(text(body.event_title, 200) || "（未命名活動）"),
        // 會員姓名與 Email 以登入憑證為準，不信任前端送來的值
        member_name: text(body.member_name, 100),
        member_email: user.email,
        detail: text(body.detail),
        time: new Date().toLocaleString("zh-TW", { timeZone: "Asia/Taipei" }),
      };
    } else if (body.kind === "member") {
      if (!user) return json({ ok: false, error: "login_required" }, 401, origin);
      const to = String(body.to_email || "").trim();
      if (!isEmail(to)) return json({ ok: false, error: "bad_recipient" }, 400, origin);

      const admin = await isAdmin(user.uid, idToken);
      const toSelf = user.emailVerified && to.toLowerCase() === user.email.toLowerCase();
      if (!admin && !toSelf) {
        return json({ ok: false, error: "recipient_not_allowed" }, 403, origin);
      }
      templateId = EMAILJS_MEMBER_TEMPLATE_ID;
      params = {
        to_email: to,
        to_name: text(body.to_name, 100),
        subject: subjectSafe(text(body.subject, 200)),
        message_html: linesToHtml(body.lines),
        reply_to: CONTACT_EMAIL,
      };
    } else if (body.kind === "contact") {
      // 還沒設定 TURNSTILE_SECRET_KEY 時先不檢查（讓前端、Worker 可以任意順序上線）；
      // 設定後沒通過驗證就不寄
      if (env.TURNSTILE_SECRET_KEY) {
        const passed = await verifyTurnstile(
          env.TURNSTILE_SECRET_KEY,
          body.turnstile_token,
          request.headers.get("CF-Connecting-IP"),
          TURNSTILE_EXPECT.contact
        );
        if (!passed) return json({ ok: false, error: "bot_check_failed" }, 403, origin);
      }
      const replyTo = String(body.reply_to || "").trim();
      if (!isEmail(replyTo)) return json({ ok: false, error: "bad_reply_to" }, 400, origin);
      templateId = EMAILJS_MEMBER_TEMPLATE_ID;
      params = {
        to_email: CONTACT_EMAIL, // 收件人固定，不接受前端指定
        to_name: "光農合作社群",
        subject: subjectSafe(text(body.subject, 200)),
        message_html: linesToHtml(body.lines),
        reply_to: replyTo,
      };
    } else if (body.kind === "game-feedback") {
      // 遊戲網站是公開的、不用登入，所以一定要通過防機器人驗證，沒設定 Secret 就不寄
      if (!env.TURNSTILE_SECRET_KEY) return json({ ok: false, error: "server_not_configured" }, 500, origin);
      const passed = await verifyTurnstile(
        env.TURNSTILE_SECRET_KEY,
        body.turnstile_token,
        request.headers.get("CF-Connecting-IP"),
        TURNSTILE_EXPECT["game-feedback"]
      );
      if (!passed) return json({ ok: false, error: "bot_check_failed" }, 403, origin);
      // Email 是選填：有留而且格式正確，回信才寄給對方，否則回到光農自己的信箱
      const replyTo = String(body.reply_to || "").trim();
      templateId = EMAILJS_MEMBER_TEMPLATE_ID;
      params = {
        to_email: CONTACT_EMAIL, // 收件人固定，不接受前端指定
        to_name: "光農合作社群",
        subject: subjectSafe(GAME_FEEDBACK_SUBJECT + text(body.subject, 100)),
        message_html: linesToHtml(body.lines),
        reply_to: isEmail(replyTo) ? replyTo : CONTACT_EMAIL,
      };
    } else if (body.kind === "preorder") {
      // 官網是公開的、不用登入，所以一定要通過防機器人驗證，沒設定 Secret 就不寄
      if (!env.TURNSTILE_SECRET_KEY) return json({ ok: false, error: "server_not_configured" }, 500, origin);
      const passed = await verifyTurnstile(
        env.TURNSTILE_SECRET_KEY,
        body.turnstile_token,
        request.headers.get("CF-Connecting-IP"),
        TURNSTILE_EXPECT.preorder
      );
      if (!passed) return json({ ok: false, error: "bot_check_failed" }, 403, origin);
      // 要回信確認訂單，所以 Email 必填
      const replyTo = String(body.reply_to || "").trim();
      if (!isEmail(replyTo)) return json({ ok: false, error: "bad_reply_to" }, 400, origin);
      templateId = EMAILJS_MEMBER_TEMPLATE_ID;
      params = {
        to_email: CONTACT_EMAIL, // 收件人固定，不接受前端指定
        to_name: "光農合作社群",
        subject: subjectSafe(PREORDER_SUBJECT + text(body.subject, 100)),
        message_html: linesToHtml(body.lines),
        reply_to: replyTo,
      };
    } else {
      return json({ ok: false, error: "bad_kind" }, 400, origin);
    }

    const result = await sendViaEmailJS(env, templateId, params);
    if (!result.ok) {
      console.warn("EmailJS error", result.status, result.detail);
      return json({ ok: false, error: "send_failed", status: result.status, detail: result.detail }, 502, origin);
    }
    return json({ ok: true }, 200, origin);
  },
};
