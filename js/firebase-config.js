import { initializeApp } from "https://www.gstatic.com/firebasejs/10.13.0/firebase-app.js";
import {
  getAuth,
  initializeAuth,
  inMemoryPersistence,
  GoogleAuthProvider,
} from "https://www.gstatic.com/firebasejs/10.13.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDLm7D_S_7qOU_Q0UAnVR9ldSXraevqnQI",
  authDomain: "lumifarm-event-checkin.firebaseapp.com",
  projectId: "lumifarm-event-checkin",
  storageBucket: "lumifarm-event-checkin.firebasestorage.app",
  messagingSenderId: "399267911929",
  appId: "1:399267911929:web:2c4eab99a97adfd3a8aa28",
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
// 驗證信、重設密碼信用中文寄出
auth.languageCode = "zh-TW";

// Email 註冊／登入專用的第二個連線，只存在記憶體裡：Firebase 建立帳號的當下就會自動登入，
// 但信箱還沒驗證，不能讓整個網站當成已登入。先在這裡建立帳號、確認信箱驗證過了，
// 才在上面的 auth 正式登入。
let signupAuth = null;
export function getSignupAuth() {
  if (!signupAuth) {
    signupAuth = initializeAuth(initializeApp(firebaseConfig, "signup"), { persistence: inMemoryPersistence });
    signupAuth.languageCode = "zh-TW";
  }
  return signupAuth;
}
export const db = getFirestore(app);
export const googleProvider = new GoogleAuthProvider();
