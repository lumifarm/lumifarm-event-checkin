// 把文字放進 innerHTML 之前一律先經過這裡。
// 活動標題、內容、講師、地點、報名問題、標籤名稱雖然只有主辦方能寫，萬一主辦方帳號
// 被盜用，攻擊者就能在活動頁塞程式偷看會員資料（報名系統存有身分證字號），所以照樣處理。

export function escapeHtml(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
  );
}

// 圖片網址只接受 https:// 或本站的相對路徑（assets/posters/…），其他一律不顯示。
export function safeImageUrl(url) {
  const s = String(url ?? "").trim();
  if (/^https:\/\//i.test(s) || /^(\.\/)?assets\//.test(s)) return escapeHtml(s);
  return "";
}
