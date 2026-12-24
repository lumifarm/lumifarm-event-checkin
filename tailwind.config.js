// Tailwind 設定：原本用 Tailwind Play CDN（cdn.tailwindcss.com）在瀏覽器裡即時產生樣式，
// 現在改成預先產生好的 css/tailwind.css，不再從外部載入可以執行的程式。
// 新增或修改 HTML／JS 裡的 Tailwind class 後，要重新產生一次（指令見 README「樣式」一節）。
/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./*.html", "./js/**/*.js"],
  theme: {
    extend: {
      // 字級整體放大一級，手機上也不會出現小於 16px 的字（方便年長的參加者閱讀）。
      // 覆蓋 Tailwind 預設值，所以各頁面沿用原本的 text-xs／text-sm 就好。
      fontSize: {
        xs: ["1rem", "1.5rem"],
        sm: ["1.0625rem", "1.625rem"],
        base: ["1.125rem", "1.75rem"],
        lg: ["1.25rem", "1.875rem"],
        xl: ["1.375rem", "2rem"],
      },
    },
  },
  plugins: [],
};
