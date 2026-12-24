import { logout, watchAuthState } from "./auth.js";
import { openAuthModal, askConsent } from "./authModal.js";
import { isCurrentUserAdmin } from "./checkin.js";
import { renderRoute } from "./router.js";
import { clearOfflineTickets } from "./offlineTickets.js";

// 每個頁面都呼叫這個函式來初始化共用的登入/登出導覽列
export function initNavbar() {
  const loginBtn = document.getElementById("btn-login");
  const logoutBtn = document.getElementById("btn-logout");
  const userInfo = document.getElementById("nav-user-info");
  const userName = document.getElementById("nav-user-name");
  const userPhoto = document.getElementById("nav-user-photo");
  const adminGroup = document.getElementById("nav-group-admin");
  const navToggle = document.getElementById("nav-toggle");
  const navLinks = document.getElementById("nav-links");
  const userToggle = document.getElementById("nav-user-toggle");
  const userMenu = document.getElementById("nav-user-menu");

  // 下拉選單（主辦方、說明與聯絡）：點標題展開，一次只開一組；
  // 選好項目、點選單以外的地方或按 Esc 會收起。展開與否只看 aria-expanded，樣式在 css/style.css。
  const groupToggles = [...document.querySelectorAll(".nav-group-toggle")];
  function closeGroups(except = null) {
    groupToggles.forEach((t) => {
      if (t !== except) t.setAttribute("aria-expanded", "false");
    });
  }
  groupToggles.forEach((toggle) => {
    toggle.addEventListener("click", () => {
      const willOpen = toggle.getAttribute("aria-expanded") !== "true";
      closeGroups();
      toggle.setAttribute("aria-expanded", String(willOpen));
    });
    toggle.nextElementSibling?.addEventListener("click", (e) => {
      if (!e.target.closest("a, button")) return;
      closeGroups();
      closeMobileMenu();
    });
  });
  document.addEventListener("click", (e) => {
    closeGroups(e.target.closest?.(".nav-group")?.querySelector(".nav-group-toggle"));
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const open = groupToggles.find((t) => t.getAttribute("aria-expanded") === "true");
    if (!open) return;
    closeGroups();
    open.focus();
  });

  // 手機版把連結收進漢堡選單裡；桌機版 Tailwind 的 sm:flex 一定會蓋掉 hidden，
  // 所以這裡切換 hidden/flex 只影響手機版的顯示與否，桌機不受影響。
  function closeMobileMenu() {
    navLinks?.classList.add("hidden");
    navLinks?.classList.remove("flex");
    navToggle?.setAttribute("aria-expanded", "false");
    closeGroups();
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

  loginBtn?.addEventListener("click", () => {
    closeMobileMenu();
    openAuthModal();
  });

  // 登出時把存在這支手機的離線票券一起清掉（共用裝置時不會留給下一個人）
  logoutBtn?.addEventListener("click", () => {
    clearOfflineTickets();
    logout();
  });

  watchAuthState(
    async (user, { isNewMember }) => {
      // 會員資料剛建立好：目前的頁面是在那之前畫的，重畫一次才會是最新的狀態
      if (isNewMember) renderRoute();
      loginBtn?.classList.add("hidden");
      userInfo?.classList.remove("hidden");
      userInfo?.classList.add("flex");
      if (userName) userName.textContent = user.displayName || user.email || "";
      if (userPhoto) {
        // Email 註冊的帳號沒有大頭貼，用光農圖示代替（手機版只看得到這個圖）
        userPhoto.src = user.photoURL || "assets/icons/icon-192.png";
        userPhoto.alt = "帳號選單";
      }

      // 「主辦方」選單（報到管理、主辦專區）只給主辦方帳號看：一般會員或還沒登入的
      // 訪客看到這些連結只會覺得莫名其妙，而且會誤以為自己也能操作。
      const admin = await isCurrentUserAdmin();
      adminGroup?.classList.toggle("hidden", !admin);
    },
    () => {
      loginBtn?.classList.remove("hidden");
      userInfo?.classList.add("hidden");
      userInfo?.classList.remove("flex");
      adminGroup?.classList.add("hidden");
    },
    askConsent
  );
}
