// 登入／註冊視窗：「Google 登入」「Email 登入」兩個分頁，Email 分頁可以切換成建立帳號。
// 建立帳號前一定要先看過並同意個資告知；Google 第一次登入則用 askConsent() 詢問。
// 內容全部用 createElement／textContent 組，不用 innerHTML。
import {
  loginWithGoogle,
  loginWithEmail,
  registerWithEmail,
  requestPasswordReset,
  detectInAppBrowser,
  lineExternalBrowserUrl,
  loginErrorMessage,
  PASSWORD_MIN_LENGTH,
} from "./auth.js";
import { createConsentField } from "./privacyNotice.js";

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(className, text, onClick) {
  const b = el("button", className, text);
  b.type = "button";
  if (onClick) b.addEventListener("click", onClick);
  return b;
}

const LINK = "text-sm text-emerald-700 underline";

// 共用的視窗外框。onDismiss：按 Esc 或「關閉」時呼叫
function openDialog(titleText, onDismiss) {
  const overlay = el("div", "fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50");
  const box = el("div", "card rounded-xl max-w-md w-full p-6 max-h-[90vh] overflow-y-auto text-gray-800");
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-label", titleText);
  box.appendChild(el("h2", "text-lg font-bold mb-3", titleText));
  const content = el("div", "space-y-4");
  box.appendChild(content);
  overlay.appendChild(box);

  function close() {
    document.removeEventListener("keydown", onKey);
    overlay.remove();
  }
  function onKey(e) {
    if (e.key === "Escape") onDismiss();
  }
  document.addEventListener("keydown", onKey);
  document.body.appendChild(overlay);
  return { content, close };
}

// 畫面上的提示訊息（成功或錯誤），取代 alert
function createMessage() {
  const node = el("p", "hidden");
  node.setAttribute("role", "status");
  return {
    node,
    show(text, ok = false) {
      node.textContent = text;
      node.className = `text-sm whitespace-pre-wrap ${ok ? "text-emerald-700 font-bold" : "text-red-600"}`;
    },
    clear() {
      node.textContent = "";
      node.className = "hidden";
    },
  };
}

function inputField(labelText, attrs) {
  const label = el("label", "block text-sm text-gray-600", labelText);
  const input = el("input", "w-full border rounded-lg p-2 mt-1 text-base text-gray-800");
  Object.assign(input, attrs);
  label.appendChild(input);
  return { label, input };
}

function passwordField(labelText, autocomplete) {
  const field = inputField(labelText, { type: "password", required: true, autocomplete });
  const toggle = button("text-xs text-gray-500 underline mt-1", "顯示密碼", () => {
    const show = field.input.type === "password";
    field.input.type = show ? "text" : "password";
    toggle.textContent = show ? "隱藏密碼" : "顯示密碼";
  });
  const wrap = el("div");
  wrap.append(field.label, toggle);
  return { wrap, input: field.input };
}

