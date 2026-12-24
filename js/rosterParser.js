// 據點名冊的解析與檢查（不碰畫面、也不碰資料庫）。
// 欄位跟「據點報名名冊」Excel 範本的「名冊」分頁一致，檢查規則也跟範本的「檢查結果」欄一致。
export const ROLES = ["長輩", "志工", "據點人員"];
export const MEALS = ["葷食", "蛋奶素", "全素"];

const COLUMNS = {
  name: "姓名",
  role: "身分",
  nationalId: "身分證字號",
  year: "出生年民國",
  month: "月",
  day: "日",
  meal: "餐食",
  avoidFoods: "不能吃的食物",
  emergencyName: "緊急聯絡人",
  emergencyPhone: "緊急聯絡人電話",
  consent: "同意書",
  photo: "照片同意",
};
const LIMITS = { name: 50, avoidFoods: 60, emergencyName: 50, emergencyPhone: 30 };
const LIMIT_LABELS = { name: "姓名", avoidFoods: "不能吃的食物", emergencyName: "緊急聯絡人", emergencyPhone: "緊急聯絡人電話" };

// 全形英數字轉半形、去頭尾空白
const clean = (v) => String(v ?? "").normalize("NFKC").trim();
const headerKey = (v) => String(v ?? "").replace(/[\s*＊()（）]/g, "");

const ID_LETTERS = "ABCDEFGHJKLMNPQRSTUVXYWZIO"; // 順序就是代碼 10～35
// 身分證字號、新式居留證號：格式與檢查碼都要對，才能抓到打錯一個字的情況
export function isValidPersonalId(id) {
  if (!/^[A-Z][1289]\d{8}$/.test(id)) return false;
  const code = ID_LETTERS.indexOf(id[0]) + 10;
  const weights = [8, 7, 6, 5, 4, 3, 2, 1, 1];
  const sum = [...id.slice(1)].reduce((n, d, i) => n + Number(d) * weights[i], Math.floor(code / 10) + (code % 10) * 9);
  return sum % 10 === 0;
}

// 畫面上只顯示頭尾，不顯示完整號碼
export function maskPersonalId(id) {
  return id ? `${id.slice(0, 3)}****${id.slice(-3)}` : "";
}

