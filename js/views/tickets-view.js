import { auth } from "../firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.13.0/firebase-auth.js";
import { getMyTickets, renderTicketQRCode, getMyStats, paymentStatusLabel } from "../tickets.js";
import { BANK_INFO, submitPaymentNotice, paymentDeadlineOf, formatDeadline } from "../payment.js";
import { requestCancellation, calcRefundPercent, canCancelDirectly, cancelRegistrationDirectly } from "../events.js";
import { getMyPointsBalance, getMyPointsHistory } from "../workPoints.js";
import { getMyCoupons, DISCOUNT_PERCENT } from "../discounts.js";
import { notifyAdmin } from "../notify.js";
import { courseStatusHtml } from "../courseStatus.js";
import { eventDateText } from "../eventInfo.js";
import { sponsorLineHtml } from "../sponsors.js";
import { companionsOf, ticketAmount } from "../companions.js";
import { saveOfflineTickets, loadOfflineTickets } from "../offlineTickets.js";

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function eventDateOf(t) {
  const raw = t.event?.date;
  if (!raw) return null;
  return raw.toDate ? raw.toDate() : new Date(raw);
}

// 折扣是報名當下自動套用、存在票券的 discountApplied 上，這裡只根據
// 那個結果重算金額給使用者看，折扣百分比不會另外存在票券裡（目前全站
// 只有一種折扣），跟 discounts.js 的常數保持同一份。
function finalPriceOf(t) {
  return ticketAmount(t.event?.price, t);
}

// 票券上列出同行孩童（姓名是會員自己輸入的，要 escape）
function companionsHtml(t) {
  const kids = companionsOf(t);
  if (kids.length === 0) return "";
  return `<p class="text-sm text-gray-700 mt-2">👧 同行孩童 ${kids.length} 位：${escapeHtml(
    kids.map((c) => c.name).join("、")
  )}<span class="text-xs text-gray-500">（報到時跟你用同一張票券；如需修改孩童資料請聯絡主辦單位）</span></p>`;
}

function paymentSectionHtml(t) {
  if (t.paymentStatus === "unpaid") {
    return `
      <div class="mt-3 border-t pt-3 text-sm text-gray-700">
        <p class="text-xs text-gray-500 mb-1">匯款資訊</p>
        <p>${BANK_INFO.bankName}　帳號：${BANK_INFO.account}　戶名：${BANK_INFO.accountName}</p>
        ${
          t.discountApplied
            ? `<p class="mt-1 text-lime-700">已套用出席折扣券（${100 - DISCOUNT_PERCENT}折）</p>`
            : ""
        }
        <p class="mt-1">應繳金額：NT$${finalPriceOf(t)}${
          companionsOf(t).length ? `（含同行孩童 ${companionsOf(t).length} 位）` : ""
        }</p>
        ${paymentDeadlineHtml(t)}
        <input
          type="text"
          id="note-${t.id}"
          placeholder="匯款帳號後五碼（選填，方便對帳）"
          class="w-full border rounded-lg p-2 text-sm mt-2"
        />
        <button data-ticket-id="${t.id}" class="btn-pay-notify btn-primary text-sm mt-2">
          我已完成匯款，通知確認
        </button>
      </div>`;
  }
  if (t.paymentStatus === "pending") {
    return `<p class="text-sm text-gray-500 mt-2">已收到你的匯款通知，主辦方核對後會將狀態改為已繳費。</p>`;
  }
  return "";
}

function paymentDeadlineHtml(t) {
  const deadline = paymentDeadlineOf(t.createdAt, t.event?.date);
  const overdue = Date.now() > deadline.getTime();
  return overdue
    ? `<p class="mt-1 font-bold text-red-600">⚠️ 已超過繳費期限（${formatDeadline(deadline)}），名額可能會被釋出，請盡快完成匯款或與主辦單位聯繫。</p>`
    : `<p class="mt-1 font-bold text-amber-700">請於 ${formatDeadline(deadline)} 前完成匯款（報名後三天內），逾期名額會釋出。</p>`;
}

const CANCELLATION_POLICY_LINES = [
  "・活動開始前 7 天（含）以上申請取消：全額退款，但會先扣除轉帳手續費",
  "・活動開始前 3～6 天申請取消：退款 50%",
  "・活動開始前不足 3 天申請取消：恕不退款",
];

