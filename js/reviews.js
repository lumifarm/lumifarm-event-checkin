import { db, auth } from "./firebase-config.js";
import {
  collection,
  doc,
  setDoc,
  serverTimestamp,
  query,
  where,
  getDocs,
} from "https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js";

export async function submitReview(eventId, rating, comment) {
  const user = auth.currentUser;
  if (!user) throw new Error("請先登入");

  const q = query(
    collection(db, "reviews"),
    where("userId", "==", user.uid),
    where("eventId", "==", eventId)
  );
  const existing = await getDocs(q);
  if (!existing.empty) throw new Error("你已經評價過這個活動了");

  // 評價文件 ID 固定是「活動ID_會員uid」：Firestore 規則靠這個限制每人每場只能評一次，
  // 並檢查同一個 ID 的票券確實已報到
  await setDoc(doc(db, "reviews", `${eventId}_${user.uid}`), {
    userId: user.uid,
    eventId,
    rating,
    comment,
    createdAt: serverTimestamp(),
  });
}
