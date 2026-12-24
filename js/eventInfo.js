// 活動的時間、地點、講師、費用、名額：活動列表和活動頁共用，一項一行，手機上比較好讀。
import { escapeHtml } from "./escape.js";
import { seatsText } from "./courseStatus.js";

// 例：2027年4月10日 週六 上午9:30
export function eventDateText(ts) {
  if (!ts) return "時間未定";
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  const day = d.toLocaleDateString("zh-TW", { year: "numeric", month: "long", day: "numeric" });
  const weekday = d.toLocaleDateString("zh-TW", { weekday: "short" });
  const time = d.toLocaleTimeString("zh-TW", { hour: "numeric", minute: "2-digit" });
  return `${day} ${weekday} ${time}`;
}

// 免費、有名額上限的活動直接寫「還有幾位」；付費活動沿用已繳費／已報名的說明
function capacityText(ev) {
  const isFree = !ev.price || ev.price <= 0;
  if (!isFree || !ev.maxCap) return seatsText(ev);
  const left = Math.max(0, ev.maxCap - (ev.currentCount || 0));
  return left > 0 ? `名額 ${ev.maxCap} 位，還有 ${left} 位` : `名額 ${ev.maxCap} 位，已額滿`;
}

export function eventFactsHtml(ev, { isPast = false } = {}) {
  const rows = [
    ["📅", "時間", eventDateText(ev.date)],
    ["📍", "地點", ev.location],
    ["👤", "講師", ev.instructor],
    ["💰", "費用", ev.price ? `NT$${ev.price}` : "免費"],
    ["👥", "人數", `${isPast ? seatsText(ev) : capacityText(ev)}${ev.minCap ? `（最低 ${ev.minCap} 人開課）` : ""}`],
  ].filter(([, , value]) => value);
  return `<dl class="event-facts">${rows
    .map(
      ([icon, label, value]) =>
        `<div><dt><span aria-hidden="true">${icon}</span> ${label}</dt><dd>${escapeHtml(value)}</dd></div>`
    )
    .join("")}</dl>`;
}
