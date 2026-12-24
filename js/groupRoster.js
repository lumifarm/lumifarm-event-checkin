// 據點整批報名：主辦方拿到據點名冊後匯入，長輩不用帳號、Email 或 QR Code。
// 資料存在 groupParticipants，只有主辦方能讀寫（firestore.rules）。每人佔一個名額，
// 所以新增、移除都在同一筆交易裡增減活動人數；js/events.js 的 syncEventCounts、
// 投保名單、刪除活動也都會把這裡的人算進去。
import { db, auth } from "./firebase-config.js";
import {
  collection,
  getDocs,
  doc,
  query,
  where,
  runTransaction,
  writeBatch,
  serverTimestamp,
  increment,
} from "https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js";
import { getCourseStatus } from "./courseStatus.js";

const COL = "groupParticipants";
export const MAX_IMPORT_PEOPLE = 100; // 一次匯入的上限（Firestore 一筆交易最多 500 個寫入）
const PURGE_CHUNK = 200;

export function groupRosterErrorText(e) {
  return e?.code === "permission-denied"
    ? "沒有權限存取據點名冊。請確認 Firebase Console 的 Firestore 規則已更新（需要 groupParticipants 的規則）。"
    : e?.message || String(e);
}

// 活動當天結束後才算「已結束」
export function isEventOver(ev) {
  const d = ev?.date?.toDate ? ev.date.toDate() : ev?.date ? new Date(ev.date) : null;
  if (!d) return false;
  return Date.now() > new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
}

// 不能匯入的原因；可以匯入回傳空字串
export function importBlockedReason(ev) {
  if (!ev) return "請先選擇活動";
  if (Number(ev.price) > 0) return "據點名冊只能匯入免費活動";
  if (isEventOver(ev)) return "這場活動已經結束，不能再匯入";
  if (getCourseStatus(ev)?.state === "cancelled") return "這場活動未達最低開課人數，已確定不開課";
  return "";
}

export async function listGroupParticipants(eventId) {
  const snap = await getDocs(query(collection(db, COL), where("eventId", "==", eventId)));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (a.siteName || "").localeCompare(b.siteName || "", "zh-Hant") || (a.order || 0) - (b.order || 0));
}

// { 活動ID: 人數 }，給校正活動人數用
export async function countGroupParticipantsByEvent() {
  const snap = await getDocs(collection(db, COL));
  const counts = {};
  snap.docs.forEach((d) => {
    const { eventId } = d.data();
    counts[eventId] = (counts[eventId] || 0) + 1;
  });
  return counts;
}

// 文件 ID 由活動與證號算出來：同一個人在同一場活動只會有一份，
// 重複匯入或兩個人同時匯入都不會多算名額。
async function participantDocId(eventId, nationalId) {
  const bytes = new TextEncoder().encode(`${eventId}:${nationalId}`);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return `${eventId}_${Array.from(hash.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

// people 是 js/rosterParser.js 檢查過、沒有錯誤的人。回傳 { added, skipped }。
export async function importGroupParticipants(eventId, site, people) {
  if (!people.length) throw new Error("沒有可以匯入的人");
  if (people.length > MAX_IMPORT_PEOPLE) throw new Error(`一次最多匯入 ${MAX_IMPORT_PEOPLE} 人`);
  const eventRef = doc(db, "events", eventId);
  const refs = await Promise.all(people.map(async (p) => doc(db, COL, await participantDocId(eventId, p.nationalId))));

  return runTransaction(db, async (tx) => {
    const eventSnap = await tx.get(eventRef);
    if (!eventSnap.exists()) throw new Error("活動不存在");
    const ev = eventSnap.data();
    const blocked = importBlockedReason(ev);
    if (blocked) throw new Error(blocked);

    const snaps = await Promise.all(refs.map((r) => tx.get(r)));
    const fresh = people.map((p, i) => ({ p, ref: refs[i], order: i })).filter((_, i) => !snaps[i].exists());
    const left = ev.maxCap ? ev.maxCap - (ev.currentCount || 0) : Infinity;
    if (fresh.length > left) {
      throw new Error(`名額不足：還剩 ${Math.max(0, left)} 個名額，這次要匯入 ${fresh.length} 人`);
    }
    fresh.forEach(({ p, ref, order }) => {
      tx.set(ref, {
        ...p,
        eventId,
        siteName: site.siteName,
        contactName: site.contactName || "",
        contactPhone: site.contactPhone || "",
        order,
        isCheckedIn: false,
        checkedInAt: null,
        createdAt: serverTimestamp(),
        createdBy: auth.currentUser?.uid || "",
      });
    });
    if (fresh.length) {
      tx.update(eventRef, { currentCount: increment(fresh.length), paidCount: increment(fresh.length) });
    }
    return { added: fresh.length, skipped: people.length - fresh.length };
  });
}

// 不來了、或本人收回同意：整筆刪除並釋出名額
export async function removeGroupParticipant(id) {
  const ref = doc(db, COL, id);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error("這個人已經不在名冊裡了");
    const p = snap.data();
    if (p.isCheckedIn) throw new Error("這個人已經報到，不能移除");
    const eventRef = doc(db, "events", p.eventId);
    const eventSnap = await tx.get(eventRef);
    tx.delete(ref);
    if (eventSnap.exists()) tx.update(eventRef, { currentCount: increment(-1), paidCount: increment(-1) });
  });
}

export async function setGroupCheckIn(id, checkedIn) {
  const ref = doc(db, COL, id);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error("這個人已經不在名冊裡了");
    if (Boolean(snap.data().isCheckedIn) === checkedIn) {
      throw new Error(checkedIn ? "這個人已經報到過了" : "這個人還沒有報到");
    }
    tx.update(ref, { isCheckedIn: checkedIn, checkedInAt: checkedIn ? serverTimestamp() : null });
  });
}

export const hasPersonalData = (p) => !p.personalDataRemovedAt;

// 活動結束後清除個資，只留下據點、身分、有沒有出席，出席統計和活動人數不變。
// 原本的文件 ID 是由證號算出來的（可以反推），所以刪掉舊文件、換成隨機 ID 的新文件。
export async function purgeGroupPersonalData(eventId) {
  const people = (await listGroupParticipants(eventId)).filter(hasPersonalData);
  for (let i = 0; i < people.length; i += PURGE_CHUNK) {
    const batch = writeBatch(db);
    people.slice(i, i + PURGE_CHUNK).forEach((p) => {
      batch.delete(doc(db, COL, p.id));
      batch.set(doc(collection(db, COL)), {
        eventId,
        siteName: p.siteName || "",
        role: p.role || "",
        isCheckedIn: Boolean(p.isCheckedIn),
        personalDataRemovedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  }
  return people.length;
}

// 刪除活動前呼叫：還有個資就擋下來，避免留下沒有人看得到、也不會再清除的名冊
export async function deleteGroupRecordsOfEvent(eventId) {
  const people = await listGroupParticipants(eventId);
  if (people.some(hasPersonalData)) {
    throw new Error("這場活動還有據點名冊，請先到「據點名冊」移除名單或清除個資，再刪除活動");
  }
  for (let i = 0; i < people.length; i += PURGE_CHUNK) {
    const batch = writeBatch(db);
    people.slice(i, i + PURGE_CHUNK).forEach((p) => batch.delete(doc(db, COL, p.id)));
    await batch.commit();
  }
}
