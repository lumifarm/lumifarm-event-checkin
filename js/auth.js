import { auth, db, googleProvider, getSignupAuth } from "./firebase-config.js";
import { PRIVACY_NOTICE_VERSION } from "./privacyNotice.js";
import {
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  updateProfile,
  deleteUser,
  signOut,
  onAuthStateChanged,
} from "https://www.gstatic.com/firebasejs/10.13.0/firebase-auth.js";
import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js";

export const PASSWORD_MIN_LENGTH = 8;
const NAME_MAX_LENGTH = 50;

// 會員同意個資告知後才建立會員資料；同意的時間與版本一起存下來
// （Firestore 規則也會檢查，沒有同意紀錄就建立不了）。
async function createUserDoc(ref, user) {
  await setDoc(ref, {
    uid: user.uid,
    name: (user.displayName || "").slice(0, NAME_MAX_LENGTH),
    email: user.email || "",
    photoURL: user.photoURL || "",
    totalEvents: 0,
    attendedEvents: 0,
    createdAt: serverTimestamp(),
    privacyConsentAt: serverTimestamp(),
    privacyConsentVersion: PRIVACY_NOTICE_VERSION,
  });
}

// Email 註冊時已經勾選過同意，但會員資料要等信箱驗證後第一次登入才建立，
// 中間先記在這台裝置。換一台裝置登入就會再問一次。
const PENDING_CONSENT_PREFIX = "pendingPrivacyConsent:";

function rememberPendingConsent(uid) {
  try {
    localStorage.setItem(PENDING_CONSENT_PREFIX + uid, PRIVACY_NOTICE_VERSION);
  } catch (e) {
    // 無痕視窗等存不了就算了，登入時會再問一次
  }
}

function takePendingConsent(uid) {
  try {
    const version = localStorage.getItem(PENDING_CONSENT_PREFIX + uid);
    localStorage.removeItem(PENDING_CONSENT_PREFIX + uid);
    return version === PRIVACY_NOTICE_VERSION;
  } catch (e) {
    return false;
  }
}

// 信箱確定是本人的：Google 登入，或 Email 註冊後點過驗證信
function hasVerifiedEmail(user) {
  return user.emailVerified || user.providerData.some((p) => p.providerId === "google.com");
}

// 不同意個資告知：剛建立的帳號直接刪掉，不留下資料；不是剛建立的就只登出
async function discardAccount(user) {
  const isNew = Date.now() - new Date(user.metadata.creationTime).getTime() < 60 * 60 * 1000;
  if (isNew) {
    try {
      await deleteUser(user);
      return;
    } catch (e) {
      console.warn("刪除未同意的帳號失敗，改為登出：", e);
    }
  }
  await signOut(auth);
}

// 確認會員資料存在，沒有的話先取得同意再建立。回傳 "existing"（原本就有）、
// "created"（剛建立）或 "declined"（不同意，已登出）。
// 已存在就不覆蓋，避免蓋掉使用者後續自行編輯的資料。
async function ensureMember(user, askConsent) {
  const ref = doc(db, "users", user.uid);
  if ((await getDoc(ref)).exists()) return "existing";
  if (!takePendingConsent(user.uid) && !(await askConsent(user))) {
    await discardAccount(user);
    return "declined";
  }
  await createUserDoc(ref, user);
  return "created";
}

// 不在這裡建立會員資料：watchAuthState 掛在每個頁面上，登入成功時
// 一定也會收到這次的狀態變化並自己建立會員資料。若這裡再呼叫一次，
// 使用者第一次登入時兩個呼叫會同時讀到「文件不存在」而各自嘗試建立，
// 其中較慢的那個會被 Firestore 規則當成「更新」而不是「建立」擋下來
// （因為 createdAt 不在允許更新的欄位清單內），跳出無意義的錯誤訊息。
//
// 防止重複開登入視窗：第一次登入的人要多按幾個 Google 確認畫面，視窗出現得比較慢，
// 這時再按一次登入，Firebase 會把前一個視窗取消，跳出 auth/cancelled-popup-request。
// 所以登入進行中再按，就沿用同一個登入流程。
let pendingLogin = null;

export function loginWithGoogle() {
  if (!pendingLogin) {
    pendingLogin = signInWithPopup(auth, googleProvider)
      .then((result) => result.user)
      .finally(() => {
        pendingLogin = null;
      });
  }
  return pendingLogin;
}

// ---- 自創帳號（Email＋密碼）----
// 信箱沒驗證過之前不算登入：不然任何人都能拿別人的信箱來註冊。

export class EmailNotVerifiedError extends Error {
  constructor(resend) {
    super("email not verified");
    this.code = "app/email-not-verified";
    this.resend = resend; // 重寄驗證信
  }
}

// 驗證信裡的按鈕按完後，帶回報名系統
function sendVerification(user) {
  return sendEmailVerification(user, { url: `${location.origin}/` });
}

// 建立帳號並寄出驗證信。呼叫前一定要先取得個資告知的同意。
// 回傳 { emailSent }：帳號建好了但驗證信沒寄成功時是 false（之後登入可以重寄）。
export async function registerWithEmail({ name, email, password }) {
  const signupAuth = getSignupAuth();
  const { user } = await createUserWithEmailAndPassword(signupAuth, email, password);
  rememberPendingConsent(user.uid);
  await updateProfile(user, { displayName: name.slice(0, NAME_MAX_LENGTH) }).catch((e) => console.warn("儲存姓名失敗：", e));
  try {
    await sendVerification(user);
    return { emailSent: true };
  } catch (e) {
    console.warn("寄送驗證信失敗：", e);
    return { emailSent: false };
  }
}