// 這裡只負責把百分比轉成文字說明，實際門檻只在 events.js 的
// calcRefundPercent 裡定義一份，避免兩邊各寫一次天數判斷、日後改政策漏改。
function refundTierText(percent) {
  if (percent >= 100) return "全額退款（會另外扣除轉帳手續費）";
  if (percent >= 50) return "退款 50%";
  return "恕不退款";
}

// 取消前一定要先看過這個須知才能送出，內容是純文字組成、不涉及使用者輸入，
// 用 innerHTML 沒有風險。
function showCancelModal({ eventTitle, daysLeft, refundPercent, onConfirm }) {
  const overlay = document.createElement("div");
  overlay.className = "fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50";

  const box = document.createElement("div");
  box.className = "card rounded-xl max-w-md w-full p-6";
  box.innerHTML = `
    <h2 class="text-lg font-bold text-gray-800 mb-2">活動取消須知</h2>
    <p class="text-sm text-gray-700 mb-2">活動：${escapeHtml(eventTitle || "")}</p>
    <pre class="text-xs text-gray-600 whitespace-pre-wrap bg-gray-50 rounded-lg p-3 mb-3">${CANCELLATION_POLICY_LINES.join("\n")}</pre>
    <p class="text-sm font-bold text-gray-800 mb-2">
      ${
        daysLeft === null
          ? "活動時間未定"
          : `距離活動開始還有 ${Math.max(0, Math.floor(daysLeft))} 天，依政策你適用：${refundTierText(refundPercent)}`
      }
    </p>
    <p class="text-xs text-gray-500 mb-4">送出後需經主辦方審核；審核通過前活動仍照常進行、尚未退費，主辦方駁回的話票券會恢復正常。</p>`;

  const btnRow = document.createElement("div");
  btnRow.className = "flex gap-3 justify-end";

  const backBtn = document.createElement("button");
  backBtn.className = "text-sm text-gray-500 underline";
  backBtn.textContent = "返回";
  backBtn.addEventListener("click", () => overlay.remove());

  const confirmBtn = document.createElement("button");
  confirmBtn.className = "btn-danger text-sm";
  confirmBtn.textContent = "送出取消申請";
  confirmBtn.addEventListener("click", async () => {
    confirmBtn.disabled = true;
    confirmBtn.textContent = "處理中...";
    try {
      await onConfirm();
      overlay.remove();
      alert("已送出取消申請，主辦方審核前活動仍會照常進行、尚未退費，請留意「我的票券」的狀態更新。");
    } catch (e) {
      alert("送出失敗：" + e.message);
      confirmBtn.disabled = false;
      confirmBtn.textContent = "送出取消申請";
    }
  });

  btnRow.append(backBtn, confirmBtn);
  box.appendChild(btnRow);
  overlay.appendChild(box);
  document.body.appendChild(overlay);
}