// 按鈕處理中時停用並換文字，結束後還原
async function withBusy(btn, busyText, fn) {
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = busyText;
  try {
    await fn();
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
}

// hint：為什麼要登入（例如按了「我要報名」），顯示在視窗最上面
export function openAuthModal({ hint = "" } = {}) {
  const dialog = openDialog("登入／註冊", () => dialog.close());
  const { content, close } = dialog;

  const tabs = el("div", "flex gap-6 border-b");
  tabs.setAttribute("role", "tablist");
  const panel = el("div", "space-y-3");
  panel.setAttribute("role", "tabpanel");
  const tabButtons = {
    google: button("", "Google 登入", () => showTab("google")),
    email: button("", "Email 登入", () => showTab("email")),
  };
  Object.values(tabButtons).forEach((b) => {
    b.setAttribute("role", "tab");
    tabs.appendChild(b);
  });
  if (hint) content.appendChild(el("p", "text-base font-bold text-emerald-800", hint));
  content.append(tabs, panel, button("text-sm text-gray-500 underline", "關閉", close));

  function showTab(name) {
    Object.entries(tabButtons).forEach(([key, b]) => {
      const active = key === name;
      b.setAttribute("aria-selected", String(active));
      b.className = `pb-2 text-sm font-bold border-b-2 ${
        active ? "border-emerald-600 text-emerald-700" : "border-transparent text-gray-500"
      }`;
    });
    if (name === "google") renderGoogle();
    else renderEmailLogin();
  }

  function renderGoogle() {
    const msg = createMessage();
    // LINE、Facebook 等 App 的內建瀏覽器：Google 規定不能在這裡登入
    const inApp = detectInAppBrowser();
    if (inApp) {
      const note = el(
        "p",
        "text-sm text-gray-700",
        inApp === "LINE"
          ? "你正在 LINE 裡開啟報名系統，Google 不允許在這裡登入。請改用手機的瀏覽器開啟，或改用上面的「Email 登入」。"
          : `你正在 ${inApp} 裡開啟報名系統，Google 不允許在這裡登入。請點畫面角落的「⋯」選單，選「在瀏覽器中開啟」（或「用 Safari／Chrome 開啟」）再登入，或改用上面的「Email 登入」。`
      );
      panel.replaceChildren(note);
      if (inApp === "LINE") {
        panel.appendChild(
          button("btn-primary w-full", "用手機瀏覽器開啟", () => {
            location.href = lineExternalBrowserUrl();
          })
        );
      }
      return;
    }

    const btn = button("btn-primary w-full", "使用 Google 帳號登入", () => {
      msg.clear();
      withBusy(btn, "登入中…", async () => {
        try {
          await loginWithGoogle();
          close();
        } catch (e) {
          console.warn("Google 登入失敗：", e?.code, e);
          const text = loginErrorMessage(e);
          if (text) msg.show(text);
        }
      });
    });
    panel.replaceChildren(
      el("p", "text-sm text-gray-600", "登入後就能報名活動、查看票券。"),
      btn,
      el("p", "text-xs text-gray-500", "第一次使用 Google 登入，會先請你閱讀並同意個人資料告知，才建立帳號。"),
      msg.node
    );
  }

  function renderEmailLogin({ email = "", notice = "" } = {}) {
    const msg = createMessage();
    const form = el("form", "space-y-3");
    const emailField = inputField("Email", { type: "email", required: true, autocomplete: "email", maxLength: 254, value: email });
    const pw = passwordField("密碼", "current-password");
    const submit = el("button", "btn-primary w-full", "登入");
    submit.type = "submit";

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      msg.clear();
      withBusy(submit, "登入中…", async () => {
        try {
          await loginWithEmail(emailField.input.value.trim(), pw.input.value);
          close();
        } catch (err) {
          if (err?.code === "app/email-not-verified") renderNotVerified(emailField.input.value.trim(), err.resend);
          else msg.show(loginErrorMessage(err) || "登入失敗，請再試一次。");
        }
      });
    });

    const links = el("div", "flex justify-between gap-3");
    links.append(
      button(LINK, "還沒有帳號？立即註冊", renderRegister),
      button(LINK, "忘記密碼", () => renderReset(emailField.input.value.trim()))
    );
    form.append(emailField.label, pw.wrap, submit, msg.node, links);
    panel.replaceChildren(el("p", "text-sm text-gray-600", "沒有 Google 帳號？可以用 Email 註冊並登入。"), form);
    if (notice) msg.show(notice, true);
  }

  function renderRegister() {
    const msg = createMessage();
    const form = el("form", "space-y-3");
    const name = inputField("姓名", { type: "text", required: true, autocomplete: "name", maxLength: 50 });
    const emailField = inputField("Email", { type: "email", required: true, autocomplete: "email", maxLength: 254 });
    const pw = passwordField(`密碼（至少 ${PASSWORD_MIN_LENGTH} 個字元）`, "new-password");
    pw.input.minLength = PASSWORD_MIN_LENGTH;

    // 先同意個資告知，才能填資料、建立帳號
    const fields = el("fieldset", "space-y-3 disabled:opacity-50");
    fields.disabled = true;
    const submit = el("button", "btn-primary w-full", "建立帳號");
    submit.type = "submit";
    fields.append(name.label, emailField.label, pw.wrap, submit);
    const consent = createConsentField({
      onChange: (agreed) => {
        fields.disabled = !agreed;
        if (agreed) name.input.focus();
      },
    });

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      msg.clear();
      if (!consent.isAgreed()) return;
      const email = emailField.input.value.trim();
      if (!name.input.value.trim()) {
        msg.show("請輸入姓名");
        return;
      }
      withBusy(submit, "建立中…", async () => {
        try {
          const { emailSent } = await registerWithEmail({ name: name.input.value.trim(), email, password: pw.input.value });
          renderEmailLogin({
            email,
            notice: emailSent
              ? `帳號建立好了！驗證信已經寄到 ${email}，請點信裡的連結完成驗證，再回來這裡登入。\n沒看到信的話，請找一下垃圾郵件。`
              : "帳號建立好了，但驗證信沒有寄成功。請在這裡登入一次，就可以重新寄送。",
          });
        } catch (err) {
          msg.show(loginErrorMessage(err) || "註冊失敗，請再試一次。");
        }
      });
    });

    form.append(
      el("p", "text-sm text-gray-600", "建立帳號前，請先閱讀並同意個人資料告知。"),
      consent.element,
      fields,
      msg.node,
      button(LINK, "已經有帳號？返回登入", () => renderEmailLogin())
    );
    panel.replaceChildren(form);
  }

  function renderNotVerified(email, resend) {
    const msg = createMessage();
    const resendBtn = button("btn-primary w-full", "重新寄送驗證信", () => {
      msg.clear();
      withBusy(resendBtn, "寄送中…", async () => {
        try {
          await resend();
          msg.show("已經重新寄出，請到信箱收信。", true);
        } catch (e) {
          msg.show(loginErrorMessage(e) || "寄送失敗，請稍後再試。");
        }
      });
    });
    panel.replaceChildren(
      el("p", "text-sm text-gray-700", `這個帳號的信箱還沒驗證。請到 ${email} 收信，點信裡的連結，再回來登入。沒看到信的話，請找一下垃圾郵件。`),
      resendBtn,
      msg.node,
      button(LINK, "驗證好了，返回登入", () => renderEmailLogin({ email }))
    );
  }

  function renderReset(email) {
    const msg = createMessage();
    const form = el("form", "space-y-3");
    const emailField = inputField("Email", { type: "email", required: true, autocomplete: "email", maxLength: 254, value: email });
    const submit = el("button", "btn-primary w-full", "寄送重設密碼信");
    submit.type = "submit";
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      msg.clear();
      withBusy(submit, "寄送中…", async () => {
        try {
          await requestPasswordReset(emailField.input.value.trim());
          msg.show("如果這個 Email 有註冊過，重設密碼的信已經寄出，請到信箱收信。沒看到信的話，請找一下垃圾郵件。", true);
        } catch (err) {
          msg.show(loginErrorMessage(err) || "寄送失敗，請稍後再試。");
        }
      });
    });
    form.append(
      el("p", "text-sm text-gray-600", "輸入註冊時用的 Email，我們會寄一封信讓你重新設定密碼。"),
      emailField.label,
      submit,
      msg.node,
      button(LINK, "返回登入", () => renderEmailLogin({ email: emailField.input.value.trim() }))
    );
    panel.replaceChildren(form);
  }

  // Google 在 App 內建瀏覽器裡不能用，直接打開 Email 分頁
  showTab(detectInAppBrowser() ? "email" : "google");
}

// 第一次登入、還沒有會員資料時：同意個資告知才建立帳號。回傳 Promise<boolean>。
export function askConsent(user) {
  return new Promise((resolve) => {
    const finish = (agreed) => {
      dialog.close();
      resolve(agreed);
    };
    const dialog = openDialog("建立帳號前請先同意", () => finish(false));
    const agree = button("btn-primary disabled:opacity-50", "同意並建立帳號", () => finish(true));
    agree.disabled = true;
    const consent = createConsentField({
      onChange: (agreed) => {
        agree.disabled = !agreed;
      },
    });
    const actions = el("div", "flex justify-end items-center gap-4");
    actions.append(button("text-sm text-gray-500 underline", "取消", () => finish(false)), agree);
    dialog.content.append(
      el("p", "text-sm text-gray-700", `你是第一次用 ${user.email || "這個帳號"} 登入。同意之前，我們不會建立你的會員資料。`),
      consent.element,
      actions
    );
  });
}
