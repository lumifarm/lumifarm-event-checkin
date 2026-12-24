// 報到管理下方的「據點名冊報到」：點姓名報到，不用 QR Code。
// 名冊內容是據點填的，全部用 textContent 寫入。這裡不顯示身分證字號和生日。
import { listEvents } from "../events.js";
import { setSelectOptions } from "./admin-view.js";
import { eventDateText } from "../eventInfo.js";
import { listGroupParticipants, setGroupCheckIn, hasPersonalData, groupRosterErrorText } from "../groupRoster.js";

export const GROUP_CHECKIN_HTML = `
  <section id="group-checkin" class="mt-10 text-left">
    <h2 class="text-xl font-bold text-gray-800 mb-3">📋 據點名冊報到</h2>
    <label for="gc-event" class="text-sm text-gray-600 block mb-1">選擇活動</label>
    <select id="gc-event" class="w-full border rounded-lg p-2"></select>
    <label for="gc-search" class="text-sm text-gray-600 block mt-3 mb-1">找姓名或據點</label>
    <input id="gc-search" type="search" autocomplete="off" class="w-full border rounded-lg p-2" />
    <p id="gc-summary" class="font-bold text-gray-800 my-3" aria-live="polite"></p>
    <div id="gc-list" class="space-y-3"></div>
  </section>`;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function initGroupCheckin(container) {
  const $ = (id) => container.querySelector(`#gc-${id}`);
  let people = [];
  let loadSeq = 0;

  function renderPerson(p) {
    const row = el("div", `border rounded-xl p-4 ${p.isCheckedIn ? "bg-emerald-50 border-emerald-300" : "bg-white"}`);
    const top = el("div", "flex items-center justify-between gap-3");
    const info = el("div", "min-w-0 break-words"); // 姓名再長也不能把報到按鈕擠出畫面
    info.append(el("p", "text-xl font-bold text-gray-800", p.name), el("p", "text-sm text-gray-600", `${p.siteName}　${p.role}`));
    const btn = el("button", p.isCheckedIn ? "text-sm text-gray-600 underline shrink-0" : "btn-primary shrink-0", p.isCheckedIn ? "取消報到" : "報到");
    btn.type = "button";
    btn.setAttribute("aria-label", `${p.name} ${btn.textContent}`);
    btn.addEventListener("click", async () => {
      if (p.isCheckedIn && !confirm(`要取消「${p.name}」的報到嗎？`)) return;
      btn.disabled = true;
      try {
        await setGroupCheckIn(p.id, !p.isCheckedIn);
        p.isCheckedIn = !p.isCheckedIn;
        render();
      } catch (e) {
        alert("操作失敗：" + groupRosterErrorText(e));
        await load(); // 可能是別的工作人員已經點過，重新讀取最新狀態
      }
    });
    top.append(info, btn);
    row.append(top);
    if (p.isCheckedIn) row.append(el("p", "font-bold text-emerald-700 mt-1", "✅ 已報到"));
    if (p.photoConsent === false) row.append(el("p", "font-bold text-amber-800 mt-1", "🚫 不同意拍照"));

    const more = el("details", "mt-1");
    more.append(
      el("summary", "text-sm text-gray-600 cursor-pointer", "餐食、緊急聯絡人"),
      el("p", "text-sm text-gray-700", `${p.meal}${p.avoidFoods ? `，不吃：${p.avoidFoods}` : ""}`)
    );
    const phone = el("a", "tap-link text-emerald-700 underline font-bold", `📞 ${p.emergencyName} ${p.emergencyPhone}`);
    phone.href = `tel:${String(p.emergencyPhone).replace(/[^\d+]/g, "")}`;
    more.append(phone);
    row.append(more);
    return row;
  }

  function render() {
    const keyword = $("search").value.trim();
    const arrived = people.filter((p) => p.isCheckedIn).length;
    $("summary").textContent = people.length ? `已報到 ${arrived}／${people.length} 人` : "這場活動沒有據點名冊";
    const shown = people
      .filter((p) => !keyword || `${p.name} ${p.siteName}`.includes(keyword))
      .sort((a, b) => Number(a.isCheckedIn) - Number(b.isCheckedIn)); // 還沒報到的排前面
    $("list").replaceChildren(...shown.map(renderPerson));
    if (people.length && !shown.length) $("list").append(el("p", "text-gray-600", "找不到符合的人"));
  }

  async function load() {
    const seq = ++loadSeq;
    const eventId = $("event").value;
    $("list").replaceChildren();
    if (!eventId) {
      $("summary").textContent = "目前沒有任何活動";
      return;
    }
    $("summary").textContent = "載入中...";
    try {
      const list = (await listGroupParticipants(eventId)).filter(hasPersonalData);
      if (seq !== loadSeq) return;
      people = list;
      render();
    } catch (e) {
      if (seq === loadSeq) $("summary").textContent = "載入名冊失敗：" + groupRosterErrorText(e);
    }
  }

  $("event").addEventListener("change", () => {
    $("search").value = "";
    load();
  });
  $("search").addEventListener("input", render);

  return {
    async start() {
      const events = await listEvents();
      setSelectOptions(
        $("event"),
        events.map((ev) => ({ value: ev.id, label: `${ev.title || "（未命名活動）"}（${eventDateText(ev.date)}）` }))
      );
      // 預設選時間最接近現在的活動，現場打開就是今天這場
      const gap = (ev) => Math.abs((ev.date?.toMillis?.() ?? 0) - Date.now());
      const nearest = [...events].sort((a, b) => gap(a) - gap(b))[0];
      if (nearest) $("event").value = nearest.id;
      await load();
    },
  };
}
