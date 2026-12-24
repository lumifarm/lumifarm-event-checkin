// 主辦專區「據點名冊」：選活動 → 選檔案或貼上 → 檢查 → 匯入，下面列出已匯入的人。
// 名冊內容是據點填的，全部用 textContent 寫入，不拼 innerHTML；身分證字號只顯示頭尾。
import { listEvents, listActiveParticipantsForInsurance } from "../events.js";
import { readXlsx } from "../xlsxReader.js";
import { parsePastedTable, parseRosterGrid, pickRosterSheet, maskPersonalId, MEALS } from "../rosterParser.js";
import {
  listGroupParticipants,
  importGroupParticipants,
  removeGroupParticipant,
  purgeGroupPersonalData,
  importBlockedReason,
  isEventOver,
  hasPersonalData,
  groupRosterErrorText,
} from "../groupRoster.js";

export const GROUP_ROSTER_SECTION_HTML = `
  <section id="group-roster-section">
    <h2 class="text-lg font-bold text-gray-800 mb-3">據點名冊</h2>
    <div class="card rounded-xl p-5 space-y-3">
      <p class="text-xs text-gray-500">
        據點把名冊交回來後在這裡匯入，長輩不用帳號也不用 QR Code，當天到「報到管理」點姓名報到。名冊有身分證字號，請不要在公用電腦上操作。
      </p>
      <div>
        <label for="gr-event" class="text-sm text-gray-600 block mb-1">選擇活動</label>
        <select id="gr-event" class="w-full border rounded-lg p-2"></select>
      </div>
      <p id="gr-blocked" class="hidden text-sm text-amber-700"></p>

      <div id="gr-import" class="space-y-3">
        <div>
          <label for="gr-file" class="text-sm text-gray-600 block mb-1">方法一：選擇名冊檔案（.xlsx，沒有設密碼的）</label>
          <input id="gr-file" type="file" accept=".xlsx" class="w-full border rounded-lg p-2" />
        </div>
        <div>
          <label for="gr-paste" class="text-sm text-gray-600 block mb-1">方法二：貼上名冊內容（檔案有密碼時用這個）</label>
          <textarea
            id="gr-paste"
            rows="3"
            autocomplete="off"
            class="w-full border rounded-lg p-2"
            placeholder="用 Excel 打開名冊，在「名冊」分頁按 Ctrl+A 全選、Ctrl+C 複製，再貼到這裡"
          ></textarea>
        </div>
        <p id="gr-error" role="alert" class="hidden text-sm text-red-600"></p>

        <div id="gr-preview" class="hidden space-y-3 border-t pt-3">
          <p id="gr-summary" class="font-bold text-gray-800"></p>
          <div id="gr-rows" class="space-y-2"></div>
          <div>
            <label for="gr-site" class="text-sm text-gray-600 block mb-1">據點名稱</label>
            <input id="gr-site" type="text" maxlength="60" class="w-full border rounded-lg p-2" />
          </div>
          <div class="grid sm:grid-cols-2 gap-3">
            <div>
              <label for="gr-contact" class="text-sm text-gray-600 block mb-1">聯絡窗口</label>
              <input id="gr-contact" type="text" maxlength="60" class="w-full border rounded-lg p-2" />
            </div>
            <div>
              <label for="gr-phone" class="text-sm text-gray-600 block mb-1">窗口電話</label>
              <input id="gr-phone" type="text" maxlength="60" class="w-full border rounded-lg p-2" />
            </div>
          </div>
          <label class="flex items-start gap-2 text-sm text-gray-700">
            <input id="gr-consent" type="checkbox" class="mt-1" />
            <span>我已確認這些人都簽了紙本個資同意書</span>
          </label>
          <div class="flex flex-wrap items-center gap-3">
            <button type="button" id="gr-submit" class="btn-primary text-sm">匯入</button>
            <button type="button" id="gr-clear" class="text-sm text-gray-600 underline">清除，重新選擇</button>
          </div>
        </div>
      </div>

      <div class="border-t pt-3 space-y-2">
        <h3 class="font-bold text-gray-800">已匯入的名單</h3>
        <p id="gr-list-summary" class="text-sm text-gray-600"></p>
        <div id="gr-list" class="space-y-2"></div>
        <button type="button" id="gr-purge" class="hidden text-sm text-red-600 underline">清除這場活動的名冊個資</button>
      </div>
    </div>
  </section>`;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function countText(people) {
  const by = (key, values) =>
    values
      .map((v) => [v, people.filter((p) => p[key] === v).length])
      .filter(([, n]) => n)
      .map(([v, n]) => `${v} ${n}`)
      .join("、");
  const noPhoto = people.filter((p) => p.photoConsent === false).length;
  return [by("meal", MEALS), noPhoto ? `不同意拍照 ${noPhoto} 人` : ""].filter(Boolean).join("；");
}