// 民國年月日 → YYYY-MM-DD；日期不存在或在未來回傳空字串
function toBirthDate(year, month, day, today) {
  const [y, m, d] = [year, month, day].map(Number);
  if (![y, m, d].every(Number.isInteger) || y < 1 || y > 150) return "";
  const date = new Date(y + 1911, m - 1, d);
  if (date.getMonth() !== m - 1 || date.getDate() !== d || date > today) return "";
  return `${y + 1911}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

// 從 Excel 複製貼上的文字：欄用 Tab 分隔，含換行的儲存格會用雙引號包起來
export function parsePastedTable(text) {
  const rows = [[]];
  let cell = "";
  let quoted = false;
  const s = String(text).replace(/\r\n?/g, "\n");
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (s[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else quoted = false;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === "\t" || ch === "\n") {
      rows[rows.length - 1].push(cell);
      cell = "";
      if (ch === "\n") rows.push([]);
    } else cell += ch;
  }
  rows[rows.length - 1].push(cell);
  return rows;
}

function findHeaderRow(grid) {
  return grid.findIndex((row) => {
    const keys = row.map(headerKey);
    return keys.includes(COLUMNS.name) && keys.includes(COLUMNS.nationalId);
  });
}

// 活頁簿裡有「填寫範例」分頁，不能誤把範例匯入
export function pickRosterSheet(sheets) {
  const usable = sheets.filter((s) => !s.name.includes("範例") && findHeaderRow(s.grid) >= 0);
  return usable.find((s) => s.name.trim() === "名冊") || usable[0] || null;
}

// 名冊上方的「據點名稱：____」：標題右邊第一個有字的格子
function readSiteInfo(rows) {
  const labels = { 據點名稱: "siteName", 聯絡窗口: "contactName", 窗口電話: "contactPhone", 活動名稱: "eventName" };
  const stops = [...Object.keys(labels), "活動日期", "交件日期", "已填人數", "完成", "請補", "不同意拍照"];
  const info = { siteName: "", contactName: "", contactPhone: "", eventName: "" };
  rows.forEach((row) => {
    row.forEach((cell, i) => {
      const field = labels[headerKey(cell)];
      if (!field) return;
      const next = row.slice(i + 1).map(clean).find(Boolean) || "";
      info[field] = stops.includes(headerKey(next)) ? "" : next.slice(0, 60);
    });
  });
  return info;
}

function checkRow(raw, today) {
  const v = Object.fromEntries(Object.entries(raw).map(([k, x]) => [k, clean(x)]));
  const errors = [];
  const nationalId = v.nationalId.replace(/[\s-]/g, "").toUpperCase();
  let emergencyPhone = v.emergencyPhone;
  // Excel 把手機當數字存時，開頭的 0 會不見
  if (/^9\d{8}$/.test(emergencyPhone)) emergencyPhone = `0${emergencyPhone}`;
  const birthDate = toBirthDate(v.year, v.month, v.day, today);

  if (!v.name) errors.push("缺姓名");
  if (!v.role) errors.push("缺身分");
  else if (!ROLES.includes(v.role)) errors.push(`身分只能填${ROLES.join("、")}`);
  if (!nationalId) errors.push("缺身分證字號");
  else if (!isValidPersonalId(nationalId)) errors.push("身分證字號請再核對");
  if (!v.year || !v.month || !v.day) errors.push("缺出生年月日");
  else if (!birthDate) errors.push("出生年月日請再核對（年份填民國年）");
  if (!v.meal) errors.push("缺餐食");
  else if (!MEALS.includes(v.meal)) errors.push(`餐食只能填${MEALS.join("、")}`);
  if (!v.emergencyName) errors.push("缺緊急聯絡人");
  if (!emergencyPhone) errors.push("缺緊急聯絡人電話");
  else if (emergencyPhone.replace(/\D/g, "").length < 9) errors.push("電話請再核對");
  if (v.consent !== "已簽") errors.push("同意書未簽");
  if (!["同意", "不同意"].includes(v.photo)) errors.push("缺照片同意");
  Object.entries(LIMITS).forEach(([k, max]) => {
    if (v[k].length > max) errors.push(`${LIMIT_LABELS[k]}超過 ${max} 字`);
  });

  return {
    person: {
      name: v.name,
      role: v.role,
      nationalId,
      birthDate,
      meal: v.meal,
      avoidFoods: v.avoidFoods,
      emergencyName: v.emergencyName,
      emergencyPhone,
      photoConsent: v.photo === "同意",
    },
    errors,
  };
}

// grid → { site, rows: [{ label, person, errors }] }；整張表讀不懂時丟出錯誤
export function parseRosterGrid(grid, { today = new Date() } = {}) {
  const headerAt = findHeaderRow(grid);
  if (headerAt < 0) throw new Error("找不到名冊的標題列（姓名、身分證字號…）。請從標題列開始選取，或用光農提供的範本。");
  const keys = grid[headerAt].map(headerKey);
  const index = Object.fromEntries(Object.entries(COLUMNS).map(([k, label]) => [k, keys.indexOf(label)]));
  const missing = Object.keys(COLUMNS).filter((k) => index[k] < 0).map((k) => COLUMNS[k].replace("民國", ""));
  if (missing.length) throw new Error(`名冊少了這些欄位：${missing.join("、")}。請用最新版的範本。`);
  const orderAt = keys.indexOf("序號");

  const rows = [];
  grid.slice(headerAt + 1).forEach((cells, i) => {
    const raw = Object.fromEntries(Object.entries(index).map(([k, c]) => [k, cells[c]]));
    if (Object.values(raw).every((x) => !clean(x))) return;
    const label = (orderAt >= 0 && clean(cells[orderAt])) || String(i + 1);
    rows.push({ label, ...checkRow(raw, today) });
  });
  if (!rows.length) throw new Error("名冊裡沒有任何人的資料");

  const seen = new Map();
  rows.forEach((r) => {
    const id = r.person.nationalId;
    if (id) seen.set(id, (seen.get(id) || 0) + 1);
  });
  rows.forEach((r) => {
    if (seen.get(r.person.nationalId) > 1) r.errors.push("身分證字號重複");
  });
  return { site: readSiteInfo(grid.slice(0, headerAt)), rows };
}
