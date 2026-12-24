// 建立帳號、填寫個人資料前要先看過並同意的「個人資料蒐集、處理及利用告知」。
// 內容依官網 https://www.lumifarm.org/privacy/ 整理成報名系統會用到的部分；
// 官網那頁改了，這裡也要一起改，並把 PRIVACY_NOTICE_VERSION 換成新的日期
// （會員同意的是哪一版，會跟同意時間一起存在 users/{uid}）。
export const PRIVACY_NOTICE_VERSION = "2026-12-24.3";
export const PRIVACY_NOTICE_TITLE = "個人資料蒐集、處理及利用告知";
export const PRIVACY_PAGE_URL = "https://www.lumifarm.org/privacy/";

const SECTIONS = [
  ["一、誰在蒐集你的資料", ["光農合作社群（Luminous Farmer’s Network）。有任何個資問題，請寫信到 info@lumifarm.org。"]],
  [
    "二、蒐集哪些資料、用在哪裡",
    [
      "帳號資料：用 Google 登入時，是你 Google 帳號的名稱、Email、大頭貼；用 Email 註冊時，是你填的姓名與 Email。用來辨認會員身分、寄送報名成功與活動通知。",
      "用 Email 註冊的密碼由 Google Firebase 加密保存，光農看不到你的密碼。",
      "投保資料：真實姓名、身分證字號、出生年月日（含你代為報名的同行孩童）。建立帳號時不需要提供，之後在「資料維護」或報名時才填寫，只用於辦理活動保險。",
      "報名紀錄：報名的活動、報名問題的回答、繳費狀態與匯款備註、報到、取消紀錄與活動評價。用來管理名額、確認繳費、計算出席與折扣券、改善活動。",
    ],
  ],
  [
    "三、使用的期間、地區、對象與方式",
    [
      "期間：保存到你要求刪除為止；已辦理的保險或依法需要保存的紀錄除外。",
      "地區：資料存放在 Google Firebase 雲端資料庫，伺服器可能位於台灣以外。通知信經由 Cloudflare 與 EmailJS 寄送。",
      "對象：只有光農的主辦方看得到；投保資料只提供給承辦該場活動保險的保險公司。除了法律要求和下面列出的情況，不會提供給其他人、不販售，也不用在行銷或廣告。",
      "活動照片、影片：用在活動紀錄、光農的網站與社群貼文。不想入鏡請告訴現場工作人員，一樣可以參加。",
      "只有標示「慈濟基金會青年公益實踐計畫支持」的活動：現場簽到表（只有簽名）與活動照片、影片還會提供給慈濟基金會，用於計畫核銷、成果和宣傳。其他活動不會提供。",
      "方式：以電子郵件聯絡你，以及在報名系統處理報名、繳費與報到。",
    ],
  ],
  [
    "四、你的權利",
    [
      "依《個人資料保護法》第 3 條，你可以要求查詢或閱覽、製給複本、補充或更正、停止蒐集處理或利用，以及刪除你的個人資料。投保資料可以隨時在「資料維護」自己修改，其他請求請寫信到 info@lumifarm.org。",
    ],
  ],
  [
    "五、不提供資料會怎樣",
    [
      "你可以自由決定是否提供。不同意這份告知就無法建立帳號；沒有填寫投保資料，就無法報名活動，但仍然可以瀏覽活動內容。",
    ],
  ],
  ["六、15 歲以下的孩童", ["15 歲以下的孩童請由家長或監護人代為報名、代為提供資料，並代為行使上面的各項權利。"]],
];

// 開一個視窗顯示告知全文
export function showPrivacyNotice() {
  const overlay = document.createElement("div");
  overlay.className = "fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50";
  const box = document.createElement("div");
  box.className = "card rounded-xl max-w-lg w-full p-6 flex flex-col max-h-[90vh]";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-label", PRIVACY_NOTICE_TITLE);

  const h = document.createElement("h2");
  h.className = "text-lg font-bold text-gray-800 mb-3";
  h.textContent = PRIVACY_NOTICE_TITLE;

  const body = document.createElement("div");
  body.className = "overflow-y-auto text-sm text-gray-700 space-y-3 pr-1";
  body.tabIndex = 0;
  SECTIONS.forEach(([title, lines]) => {
    const st = document.createElement("h3");
    st.className = "font-bold text-gray-800";
    st.textContent = title;
    body.appendChild(st);
    lines.forEach((line) => {
      const p = document.createElement("p");
      p.textContent = line;
      body.appendChild(p);
    });
  });
  const more = document.createElement("a");
  more.href = PRIVACY_PAGE_URL;
  more.target = "_blank";
  more.rel = "noopener";
  more.className = "underline text-emerald-700 inline-block";
  more.textContent = "到官網看完整的「隱私權與個資保護」";
  body.appendChild(more);

  const close = document.createElement("button");
  close.type = "button";
  close.className = "btn-primary text-sm w-full mt-4";
  close.textContent = "我看完了";

  const opener = document.activeElement;
  function dismiss() {
    document.removeEventListener("keydown", onKey, true);
    overlay.remove();
    opener?.focus?.();
  }
  // 用 capture 並擋住後續處理：Esc 只關這一層，不會連後面的登入視窗一起關掉
  function onKey(e) {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    dismiss();
  }
  document.addEventListener("keydown", onKey, true);
  close.addEventListener("click", dismiss);

  box.append(h, body, close);
  overlay.appendChild(box);
  document.body.appendChild(overlay);
  body.focus();
}

// 同意區塊：要先點開看過全文，才能勾選。回傳 { element, isAgreed }。
export function createConsentField({ onChange = () => {} } = {}) {
  const element = document.createElement("div");
  element.className = "space-y-1";

  const open = document.createElement("button");
  open.type = "button";
  open.className = "text-sm underline font-bold text-emerald-700 text-left";
  open.textContent = `點此閱讀《${PRIVACY_NOTICE_TITLE}》`;

  const label = document.createElement("label");
  label.className = "flex items-start gap-2 text-sm text-gray-500";
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.className = "mt-1";
  checkbox.disabled = true;
  const text = document.createElement("span");
  text.textContent = `我已閱讀並同意《${PRIVACY_NOTICE_TITLE}》`;
  label.append(checkbox, text);

  const hint = document.createElement("p");
  hint.className = "text-xs text-gray-500";
  hint.textContent = "請先點開閱讀全文，才能勾選同意。";

  open.addEventListener("click", () => {
    showPrivacyNotice();
    checkbox.disabled = false;
    label.classList.replace("text-gray-500", "text-gray-800");
    hint.classList.add("hidden");
  });
  checkbox.addEventListener("change", () => onChange(checkbox.checked));

  element.append(open, label, hint);
  return { element, isAgreed: () => checkbox.checked };
}
