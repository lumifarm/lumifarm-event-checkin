// Tailwind 設定：原本用 Tailwind Play CDN（cdn.tailwindcss.com）在瀏覽器裡即時產生樣式，
// 現在改成預先產生好的 css/tailwind.css，不再從外部載入可以執行的程式。
// 新增或修改 HTML／JS 裡的 Tailwind class 後，要重新產生一次（指令見 README「樣式」一節）。
/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./*.html", "./js/**/*.js"],
  theme: { extend: {} },
  plugins: [],
};
