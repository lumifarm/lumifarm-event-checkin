// 讀取 .xlsx 的文字內容（只給主辦專區匯入據點名冊用）。
// .xlsx 就是一個 zip，裡面是 XML；瀏覽器內建的 DecompressionStream 和 DOMParser
// 就能處理，所以不用另外放一個大型試算表函式庫進 vendor/。
// 檔案只在主辦方的瀏覽器裡解析，不會上傳到任何地方。
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_ENTRY_BYTES = 20 * 1024 * 1024; // 解壓縮後的上限，避免惡意壓縮檔塞爆記憶體
const MAX_ROWS = 2000;
const MAX_COLS = 60;

export const PASTE_HINT = "請用 Excel 打開名冊，選取整張「名冊」分頁後複製，再用下面的「貼上名冊內容」。";

async function inflate(bytes) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_ENTRY_BYTES) {
      await reader.cancel();
      throw new Error("檔案內容太大，不像是名冊");
    }
    chunks.push(value);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

// 從 zip 結尾的目錄找出每個檔案的位置
function zipEntries(buf) {
  const v = new DataView(buf);
  let end = buf.byteLength - 22;
  const stop = Math.max(0, end - 65535);
  while (end >= stop && v.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < stop) throw new Error("這不是 .xlsx 檔案");
  const count = v.getUint16(end + 10, true);
  let p = v.getUint32(end + 16, true);
  const entries = new Map();
  for (let i = 0; i < count; i += 1) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error("檔案格式有問題，讀不出來");
    const nameLen = v.getUint16(p + 28, true);
    entries.set(new TextDecoder().decode(new Uint8Array(buf, p + 46, nameLen)), {
      method: v.getUint16(p + 10, true),
      size: v.getUint32(p + 20, true),
      offset: v.getUint32(p + 42, true),
    });
    p += 46 + nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return async (name) => {
    const e = entries.get(name);
    if (!e) return null;
    const start = e.offset + 30 + v.getUint16(e.offset + 26, true) + v.getUint16(e.offset + 28, true);
    const raw = new Uint8Array(buf, start, e.size);
    if (e.method !== 0 && e.method !== 8) throw new Error("檔案的壓縮方式不支援");
    const xml = new TextDecoder().decode(e.method === 8 ? await inflate(raw) : raw);
    return new DOMParser().parseFromString(xml, "application/xml");
  };
}

const tags = (node, name) => [...node.getElementsByTagNameNS("*", name)];
// 儲存格文字：略過注音標示（rPh）
const textOf = (node) =>
  tags(node, "t")
    .filter((t) => t.parentNode.localName !== "rPh")
    .map((t) => t.textContent)
    .join("");

function columnIndex(ref) {
  const letters = /^[A-Z]+/.exec(ref || "")?.[0] || "";
  return [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
}

function sheetGrid(xml, shared) {
  const grid = [];
  tags(xml, "row").forEach((row, i) => {
    const r = Number(row.getAttribute("r") || i + 1) - 1;
    if (r >= MAX_ROWS) return;
    const cells = [];
    tags(row, "c").forEach((c, j) => {
      const col = c.getAttribute("r") ? columnIndex(c.getAttribute("r")) : j;
      if (col < 0 || col >= MAX_COLS) return;
      const type = c.getAttribute("t");
      const raw = tags(c, "v")[0]?.textContent ?? "";
      if (type === "s") cells[col] = shared[Number(raw)] ?? "";
      else if (type === "inlineStr") cells[col] = textOf(c);
      else cells[col] = raw;
    });
    grid[r] = Array.from(cells, (x) => x ?? "");
  });
  return Array.from(grid, (row) => row || []);
}

// 回傳 [{ name, grid }]，grid 是「列 → 欄」的文字陣列
export async function readXlsx(buf) {
  if (buf.byteLength > MAX_FILE_BYTES) throw new Error("檔案超過 2 MB，不像是名冊，請確認選對檔案");
  const head = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
  // 設了開啟密碼的 .xlsx 和舊版 .xls 都是這個開頭，瀏覽器讀不了
  if (head[0] === 0xd0 && head[1] === 0xcf) throw new Error(`這個檔案有設密碼（或是舊版 .xls），不能直接讀取。${PASTE_HINT}`);
  if (head[0] !== 0x50 || head[1] !== 0x4b) throw new Error("這不是 .xlsx 檔案");
  if (typeof DecompressionStream === "undefined") throw new Error(`這個瀏覽器太舊，不能直接讀取檔案。${PASTE_HINT}`);

  const open = zipEntries(buf);
  const workbook = await open("xl/workbook.xml");
  const rels = await open("xl/_rels/workbook.xml.rels");
  if (!workbook || !rels) throw new Error("這不是 Excel 活頁簿");
  const sharedXml = await open("xl/sharedStrings.xml");
  const shared = sharedXml ? tags(sharedXml, "si").map(textOf) : [];
  const targets = new Map(tags(rels, "Relationship").map((r) => [r.getAttribute("Id"), r.getAttribute("Target")]));

  const sheets = [];
  for (const s of tags(workbook, "sheet")) {
    const relId = [...s.attributes].find((a) => a.localName === "id" && a.name !== "sheetId")?.value;
    const target = targets.get(relId) || "";
    const xml = await open(target.startsWith("/") ? target.slice(1) : `xl/${target}`);
    if (xml) sheets.push({ name: s.getAttribute("name") || "", grid: sheetGrid(xml, shared) });
  }
  return sheets;
}
