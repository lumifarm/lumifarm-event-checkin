import { auth, db, googleProvider } from "./firebase-config.js";
import {
  signInWithPopup,
  signOut,
  onAuthStateChanged,
} from "https://www.gstatic.com/firebasejs/10.13.0/firebase-auth.js";
import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js";

// 若 users/{uid} 已存在則不覆蓋，避免蓋掉使用者後續自行編輯的資料
export async function ensureUserDoc(user) {
  const ref = doc(db, "users", user.uid);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    await setDoc(ref, {
      uid: user.uid,
      name: user.displayName || "",
      email: user.email || "",
      photoURL: user.photoURL || "",
      totalEvents: 0,
      attendedEvents: 0,
      createdAt: serverTimestamp(),
    });
  }
  return ref;
}

// 不在這裡呼叫 ensureUserDoc：watchAuthState 掛在每個頁面上，登入成功時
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
      return "瀏覽器擋住了 Google 登入視窗。請允許這個網站開啟彈出式視窗，再按一次「使用 Google 登入」。";
    case "auth/network-request-failed":
      return "網路連線不穩定，請確認網路後再試一次。";
    case "auth/web-storage-unsupported":
    case "auth/operation-not-supported-in-this-environment":
      return "這個瀏覽器不支援 Google 登入（可能是 App 的內建瀏覽器），請改用手機的 Safari 或 Chrome 開啟。";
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

export function watchAuthState(onLogin, onLogout) {
  return onAuthStateChanged(auth, async (user) => {
    if (user) {
      // 離線（例如活動現場收訊不好）時建立會員資料會失敗，但導覽列還是要
      // 顯示已登入，「我的票券」才能顯示存在手機裡的票券
      try {
        await ensureUserDoc(user);
      } catch (e) {
        console.warn("建立／讀取會員資料失敗（可能是離線）：", e);
      }
      onLogin(user);
    } else {
      onLogout();
    }
  });
}
