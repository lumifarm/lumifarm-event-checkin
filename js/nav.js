import {
  loginWithGoogle,
  logout,
  watchAuthState,
  detectInAppBrowser,
  lineExternalBrowserUrl,
  loginErrorMessage,
} from "./auth.js";
import { isCurrentUserAdmin } from "./checkin.js";
import { clearOfflineTickets } from "./offlineTickets.js";

// 每個頁面都呼叫這個函式來初始化共用的登入/登出導覽列
export function initNavbar() {
  const loginBtn = document.getElementById("btn-login");
  const logoutBtn = document.getElementById("btn-logout");
  const userInfo = document.getElementById("nav-user-info");
  const userName = document.getElementById("nav-user-name");
  const userPhoto = document.getElementById("nav-user-photo");
  const checkinLink = document.getElementById("nav-link-checkin");
  const adminLink = document.getElementById("nav-link-admin");
  const navToggle = document.getElementById("nav-toggle");
  const navLinks = document.getElementById("nav-links");
  const userToggle = document.getElementById("nav-user-toggle");
  const userMenu = document.getElementById("nav-user-menu");

  // 手機版把連結收進漢堡選單裡；桌機版 Tailwind 的 sm:flex 一定會蓋掉 hidden，
  // 所以這裡切換 hidden/flex 只影響手機版的顯示與否，桌機不受影響。
  function closeMobileMenu() {
    navLinks?.classList.add("hidden");
    navLinks?.classList.remove("flex");
    navToggle?.setAttribute("aria-expanded", "false");
  }

  navToggle?.addEventListener("click", () => {
    const isOpen = navLinks?.classList.contains("flex");
    navLinks?.classList.toggle("hidden", isOpen);
    navLinks?.classList.toggle("flex", !isOpen);
    navToggle.setAttribute("aria-expanded", String(!isOpen));
  });

  navLinks?.querySelectorAll("a").forEach((a) => a.addEventListener("click", closeMobileMenu));

  // 帳號選單（頭像/名稱點下去出現「資料維護」「登出」）：點選單以外的地方要
  // 自動收起，不然使用者點了活動列表之後選單還開著會很奇怪。
  function closeUserMenu() {
    userMenu?.classList.add("hidden");
  }

  userToggle?.addEventListener("click", (e) => {
    e.stopPropagation();
    userMenu?.classList.toggle("hidden");
  });

  document.addEventListener("click", (e) => {
    if (userMenu && !userMenu.classList.contains("hidden") && !userMenu.contains(e.target) && e.target !== userToggle) {
      closeUserMenu();
    }
  });

  userMenu?.querySelectorAll("a, button").forEach((el) => el.addEventListener("click", closeUserMenu));

  loginBtn?.addEventListener("click", async () => {
    // App 內建瀏覽器（LINE、Facebook、Instagram…）不能用 Google 登入，先引導改用手機瀏覽器
    const inApp = detectInAppBrowser();
    if (inApp === "LINE") {
      if (confirm("你正在 LINE 裡開啟報名系統，Google 不允許在 LINE 裡登入。\n\n按「確定」改用手機的瀏覽器開啟，再按一次「使用 Google 登入」。")) {
        location.href = lineExternalBrowserUrl();
      }
      return;
    }
    if (inApp) {
      alert(
        `你正在 ${inApp} 裡開啟報名系統，Google 不允許在這裡登入。\n\n` +
          "請點畫面右上角（或右下角）的「⋯」選單，選「在瀏覽器中開啟」（或「用 Safari／Chrome 開啟」），再按「使用 Google 登入」。"
      );
      return;
    }

    const label = loginBtn.textContent;
    loginBtn.disabled = true;
    loginBtn.textContent = "登入中…";
    try {
      await loginWithGoogle();
    } catch (e) {
      console.warn("Google 登入失敗：", e?.code, e);
      const msg = loginErrorMessage(e);
      if (msg) alert(msg);
    } finally {
      loginBtn.disabled = false;
      loginBtn.textContent = label;
    }
  });

  // 登出時把存在這支手機的離線票券一起清掉（共用裝置時不會留給下一個人）
  logoutBtn?.addEventListener("click", () => {
    clearOfflineTickets();
    logout();
  });

  watchAuthState(
    async (user) => {
      loginBtn?.classList.add("hidden");
      userInfo?.classList.remove("hidden");
      userInfo?.classList.add("flex");
      if (userName) userName.textContent = user.displayName || user.email || "";
      if (userPhoto) userPhoto.src = user.photoURL || "";

      // 「報到管理」「主辦專區」只給主辦方帳號看：一般會員或還沒登入的
      // 訪客看到這兩個連結只會覺得莫名其妙，而且會誤以為自己也能操作。
      const admin = await isCurrentUserAdmin();
      checkinLink?.classList.toggle("hidden", !admin);
      adminLink?.classList.toggle("hidden", !admin);
    },
    () => {
      loginBtn?.classList.remove("hidden");
      userInfo?.classList.add("hidden");
      userInfo?.classList.remove("flex");
      checkinLink?.classList.add("hidden");
      adminLink?.classList.add("hidden");
    }
  );
}