export async function loginWithEmail(email, password) {
  const { user } = await signInWithEmailAndPassword(getSignupAuth(), email, password);
  if (!hasVerifiedEmail(user)) throw new EmailNotVerifiedError(() => sendVerification(user));
  return (await signInWithEmailAndPassword(auth, email, password)).user;
}

export async function requestPasswordReset(email) {
  try {
    await sendPasswordResetEmail(auth, email, { url: `${location.origin}/` });
  } catch (e) {
    // 沒有這個帳號也當作成功，不透露哪些信箱註冊過
    if (e?.code !== "auth/user-not-found") throw e;
  }
}

// LINE、Facebook、Instagram 等 App 裡點連結開啟的「內建瀏覽器」：Google 規定不能在
// 這裡登入（會顯示「已封鎖存取：disallowed_useragent」或登入視窗直接被關掉），
// 一定要改用手機的 Safari／Chrome 開啟。
export function detectInAppBrowser(ua = navigator.userAgent) {
  if (/\bLine\//i.test(ua)) return "LINE";
  if (/FBAN|FBAV|FB_IAB|FBIOS|FB4A/i.test(ua)) return "Facebook";
  if (/Instagram/i.test(ua)) return "Instagram";
  if (/Messenger/i.test(ua)) return "Messenger";
  if (/MicroMessenger/i.test(ua)) return "微信";
  if (/Barcelona|Threads/i.test(ua)) return "Threads";
  return null;
}

// LINE 內建瀏覽器支援在網址加上 openExternalBrowser=1，直接改用手機預設瀏覽器開啟
export function lineExternalBrowserUrl(href = location.href) {
  const url = new URL(href);
  url.searchParams.set("openExternalBrowser", "1");
  return url.toString();
}

// 把 Firebase 登入錯誤翻成看得懂、知道下一步怎麼做的中文。回傳 null 代表不用提示。
export function loginErrorMessage(e) {
  const code = e?.code || "";
  switch (code) {
    case "auth/cancelled-popup-request":
      return null; // 重複按登入：前一個視窗被新的取代，不是真的錯誤
    case "auth/popup-closed-by-user":
      return (
        "登入視窗已經關閉，還沒完成登入。\n\n" +
        "如果 Google 畫面顯示錯誤（例如「已封鎖存取」），請改用手機的 Safari 或 Chrome 開啟報名系統再登入；" +
        "仍然不行的話，請到「聯絡我們」告訴我們你看到的畫面。"
      );
    case "auth/popup-blocked":
      return "瀏覽器擋住了 Google 登入視窗。請允許這個網站開啟彈出式視窗，再按一次「使用 Google 帳號登入」。";
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Email 或密碼不正確。如果你以前是用 Google 登入，請改用「Google 登入」。";
    case "auth/email-already-in-use":
      return "這個 Email 已經有帳號了。請直接登入；如果你以前是用 Google 登入，請改用「Google 登入」。";
    case "auth/invalid-email":
      return "Email 格式不正確，請再檢查一次。";
    case "auth/weak-password":
    case "auth/password-does-not-meet-requirements":
      return "這個密碼太簡單，請換一個長一點、不容易猜到的密碼。";
    case "auth/too-many-requests":
      return "嘗試太多次了，請過幾分鐘再試。";
    case "auth/network-request-failed":
      return "網路連線不穩定，請確認網路後再試一次。";
    case "auth/web-storage-unsupported":
    case "auth/operation-not-supported-in-this-environment":
      return "這個瀏覽器不支援 Google 登入（可能是 App 的內建瀏覽器），請改用手機的 Safari 或 Chrome 開啟，或改用「Email 登入」。";
    case "auth/admin-restricted-operation":
    case "auth/operation-not-allowed":
      return "目前暫時無法註冊新帳號，請到「聯絡我們」告訴我們，我們會盡快處理。";
    case "auth/unauthorized-domain":
      return "這個網址沒有開放登入，請從 https://checkin.lumifarm.org 開啟報名系統。";
    case "auth/user-disabled":
      return "這個帳號已被停用，請到「聯絡我們」詢問。";
    default:
      return `登入失敗（${code || e?.message || "未知錯誤"}），請稍後再試；一直失敗的話請到「聯絡我們」告訴我們。`;
  }
}

export function logout() {
  return signOut(auth);
}

// askConsent(user)：第一次登入時詢問是否同意個資告知，回傳 Promise<boolean>
export function watchAuthState(onLogin, onLogout, askConsent) {
  return onAuthStateChanged(auth, async (user) => {
    if (user && !hasVerifiedEmail(user)) {
      await signOut(auth);
      return;
    }
    if (user) {
      // 離線（例如活動現場收訊不好）時建立會員資料會失敗，但導覽列還是要
      // 顯示已登入，「我的票券」才能顯示存在手機裡的票券
      let isNewMember = false;
      try {
        const result = await ensureMember(user, askConsent);
        if (result === "declined") return;
        isNewMember = result === "created";
      } catch (e) {
        console.warn("建立／讀取會員資料失敗（可能是離線）：", e);
      }
      onLogin(user, { isNewMember });
    } else {
      onLogout();
    }
  });
}
