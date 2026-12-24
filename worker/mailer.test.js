const { default: worker } = await import("./mailer.js");
const P = "lumifarm-event-checkin", ORIGIN = "https://checkin.lumifarm.org";
const kp = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1,0,1]), hash: "SHA-256" }, true, ["sign","verify"]);
const other = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1,0,1]), hash: "SHA-256" }, true, ["sign","verify"]);
const jwk = { ...(await crypto.subtle.exportKey("jwk", kp.publicKey)), kid: "k1", alg: "RS256", use: "sig" };
const b64u = (b) => Buffer.from(b).toString("base64url");
async function token(claims, key = kp.privateKey, kid = "k1") {
  const now = Math.floor(Date.now()/1000);
  const h = b64u(JSON.stringify({ alg: "RS256", kid, typ: "JWT" }));
  const p = b64u(JSON.stringify({ aud: P, iss: `https://securetoken.google.com/${P}`, sub: "uidMember", iat: now, exp: now+3600, auth_time: now, email: "member@gmail.com", email_verified: true, ...claims }));
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${h}.${p}`));
  return `${h}.${p}.${b64u(sig)}`;
}
let sent = [], verifyCalls = [];
// 假的 Turnstile：token "good" 通過；"wrong-host"/"wrong-action" 通過但網站或表單不對；其他都失敗
const tsReply = { good: { success: true, hostname: "checkin.lumifarm.org", action: "contact" },
  "wrong-host": { success: true, hostname: "evil.example", action: "contact" },
  "wrong-action": { success: true, hostname: "checkin.lumifarm.org", action: "login" } };
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  if (url.includes("securetoken@system")) return new Response(JSON.stringify({ keys: [jwk] }), { headers: { "cache-control": "max-age=600" } });
  if (url.includes("/documents/admins/")) return new Response("{}", { status: url.endsWith("/uidAdmin") ? 200 : 404 });
  if (url.includes("challenges.cloudflare.com/turnstile/v0/siteverify")) {
    const f = init.body; verifyCalls.push({ secret: f.get("secret"), response: f.get("response"), remoteip: f.get("remoteip") });
    return new Response(JSON.stringify(tsReply[f.get("response")] || { success: false, "error-codes": ["invalid-input-response"] }));
  }
  if (url.includes("api.emailjs.com")) { sent.push(JSON.parse(init.body)); return new Response("OK", { status: 200 }); }
  throw new Error("unexpected fetch " + url);
};
const env = { EMAILJS_PRIVATE_KEY: "test-private-key" };
async function call({ method = "POST", origin = ORIGIN, tok, body, envOverride, ip }) {
  sent = []; verifyCalls = [];
  const headers = { "content-type": "application/json" };
  if (origin) headers.Origin = origin;
  if (tok) headers.Authorization = `Bearer ${tok}`;
  if (ip) headers["CF-Connecting-IP"] = ip;
  const r = await worker.fetch(new Request("https://mailer.example/send", { method, headers, body: method === "POST" ? JSON.stringify(body) : undefined }), envOverride || env);
  return { status: r.status, body: await r.text().then(t => t ? JSON.parse(t) : null), sent: sent[0], acao: r.headers.get("Access-Control-Allow-Origin") };
}
const member = await token({});
const admin = await token({ sub: "uidAdmin", email: "admin@gmail.com" });
const results = [];
const check = (name, cond, extra = "") => results.push(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? "  " + extra : ""}`);
let r;
r = await call({ method: "OPTIONS" }); check("OPTIONS 允許的來源 → 204 + CORS", r.status === 204 && r.acao === ORIGIN);
r = await call({ method: "OPTIONS", origin: "https://evil.example" }); check("OPTIONS 其他來源 → 403、無 CORS", r.status === 403 && !r.acao);
r = await call({ origin: "https://evil.example", tok: admin, body: { kind: "member", to_email: "x@y.z", lines: ["a"] } }); check("其他網站來源（即使帶主辦方憑證）→ 403", r.status === 403 && !r.sent);
r = await call({ body: { kind: "member", to_email: "victim@gmail.com", lines: ["a"] } }); check("寄給會員：未登入 → 401", r.status === 401 && !r.sent);
r = await call({ tok: member, body: { kind: "member", to_email: "Member@Gmail.com", subject: "報名成功", lines: ["<b>hi</b>"] } });
check("一般會員寄給自己 → 200", r.status === 200 && r.sent?.template_params.to_email === "Member@Gmail.com");
check("  使用 Private Key 呼叫 EmailJS", r.sent?.accessToken === "test-private-key");
check("  內文 HTML 被跳脫", r.sent?.template_params.message_html === "&lt;b&gt;hi&lt;/b&gt;", r.sent?.template_params.message_html);
check("  reply_to 固定為主辦方信箱", r.sent?.template_params.reply_to === "info@lumifarm.org");
r = await call({ tok: member, body: { kind: "member", to_email: "victim@gmail.com", lines: ["請匯款到…"] } }); check("一般會員寄給別人 → 403", r.status === 403 && !r.sent);
r = await call({ tok: await token({ email_verified: false }), body: { kind: "member", to_email: "member@gmail.com", lines: ["a"] } }); check("Email 未驗證的會員寄給自己 → 403", r.status === 403 && !r.sent);
r = await call({ tok: admin, body: { kind: "member", to_email: "anyone@gmail.com", lines: ["行前通知"] } }); check("主辦方寄給任何會員 → 200", r.status === 200 && r.sent?.template_params.to_email === "anyone@gmail.com");
r = await call({ tok: await token({ sub: "uidAdmin" }, other.privateKey), body: { kind: "member", to_email: "victim@gmail.com", lines: ["a"] } }); check("偽造簽章的憑證 → 401", r.status === 401 && !r.sent);
r = await call({ tok: await token({ exp: Math.floor(Date.now()/1000) - 10 }), body: { kind: "member", to_email: "member@gmail.com", lines: ["a"] } }); check("過期憑證 → 401", r.status === 401);
r = await call({ tok: await token({ aud: "other-project" }), body: { kind: "member", to_email: "member@gmail.com", lines: ["a"] } }); check("其他 Firebase 專案的憑證 → 401", r.status === 401);
r = await call({ tok: await token({}, kp.privateKey, "unknown-kid"), body: { kind: "member", to_email: "member@gmail.com", lines: ["a"] } }); check("未知金鑰 ID → 401", r.status === 401);
r = await call({ body: { kind: "contact", to_email: "victim@gmail.com", reply_to: "visitor@example.com", subject: "合作", lines: ["你好"] } });
check("聯絡我們（未登入）→ 200，收件人強制為 info@", r.status === 200 && r.sent?.template_params.to_email === "info@lumifarm.org");
r = await call({ body: { kind: "contact", reply_to: "not-an-email", lines: ["x"] } }); check("聯絡我們：Email 格式錯誤 → 400", r.status === 400 && !r.sent);
r = await call({ body: { kind: "admin-notice", notice_type: "繳費通知" } }); check("通知主辦方：未登入 → 401", r.status === 401);
r = await call({ tok: await token({ email_verified: false }), body: { kind: "admin-notice", notice_type: "繳費通知" } }); check("通知主辦方：Email 未驗證 → 403", r.status === 403 && !r.sent);
r = await call({ tok: member, body: { kind: "admin-notice", notice_type: "繳費通知", event_title: "a/b", member_email: "fake@x.y" } });
check("通知主辦方：會員 Email 以憑證為準", r.status === 200 && r.sent?.template_params.member_email === "member@gmail.com");
check("  主旨字元轉全形", r.sent?.template_params.event_title === "a／b");
const envTs = { ...env, TURNSTILE_SECRET_KEY: "ts-secret" };
const contact = (token) => ({ kind: "contact", reply_to: "visitor@example.com", subject: "合作", lines: ["你好"], ...(token === undefined ? {} : { turnstile_token: token }) });
r = await call({ envOverride: envTs, body: contact(), ip: "203.0.113.9" }); check("Turnstile：沒帶驗證碼 → 403 bot_check_failed", r.status === 403 && r.body?.error === "bot_check_failed" && !r.sent);
r = await call({ envOverride: envTs, body: contact("bad") }); check("Turnstile：驗證碼錯誤 → 403", r.status === 403 && !r.sent);
r = await call({ envOverride: envTs, body: contact("wrong-host") }); check("Turnstile：在別的網站通過的驗證碼 → 403", r.status === 403 && !r.sent);
r = await call({ envOverride: envTs, body: contact("wrong-action") }); check("Turnstile：別的表單的驗證碼 → 403", r.status === 403 && !r.sent);
r = await call({ envOverride: envTs, body: contact({ x: 1 }) }); check("Turnstile：驗證碼不是字串 → 403（不呼叫 Cloudflare）", r.status === 403 && verifyCalls.length === 0);
r = await call({ envOverride: envTs, body: contact("good"), ip: "203.0.113.9" });
check("Turnstile：驗證通過 → 200 寄出", r.status === 200 && r.sent?.template_params.to_email === "info@lumifarm.org");
check("  用 Secret Key 與使用者 IP 向 Cloudflare 驗證", verifyCalls[0]?.secret === "ts-secret" && verifyCalls[0]?.response === "good" && verifyCalls[0]?.remoteip === "203.0.113.9");
r = await call({ body: contact() }); check("Turnstile：還沒設定 Secret 時不檢查（過渡期）", r.status === 200 && verifyCalls.length === 0);
r = await call({ envOverride: envTs, tok: member, body: { kind: "member", to_email: "member@gmail.com", lines: ["a"] } }); check("Turnstile：只檢查聯絡我們，會員寄信不受影響", r.status === 200 && verifyCalls.length === 0);
r = await call({ tok: member, body: { kind: "whatever" } }); check("未知類型 → 400", r.status === 400);
// ---------- 遊戲意見回饋（game.lumifarm.org）
tsReply["game-good"] = { success: true, hostname: "game.lumifarm.org", action: "game-feedback" };
const GAME = "https://game.lumifarm.org";
const fb = (token, extra = {}) => ({ kind: "game-feedback", subject: "初階｜小明", lines: ["評分：5 分", "<script>"], ...(token === undefined ? {} : { turnstile_token: token }), ...extra });
r = await call({ method: "OPTIONS", origin: GAME }); check("遊戲網站 OPTIONS → 204 + CORS 回應自己的網址", r.status === 204 && r.acao === GAME);
r = await call({ origin: GAME, envOverride: envTs, body: fb("game-good"), ip: "198.51.100.7" });
check("遊戲回饋：驗證通過 → 200，收件人固定 info@", r.status === 200 && r.sent?.template_params.to_email === "info@lumifarm.org" && r.acao === GAME);
check("  主旨固定加上遊戲回饋前綴", r.sent?.template_params.subject === "【食農新日常 遊戲回饋】初階｜小明", r.sent?.template_params.subject);
check("  內文 HTML 被跳脫", r.sent?.template_params.message_html === "評分：5 分<br>&lt;script&gt;");
check("  沒留 Email → 回信地址是光農信箱", r.sent?.template_params.reply_to === "info@lumifarm.org");
check("  用 Secret Key 與玩家 IP 向 Cloudflare 驗證", verifyCalls[0]?.response === "game-good" && verifyCalls[0]?.remoteip === "198.51.100.7");
r = await call({ origin: GAME, envOverride: envTs, body: fb("game-good", { reply_to: "player@example.com", to_email: "victim@gmail.com" }) });
check("遊戲回饋：有留 Email → 回信給玩家，但收件人仍是 info@", r.status === 200 && r.sent?.template_params.reply_to === "player@example.com" && r.sent?.template_params.to_email === "info@lumifarm.org");
r = await call({ origin: GAME, envOverride: envTs, body: fb("good") }); check("遊戲回饋：拿報名系統「聯絡我們」的驗證碼 → 403", r.status === 403 && !r.sent);
r = await call({ origin: GAME, envOverride: envTs, body: fb() }); check("遊戲回饋：沒帶驗證碼 → 403", r.status === 403 && !r.sent);
r = await call({ origin: GAME, body: fb("game-good") }); check("遊戲回饋：沒設定 Turnstile Secret → 一律不寄（500）", r.status === 500 && !r.sent && verifyCalls.length === 0);
r = await call({ origin: GAME, envOverride: envTs, tok: admin, body: { kind: "member", to_email: "anyone@gmail.com", lines: ["a"] } }); check("遊戲網站不能寄給會員（即使帶主辦方憑證）→ 400", r.status === 400 && !r.sent);
r = await call({ origin: GAME, envOverride: envTs, body: contact("good") }); check("遊戲網站不能用「聯絡我們」→ 400", r.status === 400 && !r.sent);
r = await call({ envOverride: envTs, body: fb("game-good") }); check("報名系統不能送遊戲回饋 → 400", r.status === 400 && !r.sent);
// ---------- 光農小舖預購（www.lumifarm.org）
tsReply["shop-good"] = { success: true, hostname: "www.lumifarm.org", action: "preorder" };
const SHOP = "https://www.lumifarm.org";
const po = (token, extra = {}) => ({ kind: "preorder", subject: "小明｜3 項", reply_to: "buyer@example.com", lines: ["香蘭布丁 × 3", "<img src=x>"], ...(token === undefined ? {} : { turnstile_token: token }), ...extra });
r = await call({ method: "OPTIONS", origin: SHOP }); check("官網 OPTIONS → 204 + CORS 回應自己的網址", r.status === 204 && r.acao === SHOP);
r = await call({ origin: SHOP, envOverride: envTs, body: po("shop-good", { to_email: "victim@gmail.com" }) });
check("預購：驗證通過 → 200，收件人固定 info@", r.status === 200 && r.sent?.template_params.to_email === "info@lumifarm.org" && r.acao === SHOP);
check("  主旨固定加上預購前綴", r.sent?.template_params.subject === "【光農小舖 預購】小明｜3 項", r.sent?.template_params.subject);
check("  內文 HTML 被跳脫", r.sent?.template_params.message_html === "香蘭布丁 × 3<br>&lt;img src=x&gt;");
check("  回信地址是買家", r.sent?.template_params.reply_to === "buyer@example.com");
r = await call({ origin: SHOP, envOverride: envTs, body: po("shop-good", { reply_to: "" }) }); check("預購：沒留 Email → 400", r.status === 400 && !r.sent);
r = await call({ origin: SHOP, envOverride: envTs, body: po("game-good") }); check("預購：拿遊戲回饋的驗證碼 → 403", r.status === 403 && !r.sent);
r = await call({ origin: SHOP, envOverride: envTs, body: po() }); check("預購：沒帶驗證碼 → 403", r.status === 403 && !r.sent);
r = await call({ origin: SHOP, body: po("shop-good") }); check("預購：沒設定 Turnstile Secret → 一律不寄（500）", r.status === 500 && !r.sent);
r = await call({ origin: SHOP, envOverride: envTs, body: contact("good") }); check("官網不能用「聯絡我們」→ 400", r.status === 400 && !r.sent);
r = await call({ origin: SHOP, envOverride: envTs, tok: admin, body: { kind: "member", to_email: "anyone@gmail.com", lines: ["a"] } }); check("官網不能寄給會員（即使帶主辦方憑證）→ 400", r.status === 400 && !r.sent);
r = await call({ origin: GAME, envOverride: envTs, body: po("shop-good") }); check("遊戲網站不能送預購 → 400", r.status === 400 && !r.sent);
r = await call({ origin: "https://lumifarm.org", envOverride: envTs, body: po("shop-good") }); check("沒有 www 的網址不在允許清單 → 403", r.status === 403 && !r.sent);
console.log(results.join("\n")); console.log(`\n${results.filter(x=>x.startsWith("PASS")).length}/${results.length} passed`);