export function initGroupRosterSection(container, { setSelectOptions, formatDate, onChanged }) {
  const $ = (id) => container.querySelector(`#gr-${id}`);
  let events = [];
  let parsed = null; // { site, rows: [{ label, person, errors, skip }] }
  let loadSeq = 0;

  const currentEvent = () => events.find((e) => e.id === $("event").value);
  const eventLabel = (ev) => ev.title || "（未命名活動）";

  function showError(message) {
    $("error").textContent = message;
    $("error").classList.toggle("hidden", !message);
  }

  // 名冊有身分證字號：匯入完、換活動或按清除時，畫面和記憶體都不留
  function clearImport() {
    parsed = null;
    $("file").value = "";
    $("paste").value = "";
    $("rows").replaceChildren();
    $("consent").checked = false;
    ["site", "contact", "phone"].forEach((id) => ($(id).value = ""));
    $("preview").classList.add("hidden");
    showError("");
  }

  const importable = () => parsed.rows.filter((r) => !r.errors.length && !r.skip);

  function renderPreview() {
    const ok = importable().length;
    const skipped = parsed.rows.filter((r) => !r.errors.length && r.skip).length;
    const bad = parsed.rows.filter((r) => r.errors.length).length;
    $("summary").textContent =
      `名冊共 ${parsed.rows.length} 人：可以匯入 ${ok} 人` + (skipped ? `、略過 ${skipped} 人` : "") + (bad ? `、要補資料 ${bad} 人` : "");
    $("rows").replaceChildren(
      ...parsed.rows.map(({ label, person, errors, skip }) => {
        const tone = errors.length ? "bg-red-50 border-red-300" : skip ? "bg-gray-50" : "bg-emerald-50 border-emerald-300";
        const row = el("div", `border rounded-lg p-3 break-words ${tone}`);
        row.append(
          el("p", "font-bold text-gray-800", `${label}. ${person.name || "（沒有姓名）"}　${person.role}`),
          el("p", "text-sm text-gray-600", [maskPersonalId(person.nationalId), person.birthDate, person.meal].filter(Boolean).join("　"))
        );
        if (errors.length) row.append(el("p", "text-sm font-bold text-red-700", `請補：${errors.join("、")}`));
        else if (skip) row.append(el("p", "text-sm text-gray-700", `略過：${skip}`));
        return row;
      })
    );
    $("submit").textContent = `匯入 ${ok} 人`;
    $("submit").disabled = ok === 0;
    $("preview").classList.remove("hidden");
  }

  // 已經匯入過、或已經用自己的帳號報名的人不重複匯入
  async function markExisting(eventId, rows) {
    const [existing, members] = await Promise.all([
      listGroupParticipants(eventId),
      listActiveParticipantsForInsurance(eventId, { includeGroups: false }),
    ]);
    const imported = new Set(existing.map((p) => p.nationalId).filter(Boolean));
    const online = new Set(members.map((m) => m.nationalId).filter(Boolean));
    rows.forEach((r) => {
      const id = r.person.nationalId;
      r.skip = imported.has(id) ? "已經匯入過" : online.has(id) ? "已經用會員帳號報名" : "";
    });
  }

  async function loadGrid(getGrid) {
    const ev = currentEvent();
    if (!ev) return;
    showError("");
    $("preview").classList.add("hidden");
    try {
      const result = parseRosterGrid(await getGrid());
      await markExisting(ev.id, result.rows);
      if (currentEvent() !== ev) return; // 讀取途中換了活動
      parsed = result;
      $("site").value = result.site.siteName;
      $("contact").value = result.site.contactName;
      $("phone").value = result.site.contactPhone;
      $("consent").checked = false;
      renderPreview();
      if (result.site.eventName && result.site.eventName !== ev.title) {
        showError(`名冊上寫的活動是「${result.site.eventName}」，你選的是「${eventLabel(ev)}」，請確認有沒有選錯。`);
      }
    } catch (e) {
      parsed = null;
      showError(groupRosterErrorText(e));
    }
  }

  $("file").addEventListener("change", () => {
    const file = $("file").files[0];
    if (!file) return;
    $("paste").value = "";
    loadGrid(async () => {
      const sheet = pickRosterSheet(await readXlsx(await file.arrayBuffer()));
      if (!sheet) throw new Error("檔案裡找不到「名冊」分頁，請確認是光農提供的範本。");
      return sheet.grid;
    });
  });

  $("paste").addEventListener("input", () => {
    const text = $("paste").value;
    if (!text.trim()) {
      clearImport();
      return;
    }
    $("file").value = "";
    loadGrid(async () => parsePastedTable(text));
  });

  $("clear").addEventListener("click", clearImport);

  $("submit").addEventListener("click", async () => {
    const ev = currentEvent();
    if (!ev || !parsed) return;
    const people = importable().map((r) => r.person);
    const bad = parsed.rows.filter((r) => r.errors.length).length;
    const site = { siteName: $("site").value.trim(), contactName: $("contact").value.trim(), contactPhone: $("phone").value.trim() };
    if (!site.siteName) {
      showError("請填據點名稱");
      $("site").focus();
      return;
    }
    if (!$("consent").checked) {
      showError("請先確認這些人都簽了紙本個資同意書，再勾選");
      $("consent").focus();
      return;
    }
    const warn = bad ? `\n\n另外 ${bad} 人資料不完整，這次不會匯入，補好後再匯入同一份名冊就可以。` : "";
    if (!confirm(`要把「${site.siteName}」的 ${people.length} 人匯入「${eventLabel(ev)}」嗎？${warn}`)) return;

    $("submit").disabled = true;
    $("submit").textContent = "匯入中...";
    try {
      const { added, skipped } = await importGroupParticipants(ev.id, site, people);
      clearImport();
      alert(`已匯入 ${added} 人${skipped ? `，略過 ${skipped} 位已經匯入過的人` : ""}。`);
    } catch (e) {
      showError("匯入失敗：" + groupRosterErrorText(e));
      renderPreview();
      return;
    }
    await afterChange();
  });

  async function afterChange() {
    await reloadEvents();
    onChanged?.();
  }

  function renderPerson(p) {
    const row = el("div", "border rounded-lg p-3 flex flex-wrap items-center justify-between gap-3");
    const info = el("div", "min-w-0 break-words");
    info.append(
      el("p", "font-bold text-gray-800", `${p.name}　${p.role}${p.isCheckedIn ? "　✅ 已報到" : ""}`),
      el("p", "text-sm text-gray-600", [p.siteName, p.meal, p.avoidFoods ? `不吃：${p.avoidFoods}` : ""].filter(Boolean).join("　")),
      el("p", "text-sm text-gray-600", `緊急聯絡：${p.emergencyName} ${p.emergencyPhone}`)
    );
    if (p.photoConsent === false) info.append(el("p", "text-sm font-bold text-amber-800", "🚫 不同意拍照"));
    row.append(info);
    if (!p.isCheckedIn) {
      const btn = el("button", "text-sm text-red-600 underline", "移除");
      btn.type = "button";
      btn.addEventListener("click", async () => {
        if (!confirm(`要把「${p.name}」從名冊移除嗎？資料會直接刪除並釋出 1 個名額，無法復原。`)) return;
        btn.disabled = true;
        try {
          await removeGroupParticipant(p.id);
        } catch (e) {
          alert("移除失敗：" + groupRosterErrorText(e));
          btn.disabled = false;
          return;
        }
        await afterChange();
      });
      row.append(btn);
    }
    return row;
  }

  async function renderList() {
    const seq = ++loadSeq;
    const ev = currentEvent();
    $("list").replaceChildren();
    $("purge").classList.add("hidden");
    const blocked = importBlockedReason(ev);
    $("blocked").textContent = blocked;
    $("blocked").classList.toggle("hidden", !blocked);
    $("import").classList.toggle("hidden", Boolean(blocked));
    if (!ev) {
      $("list-summary").textContent = "目前沒有任何活動";
      return;
    }
    $("list-summary").textContent = "載入中...";
    try {
      const all = await listGroupParticipants(ev.id);
      if (seq !== loadSeq) return;
      const people = all.filter(hasPersonalData);
      const arrived = all.filter((p) => p.isCheckedIn).length;
      $("list-summary").textContent = !all.length
        ? "這場活動還沒有匯入據點名冊"
        : `共 ${all.length} 人，已報到 ${arrived} 人` +
          (people.length ? `。${countText(people)}` : "。個資已清除，只保留人數和出席紀錄");
      $("list").replaceChildren(...people.map(renderPerson));
      $("purge").classList.toggle("hidden", !(people.length && isEventOver(ev)));
    } catch (e) {
      if (seq === loadSeq) $("list-summary").textContent = "載入名冊失敗：" + groupRosterErrorText(e);
    }
  }

  $("purge").addEventListener("click", async () => {
    const ev = currentEvent();
    if (
      !ev ||
      !confirm(
        `要清除「${eventLabel(ev)}」據點名冊的個資嗎？\n\n姓名、身分證字號、生日、餐食、緊急聯絡人都會刪除，無法復原。只留下據點、身分和有沒有出席。\n\n請先確認保險和核銷都辦完了。`
      )
    )
      return;
    $("purge").disabled = true;
    try {
      const n = await purgeGroupPersonalData(ev.id);
      alert(`已清除 ${n} 人的個資。`);
    } catch (e) {
      alert("清除失敗：" + groupRosterErrorText(e));
    } finally {
      $("purge").disabled = false;
    }
    await renderList();
  });

  $("event").addEventListener("change", () => {
    clearImport();
    renderList();
  });

  async function reloadEvents() {
    const selected = $("event").value;
    events = await listEvents();
    setSelectOptions(
      $("event"),
      events.map((ev) => ({ value: ev.id, label: `${eventLabel(ev)}（${formatDate(ev.date)}）` }))
    );
    const next = events.find((ev) => ev.id === selected) || events.find((ev) => !importBlockedReason(ev)) || events[0];
    if (next) $("event").value = next.id;
    await renderList();
  }

  return { refresh: reloadEvents };
}