export function renderTickets(container) {
  container.innerHTML = `
    <div class="max-w-3xl mx-auto">
      <p id="login-prompt" class="hidden text-center text-gray-500 py-16">請先登入以查看你的個人中心與票券。</p>
      <div id="offline-banner" class="hidden mb-4"></div>
      <h2 class="text-xl font-bold text-gray-800 mb-3">🎫 我的票券</h2>
      <div id="ticket-list" class="hidden space-y-4"></div>

      <h2 id="ticket-history-heading" class="hidden text-xl font-bold text-gray-500 mt-10 mb-3">已結束或已取消的活動</h2>
      <div id="ticket-history-list" class="space-y-4"></div>

      <section id="profile-section" class="hidden mt-10"></section>
    </div>`;

  const profileSection = container.querySelector("#profile-section");
  const ticketList = container.querySelector("#ticket-list");
  const historyHeading = container.querySelector("#ticket-history-heading");
  const historyList = container.querySelector("#ticket-history-list");
  const loginPrompt = container.querySelector("#login-prompt");
  const offlineBanner = container.querySelector("#offline-banner");

  // 收訊不好、連不上資料庫時：改用這支手機上次存下來的票券顯示 QR Code。
  // 回傳 false 代表手機裡也沒有存過票券，沒辦法顯示離線版。
  function renderOffline(user) {
    const saved = loadOfflineTickets(user.uid);
    if (!saved) return false;
    const now = Date.now();
    const tickets = saved.tickets.filter((t) => !t.date || new Date(t.date).getTime() > now - 24 * 60 * 60 * 1000);

    offlineBanner.classList.remove("hidden");
    offlineBanner.innerHTML = "";
    const box = document.createElement("div");
    box.className = "bg-amber-50 border border-amber-300 rounded-xl p-4 text-sm text-amber-800";
    const msg = document.createElement("p");
    msg.textContent = `📶 目前連不上網路（或收訊不佳），先顯示這支手機在 ${new Date(saved.savedAt).toLocaleString(
      "zh-TW"
    )} 存下的票券。報到時直接出示 QR Code 即可；繳費、取消等操作請等網路恢復後再進行。`;
    const retry = document.createElement("button");
    retry.type = "button";
    retry.className = "mt-2 underline font-bold";
    retry.textContent = "重新連線";
    retry.addEventListener("click", () => render(user));
    box.append(msg, retry);
    offlineBanner.appendChild(box);

    profileSection.classList.add("hidden");
    historyHeading.classList.add("hidden");
    historyList.innerHTML = "";
    ticketList.classList.remove("hidden");
    ticketList.innerHTML = "";
    if (tickets.length === 0) {
      ticketList.innerHTML = `<p class="text-gray-500 text-center py-8">手機裡沒有存到進行中的票券</p>`;
      return true;
    }
    tickets.forEach((t) => {
      const card = document.createElement("div");
      card.className = "card rounded-xl p-5 flex flex-col md:flex-row gap-4 items-start";
      const qr = document.createElement("div");
      qr.className = "ticket-qr shrink-0";
      const info = document.createElement("div");
      const title = document.createElement("h3");
      title.className = "font-bold text-gray-800";
      title.textContent = t.title;
      const meta = document.createElement("p");
      meta.className = "text-sm text-gray-500";
      meta.textContent = `${t.date ? eventDateText(new Date(t.date)) : "時間未定"} · ${t.location}`;
      info.append(title, meta);
      if (t.companions?.length) {
        const kids = document.createElement("p");
        kids.className = "text-sm text-gray-700 mt-2";
        kids.textContent = `👧 同行孩童 ${t.companions.length} 位：${t.companions.join("、")}`;
        info.appendChild(kids);
      }
      card.append(qr, info);
      ticketList.appendChild(card);
      renderTicketQRCode(qr, t);
    });
    return true;
  }

  function wirePaymentButtons(tickets, user) {
    ticketList.querySelectorAll(".btn-pay-notify").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const ticketId = btn.dataset.ticketId;
        const ticket = tickets.find((t) => t.id === ticketId);
        const noteInput = ticketList.querySelector(`#note-${ticketId}`);
        const note = noteInput ? noteInput.value.trim() : "";

        btn.disabled = true;
        btn.textContent = "處理中...";
        try {
          await submitPaymentNotice(ticketId, note);
          alert("已記錄你的匯款通知，狀態改為「待確認中」，主辦方會在主辦專區看到你填寫的後五碼並核對，不用另外寄信。");
          // 通知只是提醒主辦方去看後台，失敗也不影響已經成功送出的繳費通知，
          // 所以特意不 await、不擋住後面的畫面更新。
          notifyAdmin({
            noticeType: "會員回報已完成匯款，待確認",
            eventTitle: ticket?.event?.title,
            memberName: user.displayName,
            memberEmail: user.email,
            detail: `匯款後五碼／備註：${note || "（未填寫）"}`,
          });
          render(user);
        } catch (e) {
          alert("通知失敗：" + e.message);
          btn.disabled = false;
          btn.textContent = "我已完成匯款，通知確認";
        }
      });
    });
  }

  function wireDirectCancelButtons(tickets, user) {
    ticketList.querySelectorAll(".btn-cancel-direct").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const ticket = tickets.find((t) => t.id === btn.dataset.cancelId);
        if (!ticket) return;
        const isFree = !ticket.event?.price || ticket.event.price <= 0;
        const msg = isFree
          ? `確定要取消「${ticket.event?.title || ""}」的報名嗎？\n這是免費活動，取消後會直接釋出名額。`
          : `確定要取消「${ticket.event?.title || ""}」的報名嗎？\n你還沒有繳費，取消後會直接釋出名額，不需要主辦方審核。\n\n如果你其實已經匯款了，請不要按這裡，改用「我已完成匯款，通知確認」。`;
        if (!confirm(msg)) return;

        btn.disabled = true;
        btn.textContent = "取消中...";
        try {
          await cancelRegistrationDirectly(ticket.id);
          notifyAdmin({
            noticeType: isFree ? "會員已自行取消報名（免費活動）" : "會員已自行取消報名（尚未繳費）",
            eventTitle: ticket.event?.title,
            memberName: user.displayName,
            memberEmail: user.email,
            detail: "尚未收到款項，已直接取消並釋出名額，不需要處理退款。",
          });
          alert("已取消報名。之後如果想參加，可以再重新報名。");
          render(user);
        } catch (e) {
          alert("取消失敗：" + e.message);
          btn.disabled = false;
          btn.textContent = "取消報名";
        }
      });
    });
  }

  function wireCancelButtons(tickets, user) {
    ticketList.querySelectorAll(".btn-cancel-ticket").forEach((btn) => {
      btn.addEventListener("click", () => {
        const ticket = tickets.find((t) => t.id === btn.dataset.cancelId);
        if (!ticket) return;
        const eventDate = eventDateOf(ticket);
        const daysLeft = eventDate ? (eventDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24) : null;
        const refundPercent = eventDate ? calcRefundPercent(eventDate) : 0;

        showCancelModal({
          eventTitle: ticket.event?.title || "",
          daysLeft,
          refundPercent,
          onConfirm: async () => {
            await requestCancellation(ticket.id);
            notifyAdmin({
              noticeType: "會員申請取消報名，待審核",
              eventTitle: ticket.event?.title,
              memberName: user.displayName,
              memberEmail: user.email,
              detail: `依目前時間試算的退款比例：${refundPercent}%`,
            });
            render(user);
          },
        });
      });
    });
  }

  function ticketCardHtml(t, isPast) {
    if (t.isCancelled) {
      return `
      <div class="card rounded-xl p-5 opacity-75">
        <h3 class="text-lg font-bold text-gray-800">${
          t.event ? `<a href="#/event?id=${encodeURIComponent(t.eventId)}" class="hover:underline">${escapeHtml(t.event.title || "")}</a>` : "活動已刪除"
        }</h3>
        <p class="text-sm text-gray-500">${eventDateText(t.event?.date)} · ${escapeHtml(t.event?.location || "")}</p>
        <div class="flex flex-wrap gap-2 mt-2">
          <span class="badge badge-red">${t.cancelledBy === "admin" ? "已由主辦單位取消" : "已取消"}</span>
        </div>
        ${t.cancelledBy === "admin" && t.cancelReason ? `<p class="text-sm text-gray-600 mt-2">取消原因：${escapeHtml(t.cancelReason)}</p>` : ""}
        ${
          (t.cancelledBy === "admin" || t.cancelledBy === "self") && !t.refundPercent
            ? ""
            : `<p class="text-sm text-gray-500 mt-2">退款比例：${t.refundPercent ?? 0}%</p>`
        }
      </div>`;
    }

    const pay = paymentStatusLabel(t.paymentStatus);
    const cancelPending = t.cancelRequestStatus === "pending";

    let actionHtml;
    if (t.isCheckedIn) {
      actionHtml = `<a href="#/review?eventId=${t.eventId}" class="tap-link mt-3 text-sm text-emerald-700 underline">填寫活動評價</a>`;
    } else if (cancelPending) {
      actionHtml = `<p class="text-sm text-yellow-700 mt-3">取消申請審核中，主辦方確認前活動仍照常進行，尚未退費。</p>`;
    } else if (isPast) {
      actionHtml = `<p class="text-sm text-gray-500 mt-3">活動已結束</p>`;
    } else if (canCancelDirectly(t, t.event)) {
      // 還沒付錢（未繳費或免費活動）可以直接取消，不用等主辦方審核
      actionHtml = `<button data-cancel-id="${t.id}" class="btn-cancel-direct tap-link mt-3 text-sm text-red-600 underline">取消報名</button>`;
    } else {
      actionHtml = `<button data-cancel-id="${t.id}" class="btn-cancel-ticket tap-link mt-3 text-sm text-red-600 underline">申請取消報名</button>`;
    }

    const isLaborExchange = (t.event?.tags || []).includes("labor-exchange");
    const workFormHtml =
      isLaborExchange && !t.isCancelled
        ? `<div class="mt-2 bg-lime-50 border border-lime-300 rounded-lg p-2 text-xs text-lime-800">
            這是換工活動，出席並完成工作後，主辦方確認 OK 就會直接登記換工點數，不需要另外上傳照片。
          </div>`
        : "";

    return `
      <div class="card rounded-xl p-5 flex flex-col md:flex-row gap-4 items-start">
        <div id="qr-${t.id}" class="ticket-qr shrink-0"></div>
        <div class="flex-1 w-full">
          <h3 class="text-lg font-bold text-gray-800">${
            t.event ? `<a href="#/event?id=${encodeURIComponent(t.eventId)}" class="hover:underline">${escapeHtml(t.event.title || "")}</a>` : "活動已刪除"
          }</h3>
          <p class="text-sm text-gray-500">${eventDateText(t.event?.date)} · ${escapeHtml(t.event?.location || "")}</p>
          <div class="flex flex-wrap gap-2 mt-2">
            <span class="badge ${pay.cls}">${pay.text}</span>
            <span class="badge ${t.isCheckedIn ? "badge-blue" : "badge-gray"}">
              ${t.isCheckedIn ? "已報到" : "尚未報到"}
            </span>
            ${cancelPending ? `<span class="badge badge-yellow">取消審核中</span>` : ""}
          </div>
          ${!isPast && courseStatusHtml(t.event) ? `<div class="mt-2">${courseStatusHtml(t.event)}</div>` : ""}
          ${sponsorLineHtml(t.event) ? `<div class="mt-2">${sponsorLineHtml(t.event)}</div>` : ""}
          ${companionsHtml(t)}
          ${workFormHtml}
          ${
            t.registrationAnswer
              ? `<p class="text-xs text-gray-500 mt-2">你的報名回覆：${escapeHtml(t.registrationAnswer)}</p>`
              : ""
          }
          ${cancelPending || isPast ? "" : paymentSectionHtml(t)}
          ${actionHtml}
        </div>
      </div>`;
  }

  // 每次重新載入都有一個編號，比較慢回來的舊結果不會蓋掉新的畫面
  let renderSeq = 0;
  const OFFLINE_FALLBACK_MS = 8000;

  async function render(user) {
    const seq = ++renderSeq;
    if (!user) {
      offlineBanner.classList.add("hidden");
      profileSection.classList.add("hidden");
      ticketList.classList.add("hidden");
      loginPrompt.classList.remove("hidden");
      return;
    }
    loginPrompt.classList.add("hidden");

    if (!navigator.onLine && renderOffline(user)) return;

    // 收訊很差時資料庫可能一直轉圈：8 秒還沒載入完就先顯示存下來的票券，
    // 之後真的載入完成會自動換成最新的畫面
    const timer = setTimeout(() => {
      if (seq === renderSeq) renderOffline(user);
    }, OFFLINE_FALLBACK_MS);
    try {
      await renderOnline(user, seq);
    } catch (e) {
      console.warn("載入票券失敗：", e);
      if (seq === renderSeq && !renderOffline(user)) {
        ticketList.classList.remove("hidden");
        ticketList.innerHTML = `<p class="text-red-600 text-center py-8">票券載入失敗，請確認網路連線後重新整理頁面。</p>`;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  async function renderOnline(user, seq) {
    profileSection.classList.remove("hidden");
    ticketList.classList.remove("hidden");

    const [stats, pointsBalance, pointsHistory, coupons] = await Promise.all([
      getMyStats(),
      getMyPointsBalance(),
      getMyPointsHistory(),
      getMyCoupons(),
    ]);
    if (seq !== renderSeq) return;
    const unusedCouponCount = coupons.filter((c) => c.status === "unused").length;
    const pointsHistoryHtml =
      pointsHistory.length > 0
        ? pointsHistory
            .map((tx) => {
              const time = tx.createdAt?.toDate ? tx.createdAt.toDate().toLocaleDateString("zh-TW") : "";
              return `<li class="flex items-center justify-between py-1">
                <span class="text-gray-600">${time}　${tx.reason || "（無說明）"}</span>
                <span class="font-bold ${tx.points >= 0 ? "text-emerald-600" : "text-red-600"}">${
                tx.points >= 0 ? `+${tx.points}` : tx.points
              }</span>
              </li>`;
            })
            .join("")
        : `<li class="text-gray-400 py-1">尚無點數紀錄</li>`;

    profileSection.innerHTML = `
      <div class="flex items-center gap-4">
        <img src="${escapeHtml(user.photoURL || "assets/icons/icon-192.png")}" alt="" class="w-16 h-16 rounded-full border" />
        <div>
          <p class="text-xl font-bold">${escapeHtml(user.displayName || "")}</p>
          <p class="text-sm text-gray-500">${escapeHtml(user.email || "")}</p>
        </div>
      </div>
      <div class="grid grid-cols-2 sm:grid-cols-6 gap-3 mt-4 text-center">
        <div class="card rounded-lg p-3">
          <p class="text-2xl font-bold text-emerald-600">${stats.total}</p>
          <p class="text-xs text-gray-500">總報名次數</p>
        </div>
        <div class="card rounded-lg p-3">
          <p class="text-2xl font-bold text-emerald-600">${stats.attended}</p>
          <p class="text-xs text-gray-500">實際出席次數</p>
        </div>
        <div class="card rounded-lg p-3">
          <p class="text-2xl font-bold text-emerald-600">${stats.cancelled}</p>
          <p class="text-xs text-gray-500">取消次數</p>
        </div>
        <div class="card rounded-lg p-3">
          <p class="text-2xl font-bold text-emerald-600">${stats.rate}%</p>
          <p class="text-xs text-gray-500">出席率</p>
        </div>
        <div class="card rounded-lg p-3">
          <p class="text-2xl font-bold text-lime-700">${pointsBalance}</p>
          <p class="text-xs text-gray-500">換工點數</p>
        </div>
        <div class="card rounded-lg p-3">
          <p class="text-2xl font-bold text-amber-600">${unusedCouponCount}</p>
          <p class="text-xs text-gray-500">可用折扣券</p>
        </div>
      </div>
      ${
        unusedCouponCount > 0
          ? `<p class="text-xs text-gray-500 mt-2">下次報名付費活動會自動套用一張折扣券，不用另外操作；不能跟其他優惠併用。</p>`
          : ""
      }
      <details class="mt-2">
        <summary class="text-sm text-gray-500 cursor-pointer">換工點數紀錄</summary>
        <ul class="text-sm mt-2 card rounded-lg p-3 divide-y">${pointsHistoryHtml}</ul>
      </details>`;

    const tickets = await getMyTickets();
    if (seq !== renderSeq) return;
    offlineBanner.classList.add("hidden");
    profileSection.classList.remove("hidden");
    if (tickets.length === 0) {
      ticketList.innerHTML = `<p class="text-gray-500 text-center py-8">尚無報名紀錄</p>`;
      historyHeading.classList.add("hidden");
      historyList.innerHTML = "";
      return;
    }

    // 依活動日期新到舊排序，再依「是否已取消」或「活動日期已過」拆成
    // 現有票券跟「已結束或已取消」兩區，後者獨立放在下面。
    const now = new Date();
    const sorted = [...tickets].sort((a, b) => {
      const da = eventDateOf(a) || new Date(0);
      const db = eventDateOf(b) || new Date(0);
      return db - da;
    });
    const isHistory = (t) => {
      if (t.isCancelled) return true;
      const d = eventDateOf(t);
      return d ? d < now : false;
    };
    const activeTickets = sorted.filter((t) => !isHistory(t));
    const historyTickets = sorted.filter(isHistory);

    ticketList.innerHTML =
      activeTickets.length > 0
        ? activeTickets.map((t) => ticketCardHtml(t, false)).join("")
        : `<p class="text-gray-500 text-center py-8">目前沒有進行中的報名</p>`;

    if (historyTickets.length > 0) {
      historyHeading.classList.remove("hidden");
      historyList.innerHTML = historyTickets.map((t) => ticketCardHtml(t, true)).join("");
    } else {
      historyHeading.classList.add("hidden");
      historyList.innerHTML = "";
    }

    activeTickets.forEach((t) => {
      const el = ticketList.querySelector(`#qr-${t.id}`);
      if (el) renderTicketQRCode(el, t);
    });
    historyTickets.forEach((t) => {
      if (t.isCancelled) return;
      const el = historyList.querySelector(`#qr-${t.id}`);
      if (el) renderTicketQRCode(el, t);
    });

    wirePaymentButtons(activeTickets, user);
    wireCancelButtons(activeTickets, user);
    wireDirectCancelButtons(activeTickets, user);
    saveOfflineTickets(user.uid, activeTickets);
  }

  const unsubscribe = onAuthStateChanged(auth, render);
  return () => unsubscribe();
}
