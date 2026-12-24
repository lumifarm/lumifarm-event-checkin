// 寄信統一走「寄信中繼站」（Cloudflare Worker，程式碼在 worker/mailer.js）。
//
// 為什麼不再從瀏覽器直接用 EmailJS 寄：EmailJS 的金鑰和樣板 ID 都寫在這個公開
// 程式碼裡，「寄給會員」的樣板收件人又是變數，任何人都能拿去冒用光農名義寄信給
// 任何人。現在 EmailJS 的 Private Key 只存在 Worker 裡，這裡寄信時帶上 Firebase
// 登入憑證，由 Worker 判斷能不能寄、能寄給誰：
//   - 主辦方：可以寄給任何會員（確認收款、匯款提醒、取消通知、行前通知）
//   - 一般會員：只能寄給自己（報名成功信）
//   - 未登入：只能寄「聯絡我們」到主辦方信箱
import { auth } from "./firebase-config.js";

// Worker 的網址（在 Cloudflare 建立 Worker 後填入）
const MAILER_URL = "https://lumifarm-mailer.fancy-sea-a155.workers.dev/send";

// 主辦方信箱：「聯絡我們」的留言寄到這裡（Worker 端也寫死同一個信箱，不接受前端指定）
export const CONTACT_EMAIL = "info@lumifarm.org";

const ERROR_REASONS = {
  login_required: "需要先登入才能寄信",
  email_not_verified: "信箱還沒驗證，不能寄信",
  recipient_not_allowed: "沒有權限寄信給這個收件人",
  bad_recipient: "收件人信箱格式不正確",
  bad_reply_to: "Email 格式不正確",
  forbidden_origin: "寄信服務只接受報名系統網站的請求",
  server_not_configured: "寄信服務還沒設定完成",
  send_failed: "寄信服務（EmailJS）回傳錯誤，可能是本月額度用完",
  bot_check_failed: "防機器人驗證沒有通過或已過期，請重新驗證後再送一次",
};

async function postToMailer(payload, { requireLogin = true } = {}) {
  const headers = { "Content-Type": "application/json" };
  const user = auth.currentUser;
  if (user) {
    headers.Authorization = `Bearer ${await user.getIdToken()}`;
  } else if (requireLogin) {
    return { ok: false, reason: ERROR_REASONS.login_required };
  }
  let res;
  try {
    res = await fetch(MAILER_URL, { method: "POST", headers, body: JSON.stringify(payload) });
  } catch (e) {
    return { ok: false, reason: "連不到寄信服務，請確認網路連線後再試" };
  }
  const data = await res.json().catch(() => ({}));
  if (res.ok && data.ok) return { ok: true };
  const reason = ERROR_REASONS[data.error] || `寄信服務回傳錯誤（${res.status}）`;
  return { ok: false, reason: data.detail ? `${reason}：${data.detail}` : reason };
}

// 通知只是提醒主辦方去後台看，不是核心流程的一部分：failure 只印在
// console，絕對不能讓通知寄送失敗擋住使用者原本的操作（繳費通知、取消
// 申請都已經先成功寫進 Firestore，通知晚到或沒寄到不影響資料本身）。
// 收件人寫死在 EmailJS 的主辦方樣板裡；會員 Email 由 Worker 依登入憑證填入。
export async function notifyAdmin({ noticeType, eventTitle, memberName, detail }) {
  try {
    const result = await postToMailer({
      kind: "admin-notice",
      notice_type: noticeType,
      event_title: eventTitle || "（未命名活動）",
      member_name: memberName || "",
      detail: detail || "",
    });
    if (!result.ok) console.warn("主辦方通知寄送失敗（不影響原本操作）：", result.reason);
  } catch (e) {
    console.warn("主辦方通知寄送失敗（不影響原本操作）：", e);
  }
}

// 寄信給會員（報名成功、確認收到匯款、匯款提醒、取消通知、行前通知）。
// lines 是一行一行的純文字，Worker 會做 HTML escape 再用 <br> 接起來，
// 會員名字、活動名稱裡就算有特殊字元也不會變成 HTML；主旨的特殊字元也由 Worker 處理。
// 不會丟出錯誤、不擋住原本的操作，但會回傳 { ok, reason } 讓呼叫端（例如
// 主辦方確認收款）可以把寄送結果顯示出來。
// 一般會員只能寄給自己；主辦方可以寄給任何會員（Worker 把關）。
export async function notifyMember({ toEmail, toName, subject, lines }) {
  if (!toEmail) return { ok: false, reason: "這位會員沒有 Email" };
  try {
    return await postToMailer({ kind: "member", to_email: toEmail, to_name: toName || "", subject, lines: lines || [] });
  } catch (e) {
    console.warn("會員通知信寄送失敗（不影響原本操作）：", e);
    return { ok: false, reason: "寄信時發生錯誤" };
  }
}

// 「聯絡我們」留言：不需要登入，收件人固定是 CONTACT_EMAIL（Worker 端也寫死）。
// replyTo 是留言者的 Email，主辦方收到後按回覆就會回給對方。
// turnstileToken 是防機器人驗證通過後拿到的一次性驗證碼（見 js/turnstile.js）。
export async function sendContactMessage({ subject, replyTo, lines, turnstileToken }) {
  try {
    return await postToMailer(
      { kind: "contact", subject, reply_to: replyTo, lines: lines || [], turnstile_token: turnstileToken || "" },
      { requireLogin: false }
    );
  } catch (e) {
    console.warn("聯絡我們留言寄送失敗：", e);
    return { ok: false, reason: "寄信時發生錯誤" };
  }
}
