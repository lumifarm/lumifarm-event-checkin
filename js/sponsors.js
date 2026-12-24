// 計畫支持標示：活動勾選「慈濟計畫支持」後，活動列表、活動頁、票券、報名確認信都會顯示。
// 活動文件只存代號（events.sponsor）與選填的說明（events.sponsorNote），
// 支持單位的正式文字和 Logo 統一放在這裡，改一個地方全站一起更新。
//
// 標示內容（文字與 Logo）要先經支持單位審核；statement 是指定的文字，不要自行改寫。
import { escapeHtml } from "./escape.js";

export const TZUCHI_YOUTH = "tzuchi-youth";

const SPONSORS = {
  [TZUCHI_YOUTH]: {
    statement: "本計畫由慈濟基金會青年公益實踐計畫支持",
    // 拿到正式 Logo 檔後放進 assets/sponsors/，在這裡填路徑，例如：
    // { src: "assets/sponsors/tzuchi.png", alt: "慈濟基金會" },
    // { src: "assets/sponsors/fun-vision.png", alt: "FUN 大視野 想向未來" },
    logos: [],
  },
};

export const SPONSOR_NOTE_MAX_CHARS = 80;

function sponsorOf(ev) {
  return Object.hasOwn(SPONSORS, ev?.sponsor || "") ? SPONSORS[ev.sponsor] : null;
}

// 正式文字，給確認信等純文字的地方用；沒有支持單位就回傳空字串
export function sponsorStatement(ev) {
  return sponsorOf(ev)?.statement || "";
}

// 參加者因為這份支持得到什麼：主辦方有填就用填的，沒填而且活動免費就用預設句
export function sponsorNoteText(ev) {
  if (!sponsorOf(ev)) return "";
  if (ev.sponsorNote) return ev.sponsorNote;
  return Number(ev.price) > 0 ? "" : "因為有這份支持，這場活動可以免費參加。";
}

// 活動列表卡片、票券：只放一行正式文字
export function sponsorLineHtml(ev) {
  const statement = sponsorStatement(ev);
  return statement ? `<p class="sponsor-line">🤝 ${escapeHtml(statement)}</p>` : "";
}

// 活動頁：Logo、正式文字、參加者得到什麼
export function sponsorBlockHtml(ev) {
  const sponsor = sponsorOf(ev);
  if (!sponsor) return "";
  const logos = sponsor.logos
    .map((l) => `<img src="${escapeHtml(l.src)}" alt="${escapeHtml(l.alt)}" />`)
    .join("");
  const note = sponsorNoteText(ev);
  return `<section class="sponsor-block" aria-label="計畫支持單位">
    ${logos ? `<div class="sponsor-logos">${logos}</div>` : ""}
    <p class="sponsor-statement">${escapeHtml(sponsor.statement)}</p>
    ${note ? `<p class="sponsor-note">${escapeHtml(note)}</p>` : ""}
  </section>`;
}
