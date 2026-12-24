# 光農合作社群-活動報名系統

會員制活動報名、繳費追蹤、現場 QR Code 報到與活動評價系統。純靜態網頁（HTML/CSS/JS），部署在 Cloudflare Pages，後端與資料庫使用 Firebase 免費方案（Spark plan）。

## 功能

- **Google 登入 + 個資自動帶入**：使用 Firebase Authentication 的 Google 登入，登入後自動在 Firestore 建立會員資料，之後報名不需要重複填寫姓名、Email。
- **活動瀏覽與報名**：首頁列出所有活動，登入後可直接報名，系統會檢查名額上限並記錄繳費狀態（未繳費／已繳費）。
- **我的票券 + QR Code**：報名成功後在「我的票券」頁面看到專屬 QR Code（內含 Ticket ID 與安全驗證碼）。
- **現場報到掃描**：主辦方在「報到管理」頁面按「開啟相機開始掃描」才會啟動鏡頭（不是一進頁面就自動要求相機權限），用手機鏡頭掃描參加者的 QR Code，系統驗證後自動把該筆票券標記為已報到；掃描結果會用大字體、大圖示、有色框線顯示成功／失敗，方便在現場一眼看清楚。
- **據點整批報名**：據點交回名冊後，主辦方在「主辦專區」的「據點名冊」匯入，長輩不用帳號、Email 或 QR Code，當天在「報到管理」點姓名報到（見下方「據點名冊」）。
- **主辦專區**：活動新增/編輯/刪除（含貼上海報圖片網址）、核對匯款、審核取消申請、強制取消單一會員報名、會員總覽、行前通知都在這一頁。
- **活動詳細頁**：活動列表跟我的票券的活動名稱都是連結，點進去可以看到該活動的完整說明、海報、地點、費用與名額。
- **行前通知**：主辦方在「主辦專區」選一個活動、輸入通知內容，系統會列出目前有效報名者（不含已取消）的人數，按「產生郵件內容」會先在頁面上顯示可編輯的主旨與內文，確認沒問題後按「開啟 Gmail 並發送」會在新分頁開啟 Gmail 網頁版寫信視窗（用目前登入的 Gmail 帳號），收件人用密件副本帶入所有報名者，真正送出還是要在 Gmail 裡按一次送出。
  - **直接寄出**：預覽區的「✉️ 直接寄出給所有報名者」用 EmailJS（寄給會員的通用樣板）逐一寄給每位有效報名者，每人一封、看不到彼此信箱，每封間隔 1.5 秒（EmailJS 有寄送頻率限制），畫面顯示進度，最後列出失敗的信箱；會記錄寄出時間與封數，重複寄送前會提醒。每位收件人會用掉 1 封 EmailJS 每月額度（免費方案 200 封）。原本的 Gmail 寄送保留為「改用 Gmail 寄送」。
  - **草稿儲存**：預覽區有「💾 儲存草稿」，每個活動一份存在 `preEventNotices/{活動ID}`（Firestore 規則只允許主辦方讀寫，內容可能有當天聯絡電話，不放在公開的活動文件上）。之後選同一個活動會自動帶出儲存的主旨與內文；按「開啟 Gmail 並發送」時也會自動存一份並記錄寄送時間。內文太長、Gmail 網址放不下時，會改成只帶收件人與主旨，內文自動複製到剪貼簿再貼上；也可以按「📋 複製內文」。
- **活動標籤 + 標籤篩選**：新增/編輯活動時可以複選標籤，活動列表、詳細頁、主辦專區的活動管理都會用對應顏色的色塊顯示，方便一眼看出活動類型；活動列表上方也有標籤篩選按鈕（只列出目前真的有活動用到的標籤），可以只看某一類活動。
- **自訂活動標籤**：標籤存在 Firestore 的 `eventTags`，主辦專區的「活動標籤管理」可以自己新增、改名、換圖示（從內建圖示挑選，或直接輸入任何 emoji）和顏色、刪除。原本的 6 個標籤會在主辦方第一次開主辦專區時自動寫進去，沿用原本的 id，舊活動上的標籤不受影響。「換工活動」可以改名/換圖示，但不能刪除，因為換工點數與出席折扣券的計算都認它的 id（`labor-exchange`）。刪掉的標籤在舊活動上會直接不顯示。
- **評價與出席率**：活動報到後即可填寫星級評價與文字回饋；個人中心會顯示總報名次數、實際出席次數、取消次數與出席率。
- **新手教學**：第一次造訪網站會彈出引導視窗，帶去「新手教學」頁面說明整個使用流程（含如何取消、如何看活動詳情）。
- **依身分顯示導覽列**：「主辦方」選單（報到管理、主辦專區）只有登入的主辦方帳號看得到，一般會員或未登入的訪客不會看到（實際權限仍然由 Firestore 規則把關，這裡只是避免介面雜訊）。
- **取消報名（需主辦方審核）**：報名成功後直接跳到「我的票券」引導完成繳費；還沒報到的票券可以在「我的票券」申請取消，取消前會顯示退款須知並依距離活動天數試算退款比例，送出後進入「審核中」，要主辦方在「主辦專區」核准才會真的取消、退還名額；駁回的話活動照常進行、不退費。
- **報名前問卷（選填）**：新增/編輯活動時可以填一個「報名前需要回答的問題」，有填的話會員按「立即報名」會先跳出視窗要求回答，答了才會真的送出報名；沒填就跟以前一樣直接報名，不影響其他活動。主辦專區的「報名問題回覆」可以選活動查看所有人的回覆。
- **活動簡介與活動內容分開**：活動列表只顯示「活動簡介」（200 字以內）並附上「📖 查看完整活動內容」連結，完整「活動內容」（500 字以內）在活動詳情頁；主辦專區表單有即時字數統計，超過字數會擋下儲存。舊活動還沒填簡介時，列表會先截取活動內容前 80 字代替。
- **活動詳情頁可以直接報名**：詳情頁下方有跟活動列表一樣的報名區塊（`js/registerAction.js` 共用同一套邏輯），會顯示登入、報名、繳費狀態。還沒登入時按鈕是「我要報名」，按了直接打開登入視窗，登入後留在同一頁、按鈕變成「立即報名」；手機上報名按鈕會固定在畫面下方。
- **計畫支持標示**：主辦專區的活動表單可以勾選「這場活動由慈濟基金會青年公益實踐計畫支持」，並選填「參加者得到什麼」（80 字以內）。勾選後活動列表、活動頁、我的票券和報名確認信都會顯示支持標示。正式文字與 Logo 集中在 `js/sponsors.js`；Logo 檔放 `assets/sponsors/` 後在同一個檔案填路徑，沒填就只顯示文字。標示內容要先經支持單位審核再勾選。
- **年長者與手機友善**：全站文字至少 16px（`tailwind.config.js` 把 `text-xs`～`text-xl` 整體放大一級），手機上的按鈕、輸入框、選單項目至少 44px 高（`css/style.css`「年長者與手機友善」一節）；單獨一行的文字連結請加 `tap-link`。活動的時間、地點、講師、費用、人數一項一行（`js/eventInfo.js`，列表與活動頁共用）。
- **最低開課人數（選填）**：新增/編輯活動時可以填「最低開課人數」。活動前 7 天是開課確認日（跟取消退費的 7 天門檻對齊，常數在 `js/courseStatus.js` 的 `COURSE_CONFIRM_DAYS_BEFORE`）：確認日前人數不足顯示「⏳ 招生中：還差 N 人成團」；一達到最低人數就顯示「✅ 確定開課」；過了確認日還不足就顯示「❌ 未達開課人數，本活動不開課」並關閉報名。狀態是用活動日期與目前報名人數即時算出來的，不另外存資料庫。未開課要退款給已報名的人，請主辦方自己留意活動管理列表上的狀態並處理退款。
- **手機版漢堡選單**：導覽列在手機寬度下會收成選單（右上角「☰ 選單」按鈕點開/收起），展開後在標題下方佔滿整排、一項一行，點任一連結會自動收起選單；桌機寬度維持橫向排列。
- **導覽列下拉選單**：外面只放「活動列表」「我的票券」，其餘收進「主辦方」（報到管理、主辦專區）與「說明與聯絡」（常見問題、新手教學、聯絡我們、回官網、安裝 App），手機與桌機都是點標題展開。新增項目時放進 `index.html` 對應的 `.nav-group-panel` 就好，開關邏輯在 `js/nav.js`。
- **PWA（加到手機主畫面）**：`manifest.webmanifest` + `sw.js`（Service Worker）+ `js/pwa.js`。
  - 主畫面圖示在 `assets/icons/`（從 `assets/logo.webp` 裁出來的 192/512、Android 可遮罩版 maskable、iPhone 的 apple-touch-icon 180、favicon）。
  - 導覽列「說明與聯絡」裡的「📲 安裝 App」：Android／電腦版 Chrome 直接跳出安裝視窗；iPhone 顯示「Safari 分享 → 加入主畫面」教學；LINE、Facebook 內建瀏覽器提示先改用 Safari／Chrome 開啟。已經是從主畫面打開的不會顯示。
  - Service Worker：自己網站的檔案「先問伺服器有沒有新版」（network-first，最多等 4 秒），所以更新上線後重新打開就是新版；Firebase SDK（唯一的外部函式庫）先用快取、背景更新；Firestore／登入／寄信中繼站等 API 不攔截。網站有改版但想強制所有人丟掉舊快取時，把 `sw.js` 的 `VERSION` 改成新的值。
  - **離線票券**（`js/offlineTickets.js`）：「我的票券」每次成功載入，會把還沒結束、沒取消的票券（QR Code 需要的代碼、活動名稱／時間／地點、同行孩童）存在這支手機的 localStorage；離線或 8 秒還載入不完（活動現場收訊差）時，改顯示存下來的 QR Code，照樣可以報到。登出時清掉。
  - iPhone 從主畫面打開的 App 跟 Safari 的登入狀態是分開的，第一次打開要再登入一次。
- **聯絡我們**：`#/contact`（導覽列「說明與聯絡」裡的「聯絡我們」），留言板有「報名系統的使用問題、使用心得建議、合作開課意願、其他」四個類別，填稱呼／Email／留言後送出，經寄信中繼站寄到主辦方信箱（`js/views/contact-view.js`）。不需要登入（已登入會自動帶入名字與 Email），方便外部單位洽詢合作；沿用寄給會員的通用樣板，只是收件人換成 `CONTACT_EMAIL`（不用多開樣板）。防濫用：隱藏的防機器人欄位、同一個瀏覽器 1 分鐘內只能送一次、留言最多 1000 字。寄不出去時會保留內容並提供直接寫信的連結。會員樣板的 Reply To 設成 `{{reply_to}}` 的話，主辦方收到留言直接按回覆就會回給留言者（其他寄給會員的信則回到主辦方信箱）。
- **FAQ／常見問題頁面**：`#/faq`，整理登入、繳費、取消、報到、評價等常見問題的問答，在導覽列「說明與聯絡」裡。
- **投保個資（資料維護）**：活動需要幫參加者投保，點右上角自己的頭像/名稱會出現「資料維護」選項（`#/profile`），可以填寫並隨時修改真實姓名、身分證字號、出生年月日。這三個欄位沒填齊之前無法報名任何活動，報名按鈕會被 Firestore 規則擋下來並引導去補資料；主辦專區也能匯出某活動的投保名單（詳見下方「投保個資與投保名單」）。
- **換工點數**：活動標籤多一個「換工活動」，代表農務協助（拔草、澆水、種植等）。主辦專區可以針對某場換工活動「一鍵發放」點數給所有已報到的會員，不需要會員另外上傳照片，詳見下方「換工點數」一節。
- **出席折扣券**：一般活動（不含換工活動）累積出席滿一定次數，系統自動核發一張折扣券，下次報名付費活動自動套用、不能跟其他優惠併用，詳見下方「出席折扣券」一節。
- **自然風視覺主題**：整體改成木頭棕、葉綠、陽光暖黃、米白的自然色調，`css/style.css` 定義了 `.card`（米白底、淡木框、暖色陰影，取代原本純白卡片）、`.hero-banner`（活動列表頁頂部的綠到金漸層橫幅）、`.site-nav`（導覽列的深綠漸層 + 陽光色底邊線）等共用樣式，標題改用 Noto Serif TC 字型，各頁面標題加上對應的植物/陽光 emoji（🌾🎫🌳🪴🌻🌱等）。改配色/字型只要動 `css/style.css` 開頭的 CSS 變數即可。
- **會員通知信**：報名成功後寄信到會員的 Google 信箱，告知報名成功與三天內的繳費期限、匯款資訊；主辦方確認收款後再寄一封「已確認收到匯款」。
- **即時通知主辦方**：會員送出繳費通知、申請取消，或免費活動報名成功時，會寄信到主辦方信箱，不用自己盯著主辦專區才會知道，詳見下方「寄信（EmailJS + 寄信中繼站 Worker）」一節。

## 架構

整個網站是單頁應用（SPA）：只有 `index.html` 一個真正的頁面，導覽列只渲染一次，切換「活動列表 / 我的票券 / 報到管理 / 主辦專區 / 新手教學」時只是用網址 hash（例如 `#/tickets`）換掉 `<main id="app">` 裡面的內容，不會整頁重新載入、導覽列也不會閃爍或重畫。`my-tickets.html`、`checkin.html`、`admin.html`、`review.html` 還留著，但只是轉址到對應的 hash 路由，讓舊的書籤或分享連結不會失效。

## 檔案結構

```
index.html                首頁殼層：導覽列 + <main id="app">，實際內容由 JS 路由填入
assets/logo.webp          導覽列的 logo 圖檔
css/style.css             補充樣式
js/app.js                 進入點：初始化導覽列、註冊路由、首次造訪彈跳視窗
js/router.js              極簡 hash 路由器，切換路由前會呼叫上個畫面的 cleanup
js/firebase-config.js     Firebase 初始化設定（需要換成你自己的專案設定）
js/auth.js                Google 登入/登出、自動建立會員資料
js/nav.js                 共用導覽列邏輯（只在 app.js 執行一次）
js/events.js              活動列表、報名邏輯（Firestore transaction）
js/groupRoster.js         據點名冊：匯入、移除、姓名報到、清除個資
js/rosterParser.js        據點名冊的解析與欄位檢查（貼上文字或試算表內容）
js/xlsxReader.js          在瀏覽器裡讀取 .xlsx 的文字內容（不用外部函式庫）
js/tickets.js             我的票券、QR Code 產生、出席率計算
js/checkin.js             報到掃描驗證與更新邏輯
js/payment.js             匯款資訊、繳費通知、主辦方確認收款
js/reviews.js             送出活動評價
js/notices.js             行前通知的郵件內容組裝（Gmail 網頁版寫信連結）
js/tags.js                活動標籤：從 Firestore 讀取/快取、新增/編輯/刪除、預設標籤、圖示與顏色選項
js/profile.js             投保個資（真實姓名/身分證字號/出生年月日）的讀取、驗證、更新
js/workPoints.js          換工點數的讀取、發放/扣點、歷史紀錄
js/discounts.js           出席折扣券的門檻計算、核發、讀取
js/notify.js              寄信統一入口，經寄信中繼站（worker/mailer.js）寄出
js/eventInfo.js           活動時間/地點/講師/費用/人數的共用顯示（活動列表與活動頁）
js/sponsors.js            計畫支持標示的正式文字、Logo 與顯示方式
js/courseStatus.js        最低開課人數的開課狀態計算（招生中／確定開課／不開課）
js/registerAction.js      活動列表卡片與活動詳情頁共用的報名區塊（按鈕、報名/繳費狀態、報名前問卷）
js/views/*.js             各路由畫面：把 HTML 畫進傳入的容器、回傳 cleanup 函式
js/views/faq-view.js      常見問題頁面（純靜態問答內容）
js/views/profile-view.js  資料維護頁面（#/profile）
firestore.rules           Firestore 安全性規則
```

## Firestore 資料結構

| Collection | 欄位 |
| --- | --- |
| `users/{uid}` | uid, name, email, photoURL, totalEvents, attendedEvents, cancelledEvents, createdAt, realName（真實姓名，可省略表示未填）, nationalId（身分證字號，可省略表示未填）, birthDate（出生年月日字串 YYYY-MM-DD，可省略表示未填）, workPoints（換工點數餘額，number，可省略表示 0，只有主辦方能寫）, regularAttendedCount（number，可省略表示 0，只算「非換工活動」的出席次數，用來算折扣券門檻，只有主辦方能寫） |
| `events/{eventId}` | title, summary（string，可省略，活動簡介，200 字以內，顯示在活動列表；沒填時列表會截取 description 前 80 字代替）, description（活動內容，500 字以內，顯示在活動詳情頁）, date (Timestamp), location, instructor（string，可省略，講師資訊，例如「光農合作社群創辦人 林奕衡」）, price (number), maxCap (number, 可省略表示不限), minCap（number，可省略，最低開課人數）, currentCount (number), posterUrl (string, 可省略), tags (string[], 值對應 `eventTags` collection 的文件 id), registrationQuestion（string，可省略，報名前要回答的問題，沒填就不會跳出問答視窗）, sponsor（string，可省略，計畫支持單位代號，目前只有 `"tzuchi-youth"`，對應 `js/sponsors.js`）, sponsorNote（string，可省略，80 字以內，參加者因為這份支持得到什麼；沒填且活動免費時顯示預設句） |
| `tickets/{ticketId}` | ticketId, userId, eventId, paymentStatus ("unpaid"/"pending"/"paid"), paymentNote, paymentSubmittedAt, isCheckedIn (bool), checkedInAt, isCancelled (bool), cancelledAt, refundPercent, cancelRequestStatus ("pending"/"approved"/null), cancelRequestedAt, cancelRefundPercent, securityCode, createdAt, workPointsAwarded（bool，可省略，這張票券是否已經因為某場換工活動被一鍵發放過點數，避免重複發放）, discountApplied（bool，可省略，這張票券報名當下是否套用了出席折扣券）, couponId（string，可省略，套用的那張折扣券 id）, registrationAnswer（string，可省略，報名當下對 registrationQuestion 的回覆） |
| `reviews/{reviewId}` | userId, eventId, rating (1-5), comment, createdAt |
| `eventTags/{tagId}` | label（標籤名稱）, icon（emoji）, color（`js/tags.js` 的 `TAG_COLORS` 之一，對應 `css/style.css` 的 `.badge-tag-*`）, order（排序用數字）。所有人可讀，只有主辦方能寫。 |
| `workPointTransactions/{txId}` | userId, points（number，正數＝發放、負數＝兌換扣點）, reason（string，說明文字）, eventId（可省略）, createdAt, createdBy（登記的主辦方 uid） |
| `discountCoupons/{couponId}` | userId, discountPercent（number，目前固定 5，代表 95 折）, status ("unused"/"used"), createdAt, createdBy（核發的主辦方 uid）, usedAt（可省略）, usedTicketId（可省略，用在哪張票券上） |
| `groupParticipants/{id}` | 據點名冊匯入的人，一人一份：eventId, siteName, contactName, contactPhone, name, role（長輩／志工／據點人員）, nationalId, birthDate, meal, avoidFoods, emergencyName, emergencyPhone, photoConsent (bool), order, isCheckedIn (bool), checkedInAt, createdAt, createdBy。清除個資後只剩 eventId, siteName, role, isCheckedIn, personalDataRemovedAt。只有主辦方能讀寫 |
| `admins/{uid}` | 只要文件存在即代表該使用者是主辦方（可放任意欄位，例如 `{ addedAt: ... }`） |

## 繳費流程

`js/payment.js` 裡的 `BANK_INFO` 存放要顯示給報名者看的匯款帳戶（銀行、帳號、戶名），要換帳戶直接改這個常數即可。流程是：

1. 使用者在「我的票券」看到未繳費的票券時，會顯示匯款資訊、一個可填「匯款帳號後五碼」的欄位，以及「我已完成匯款，通知確認」按鈕。
2. 按下按鈕後，票券的 `paymentStatus` 會改成 `pending`（待確認），連同使用者填寫的後五碼一起存進 `paymentNote`。**不需要另外寄信**，主辦方直接在「主辦專區」的「待確認繳費」清單就會看到（含後五碼備註）。
3. 主辦方核對匯款紀錄後按「確認已收款」，票券才會變成 `paid`。

規則上刻意只允許本人把狀態改成 `pending`、不能直接改成 `paid`，避免有人謊報已繳費。

**繳費期限與已繳費人數**：
- 報名後 3 天內（算到第 3 天 23:59，活動更早開始就以活動開始時間為準）要完成匯款（`js/payment.js` 的 `PAYMENT_DEADLINE_DAYS`、`paymentDeadlineOf`）。期限會顯示在報名成功的提示、確認信和「我的票券」；超過期限不會自動取消（沒有後端可以定時執行），而是在「主辦專區 → 報名名單／強制取消」用紅色標出「逾期未繳費」，由主辦方決定要不要強制取消、釋出名額。
- 活動文件有兩個人數：`currentCount` 是目前有效報名（含還沒繳費的，用來判斷名額上限，避免超賣）；`paidCount` 是已完成繳費的人數，**最低開課人數以 `paidCount` 判斷**（`js/courseStatus.js`），活動列表／活動頁會同時顯示「已繳費 X 人 · 已報名 Y/上限」。
- `paidCount` 在主辦方「確認已收款」時 +1、免費活動報名時 +1、已繳費的票被取消時 -1。主辦專區每次開啟都會依所有票券與據點名冊重新校正一次兩個人數（`syncEventCounts`），舊活動第一次開啟主辦專區時會自動補上 `paidCount`。

免費活動（`price` 是 0）例外：報名當下票券直接建立成 `paid`，不用走匯款通知這一段。Firestore 規則會用 `get()` 讀真正的活動價格做確認，不是只信任前端送來的資料，所以沒辦法對付費活動謊報自己免費/已繳費。

## 寄信（EmailJS + 寄信中繼站 Worker）

所有信件（通知主辦方、寄給會員、聯絡我們）都經過 **Cloudflare Worker 寄信中繼站**（程式碼在 `worker/mailer.js`），由 Worker 用 EmailJS 的 **Private Key** 呼叫 EmailJS 寄出。瀏覽器裡不再載入 EmailJS SDK，也不再直接呼叫 EmailJS。

為什麼：EmailJS 的 Public Key、Service ID、樣板 ID 都在公開程式碼裡，「寄給會員」的樣板收件人又是 `{{to_email}}`，以前任何人都能拿這些值冒用光農名義寄信給任何人。現在 EmailJS 後台設成 **Server-side（必須用 Private Key）**，Private Key 只存在 Worker 的 Secret 裡。

Worker 的權限規則（`js/notify.js` 帶 Firebase 登入憑證呼叫）：

| 類型 | 前端函式 | 需要登入 | 收件人 |
|---|---|---|---|
| `admin-notice` | `notifyAdmin()` | 是 | 寫死在 EmailJS 主辦方樣板裡；會員 Email 由 Worker 依登入憑證填入 |
| `member` | `notifyMember()` | 是 | 主辦方（Firestore `admins/{uid}` 存在）可寄給任何人；一般會員只能寄給自己登入的 Email |
| `contact` | `sendContactMessage()` | 否（但要通過防機器人驗證） | 固定 `info@lumifarm.org`（Worker 寫死，不接受前端指定） |
| `game-feedback` | 遊戲網站 `shared/feedback.js`（`lumifarm/lumifarm-coop-game`） | 否（一定要通過防機器人驗證） | 固定 `info@lumifarm.org`，主旨加上「【食農新日常 遊戲回饋】」 |
| `preorder` | 官網「光農小舖」`assets/js/preorder.js`（`lumifarm/lumifarm.org`） | 否（一定要通過防機器人驗證；買家 Email 必填） | 固定 `info@lumifarm.org`，主旨加上「【光農小舖 預購】」 |

每個網站只能用自己的類型：`checkin.lumifarm.org` 只能用前三種，`game.lumifarm.org` 只能用 `game-feedback`，`www.lumifarm.org` 只能用 `preorder`（`worker/mailer.js` 的 `ALLOWED_KINDS`）。

- 內文一律由 Worker 做 HTML escape 再用 `<br>` 接起來；主旨的特殊字元也由 Worker 換成全形字。
- 寄信失敗只回傳 `{ ok:false, reason }`，**不會**擋住原本的操作（繳費通知、取消申請都已經先寫進 Firestore）。
- EmailJS 免費方案每月 200 封；行前通知每位收件人用 1 封。
- 樣板設定：會員樣板 To Email `{{to_email}}`、Subject `{{subject}}`、內容 `{{{message_html}}}`、Reply To `{{reply_to}}`。
- **更新 Worker**：改 `worker/mailer.js` 後，到 Cloudflare 後台 Workers & Pages → `lumifarm-mailer` → Edit code 貼上新版 → Deploy。Worker 網址寫在 `js/notify.js` 的 `MAILER_URL`。
- 本機測試權限規則：見 `worker/README.md`。

### 「聯絡我們」防機器人驗證（Cloudflare Turnstile）

「聯絡我們」不用登入，為了避免有人狂送留言把 EmailJS 每月額度用完，加上 Cloudflare Turnstile（免費）：

- 前端 `js/turnstile.js`：只有打開「聯絡我們」才載入 Cloudflare 的程式，在表單裡放一個驗證框。大部分真人自動通過，可疑的才要點一下。送出時把一次性驗證碼（`turnstile_token`）一起送給 Worker，送出後（不論成功失敗）重新驗證。
- Worker：設定了 Secret `TURNSTILE_SECRET_KEY` 才會檢查。向 Cloudflare 確認驗證碼是真的、而且是在 `checkin.lumifarm.org` 的 `contact` 表單通過的，不然回 `403 bot_check_failed`，不寄信。
- 網站金鑰（Site Key，公開）寫在 `js/turnstile.js` 的 `TURNSTILE_SITE_KEY`；密鑰（Secret Key）只放在 Worker 的 Secret。
- Cloudflare 後台位置：**Turnstile → 小工具**（主機名稱 `checkin.lumifarm.org`，模式「受管理」）。
- 驗證框載入失敗（擋廣告外掛、網路不通）時，頁面會提示改用 Email 直接寫信。
- 原本的隱藏欄位和「同一個瀏覽器 1 分鐘只能送一次」仍然保留。

## 登入、註冊與個資同意

右上角「登入／註冊」打開一個視窗（`js/authModal.js`），兩個分頁：

- **Google 登入**：第一次登入、還沒有會員資料時，先跳出「建立帳號前請先同意」（`askConsent`）。取消就把剛建立的 Firebase 帳號刪掉，不留資料。
- **Email 登入**：可以切換成「建立帳號」（姓名、Email、密碼至少 8 碼）、「忘記密碼」。LINE、Facebook 等 App 內建瀏覽器不能用 Google 登入，會直接打開這個分頁。

規則：

- **個資告知要先點開全文才能勾選同意**，沒同意就不能填資料。告知內容在 `js/privacyNotice.js`，依官網 <https://www.lumifarm.org/privacy/> 整理；官網改了要一起改，並更新 `PRIVACY_NOTICE_VERSION`。
- 同意紀錄存在 `users/{uid}` 的 `privacyConsentAt`（伺服器時間）與 `privacyConsentVersion`。Firestore 規則規定沒有同意紀錄就不能建立會員資料。
- 以前註冊、沒有同意紀錄的會員不受影響，下次到「資料維護」填寫或修改時才需要補同意。
- **Email 註冊要先驗證信箱才算登入**：不然任何人都能拿別人的信箱註冊。Firebase 建立帳號當下會自動登入，所以註冊與檢查都在第二個只存在記憶體的連線（`getSignupAuth()`）進行，確認驗證過才在正式的 `auth` 登入。規則的 `hasVerifiedEmail()` 與寄信中繼站也會檢查。
- 同一個 Email 只有一個帳號。信箱被別人先註冊但沒驗證時，本人用 Google 登入會取回帳號，原本的密碼失效。
- 驗證信、重設密碼信由 Firebase 寄出，不使用 EmailJS 的額度。

Firebase 後台需要：Authentication → 登入方式啟用「電子郵件／密碼」；設定 → 使用者動作 → 允許「建立（註冊）」與「刪除」；設定 → 每個電子郵件地址一個帳戶（預設值）。

## 投保個資與投保名單

活動要幫參加者辦理保險，需要真實姓名、身分證字號、出生年月日，這些跟 Google 帳號的顯示名稱/Email 是分開的兩組資料：

- **會員自己填寫、隨時可改**：點導覽列右上角自己的頭像或名稱會出現一個下拉選單，裡面有「資料維護」（`#/profile`），可以填寫或修改這三個欄位。存進 `users/{uid}` 的 `realName`／`nationalId`／`birthDate` 三個欄位，Firestore 規則只允許本人或主辦方讀寫，跟其他人的個資完全隔開。
- **報名前強制檢查**：這三個欄位沒有全部填過的話，「活動列表」上方會出現提示、引導去補資料；就算跳過提示硬按報名鍵，`js/events.js` 的 `registerForEvent` 跟 `firestore.rules` 的 `hasCompleteProfile()` 也會在最後一關擋下來（前端擋一次、規則再擋一次，前端只是體驗好一點，真正的把關在規則那邊）。
- **身分證字號格式檢查**：`js/profile.js` 的 `TAIWAN_ID_REGEX` 只檢查台灣身分證字號的格式（1 個大寫英文字母 + 9 碼數字），不做驗證碼演算法檢查。
- **主辦方匯出投保名單**：「主辦專區」的「投保名單」區塊，選一個活動、按「產生投保名單」，會列出該活動目前還算數的報名者（不含已取消）的姓名/身分證字號/出生年月日/Email，供辦理保險使用；這個功能上線前就報名、還沒補資料的舊會員會顯示「（尚未填寫）」，方便主辦方知道要另外提醒誰。
- **會員總覽多一個欄位**：「會員總覽」表格新增「投保資料」欄，用 ✓/✗ 表示該會員是否已經填齊三個欄位，不會直接顯示身分證字號本身，避免在日常瀏覽時不必要地曝光敏感個資。

⚠️ 身分證字號、出生年月日都是高度敏感個資，「投保名單」產生的內容只在需要投保時使用，用完（複製給保險公司、或下載存檔辦完保險）之後盡快清掉瀏覽器裡的內容，不要不必要地截圖、外流或長期留存在其他地方。

## 據點名冊（整批報名）

給沒有帳號的長輩用：據點先收齊名冊和紙本個資同意書，主辦方再匯入。據點窗口不進系統。

- **只有免費、還沒結束的活動能匯入**。每人佔一個名額，匯入時人數會同時算進 `currentCount` 和 `paidCount`；超過名額時整批不匯入。
- **兩種匯入方式**：選擇 `.xlsx` 檔，或從 Excel 複製「名冊」分頁後貼上。有設開啟密碼的檔案瀏覽器讀不了，要用貼上的方式。檔案只在主辦方的瀏覽器裡解析，不會上傳。
- **檢查**：欄位名稱要跟名冊範本一致（`js/rosterParser.js` 的 `COLUMNS`）。必填、身分證字號／居留證號的檢查碼、民國生日、電話、同意書「已簽」都通過才會匯入；有問題的人列出原因，補好後重新匯入同一份名冊即可，已經匯入過的人會略過。
- **重複**：文件 ID 由活動與證號算出，同一人同一場只會有一份；已經用會員帳號報名的人也會略過。反過來，先匯入名冊、之後又自己用帳號報名的人系統不會擋，投保名單會出現兩次，要由主辦方移除其中一筆。
- **現場報到**：「報到管理」下方選活動、點姓名。畫面不顯示證號與生日，會提醒不同意拍照的人；按錯可以取消報到。據點名冊的人不計入會員出席次數、折扣券與換工點數。
- **投保名單**會把據點名冊的人接在會員後面，備註寫「據點名冊：○○」。**行前通知**寄不到他們，畫面會列出據點窗口的聯絡方式。
- **清除個資**：活動結束、保險和核銷都辦完後，在「據點名冊」按「清除這場活動的名冊個資」，只留下據點、身分和有沒有出席。還有個資時不能刪除活動。
- **上線順序**：先在 Firebase Console 發布新的 `firestore.rules`，再上線程式。規則沒更新時名冊無法使用，投保名單會警告「不含據點長輩」。

## 換工點數

光農合作社群的換工制度：會員來農場協助拔草、澆水、種植等農務，完成後累積點數，將來可以折抵課程費用或兌換農產品。設計上刻意不做「會員自己上傳照片」，因為 Firebase 新專案的 Cloud Storage 需要升級 Blaze 付費方案才能用；改成完全借用系統本來就有的 QR 報到機制來判斷「誰有來、誰做完了」，主辦方自己在現場拍照留存即可（不需要上傳到這個系統），流程更簡單也不用花錢：

1. **標記換工活動**：新增/編輯活動時勾選「換工活動」標籤，活動列表、詳情頁、票券卡片都會用對應色塊標示，會員在活動詳情頁跟票券上會看到說明：「當天出席並完成工作，主辦方確認 OK 後會直接登記點數，不需要上傳照片」。
2. **活動當天**：跟一般活動一樣用 QR Code 報到；主辦方想留存記錄的話，自己拍照存到自己的手機/相簿即可，跟系統無關、不用另外上傳。
3. **一鍵發放點數**：活動結束、確認大家工作都有做完後，主辦方到「主辦專區」的「換工點數」區塊，最上面「一鍵發放」：選這場活動、輸入每人要發放的點數與說明，按「一鍵發放給已報到會員」，系統會自動找出這場活動所有「已報到、未取消」的會員，一次性各發一筆點數。畫面上會先顯示這場活動目前已報到人數，方便發放前確認人數對不對。
4. **防止重複發放**：每張票券發過點數後會標記 `workPointsAwarded`，同一場活動就算不小心按第二次「一鍵發放」，已經發過的人也不會被重複加點，畫面會顯示「已發放 X 人、Y 人先前已發過、這次略過」。
5. **個別調整/兌換扣點**：如果某個人的換工表現想給不同點數、有人事後才補報到、或是會員要用點數兌換課程/農產品，在「換工點數」區塊下方的「個別調整 / 兌換扣點」表單處理：選會員、（選填）選相關活動、輸入點數（發放正數、扣點負數）與說明即可，不受一鍵發放的限制。
6. **點數與紀錄**：不管是一鍵發放還是個別調整，每一筆異動都存成 `workPointTransactions` 的一筆不可修改紀錄，`users/{uid}.workPoints` 是這些紀錄加總出來的目前餘額（用 Firestore `increment` 保證兩者不會對不起來）。會員在「我的票券」上方會看到目前點數餘額，點開「換工點數紀錄」可以看到每一筆的說明與時間；主辦專區選會員時也能看到同一份紀錄。
7. **權限**：`workPoints` 沒有列在會員自己能更新的欄位清單裡，一般會員完全無法自己改點數，只有主辦方（`isAdmin()`）能寫；`workPointTransactions` 也只有主辦方能新增，一般人只能讀自己的那幾筆，而且規則禁止修改/刪除既有紀錄——要更正的話用再登記一筆補償紀錄，保留完整歷史軌跡。

如果之後真的想做「照片佐證＋依個人表現分級給點」，可以考慮升級 Blaze 方案啟用 Cloud Storage（以每月一場、10~20 人上傳手機照片的規模估算，實際費用預期是 NT$0，因為用量遠低於免費額度，但需要先綁信用卡並承擔意外爆量的風險，建議另外設定 Firebase 的 Budget Alert）；目前先用「報到即可一鍵發放」這個不用花錢、也更省事的作法。

## 出席折扣券

跟換工點數分開的另一套獎勵：鼓勵會員持續參加一般活動（工作坊等），不牽涉「拿勞力換點數」的性質，所以特意不跟換工點數混在一起算，避免點數意義混淆、也避免發太快稀釋掉折扣的價值。

- **門檻與折扣**：`js/discounts.js` 定義 `ATTENDANCE_THRESHOLD = 5`（次）、`DISCOUNT_PERCENT = 5`（折抵 5%，也就是 95 折），要調整這兩個數字改這裡就好。一般活動（`tags` 不含 `labor-exchange`）每累積出席滿 5 次就核發一張券，之後每再滿 5 次（10、15...）再核發一張，用循環制。
- **只算「一般活動」的出席**：`js/checkin.js` 報到時，會檢查該活動有沒有「換工活動」標籤，只有沒有的才會把 `users/{uid}.regularAttendedCount` +1（換工活動照樣會讓原本的 `attendedEvents` 總數 +1，但不算進折扣券的門檻，因為那類活動已經有換工點數）。
- **主辦方核發**：「主辦專區」的「出席折扣券」區塊會自動列出「目前有幾張還沒發」的會員名單（用 `regularAttendedCount / 5` 減掉已經發過的張數算出來），按「核發折扣券給以上名單」一次全部發出去，不用一個一個手動選會員。
- **自動套用，不用會員操作**：會員報名付費活動時，`registerForEvent` 會自動檢查名下有沒有「未使用」的折扣券，有的話直接套用 95 折、把票券標記 `discountApplied: true` 並把那張券標記為已使用；免費活動不會消耗掉券（折扣沒有意義）。折扣是自動套用、不是會員可以選擇要不要用的選項，這樣不用另外做一個「使用折扣券」的介面。
- **顯示**：「活動列表」跟「我的票券」都會顯示目前有幾張可用的折扣券；套用折扣後的票券在「應繳金額」會直接顯示折扣後的金額，主辦方在「主辦專區」的「待確認繳費」清單也會看到「已套用出席折扣券，原價 NT$xxx」的備註，避免核對金額時搞錯。
- **權限**：折扣的百分比是固定寫在前端常數裡、不是存在票券上可以被竄改的欄位；`tickets` 的建立/重新報名規則會用 `get()` 確認 `couponId` 指到的那張券真的是本人名下、狀態還是「未使用」，不能亂填一個 couponId 就折抵。`discountCoupons` 只有主辦方能核發，會員只能把自己「未使用」的那張改成「已使用」（報名時系統自動做），其餘異動只有主辦方能做。

## 活動海報圖片

Firebase 現在新專案的 Cloud Storage 預設要升級 Blaze（付費）方案才能啟用，所以海報圖片不是直接在網站上傳檔案，而是主辦方把圖片交給 Claude，由 Claude 直接把檔案存進這個 repo 的 `assets/posters/` 資料夾（commit + push），再把產生的網址（`https://checkin.lumifarm.org/assets/posters/檔名`）回報給主辦方，貼到「主辦專區」新增/編輯活動表單的「活動海報圖片網址」欄位。這是**目前固定的作業流程**：主辦方之後有新的活動海報，一律直接傳圖片檔案，不用自己找地方上傳、也不要用 Google 相簿分享連結（那是網頁連結，不是圖片檔案，`<img>` 標籤打不開）。

`posterUrl` 存成 `events/{eventId}.posterUrl`，就是一般字串欄位，不涉及任何額外的 Firebase 服務或安全規則，活動列表跟活動詳細頁都會顯示這張圖。

## 活動新增的固定作業流程（Claude 代寫）

主辦方目前不透過主辦專區的表單自己新增活動，而是請 Claude 直接寫進 Firestore：

1. **Claude 專用帳號**：Firebase Authentication 啟用了 Email/Password 登入方式，有一個專用帳號（`claude-agent@lumifarm-event-checkin.firebaseapp.com`）被加進 `admins` collection。Claude 用這個帳號登入取得 ID Token，再用 Firestore REST API（帶 `Authorization: Bearer <idToken>`）直接呼叫，跟一般 admin 帳號透過網站操作走的是同一套 `firestore.rules`，完全不需要暫時放寬任何規則。
2. **兩種來源**：
   - 主辦方直接把活動資訊（標題、簡介、內容、講師、地點、日期時間、費用、名額上限/最低開課人數、標籤）跟海報圖片交給 Claude。
   - 簡介（`summary`，200 字以內）跟內容（`description`，500 字以內）要分開寫：主辦方只給一整段文字時，Claude 從中濃縮出簡介、其餘放內容，並在回報時請主辦方確認。
   - 主辦方只給日期或時間區間，Claude 用已連接的 Google 行事曆去查（`青諮委`、`主聯合作社相關活動`等 calendar 都在存取範圍內），找到符合的活動後用行事曆上的標題、時間、地點直接建立。
3. 建立完成後 Claude 會回報活動內容給主辦方確認，缺少的欄位（例如費用、標籤）會先用預設值（通常是免費、不限名額、不選標籤）並在回報時特別標註，主辦方確認錯誤的話再請 Claude 修改。

## 同行孩童（15 歲以下代為報名）

孩子沒有自己的 Google 帳號，由家長報名時一起代為報名（`js/companions.js`、`js/companionForm.js`）：

- 每次按「立即報名」都會跳出報名確認視窗：有報名問題的活動先回答問題，下面有「有 15 歲以下的孩童同行」勾選框，勾選後填每位孩童的真實姓名、身分證字號、出生年月日（投保用），最多 3 位；年齡以活動當天計算，16 歲以上會被擋下，請用自己的帳號報名。
- 孩童存在家長票券的 `companions` 陣列；每位孩童佔一個名額、算進已繳費人數／開課人數（`seatsOf`），費用與成人相同，出席折扣券只折家長本人那一份（`ticketAmount`）。報名成功信、匯款提醒、確認收款、取消通知信的金額都含孩童。
- 報到時孩童跟家長用同一張票券，報到畫面會顯示「＋同行孩童 N 位，共 N 人」。
- 投保名單會把孩童接在家長後面，備註欄寫「○○ 的同行孩童」。
- 主辦方可以在「報名名單／強制取消」按「新增／修改同行孩童」補登或修改（例如會員報名後才說要帶孩子；後台補登時保險資料可以先空著，之後再補）；人數會跟著增減，已繳費的票孩童會直接算進已繳費人數。會員自己不能在報名後修改孩童資料，要請主辦方處理。
- Firestore 規則：票券的 `companions` 最多 3 位；一般會員報名／取消時活動人數一次最多增減 4。

## 取消與退款政策

**還沒付錢的報名可以直接取消**：票券還是「未繳費」（沒送出匯款通知），或是免費活動，會員在「我的票券」看到的是「取消報名」，按下確認後立刻取消、釋出名額，不用主辦方審核（`cancelRegistrationDirectly`，票券記 `cancelledBy: 'self'`、退款 0%、會員取消次數 +1、報名時用掉的折扣券還給會員，並寄信通知主辦方）。Firestore 規則會確認這張票真的是未繳費或免費活動才允許。

已送出匯款通知（待確認）或已繳費的付費活動，取消是「申請 → 主辦方審核」兩階段，不是使用者按了就直接生效：

1. 使用者在「我的票券」按「申請取消報名」，系統依當下距離活動的天數算出退款比例，寫入 `cancelRequestStatus: 'pending'`、`cancelRequestedAt`、`cancelRefundPercent`。這個階段活動照常進行、名額沒有釋出、也還沒退費，票券顯示「取消審核中」。
2. 主辦方在「主辦專區」的「取消申請」看到這筆，可以「核准取消」或「駁回申請」：
   - **核准**：票券標記 `isCancelled: true`、`cancelledAt`、`refundPercent`（用申請當下算好的 `cancelRefundPercent`，不會因為主辦方拖延審核而變少），該活動 `currentCount` -1 讓名額釋出給別人，該使用者的 `cancelledEvents` +1。
   - **駁回**：把 `cancelRequestStatus` 等欄位清空，票券恢復正常，使用者之後可以再重新申請。
3. 票券 ID 是固定的「活動ID_使用者ID」，真正取消後不會刪除文件；同一個人要重新報名同一場已取消的活動，系統會把這份文件整個重置成剛報名的狀態。已經報到（`isCheckedIn: true`）的票券不能申請取消。
4. **主辦方強制取消**：「主辦專區」的「報名名單／強制取消」選一個活動，會列出目前有效的報名者（名字、Email、報名時間、繳費與報到狀態）。每一位旁邊有「強制取消」按鈕，不用等會員申請，主辦方可以直接取消單一會員的報名（例如重複報名、資格不符、需要調整名額）（`js/events.js` 的 `adminForceCancelTicket`）：
   - 有繳費或已送出匯款通知的票，可以選退款比例（全額／50%／不退），預設全額，實際匯款退還仍由主辦方自己處理；免費或未繳費的票退款比例一律 0%。
   - 可以填取消原因，會員在「我的票券」會看到「已由主辦單位取消」和原因。
   - 取消後自動寄「報名已取消」通知信給會員（`sendForceCancelledEmail`，跟其他會員通知信共用同一個 EmailJS 樣板），內容依有沒有匯款區分：
     - **已匯款**（已繳費或已送出匯款通知）：取消原因＋退款安排（有退款時請會員直接回信提供退款帳戶），不附重新報名連結。
     - **付費活動但還沒匯款**：取消原因預設帶入「超過繳費期限未完成匯款，名額釋出」，信中說明因逾期未匯款釋出名額、不需退款，並附上活動頁連結可以重新報名（重新報名後一樣要三天內匯款）。
     - **免費活動**：取消原因＋重新報名連結。
   - 寄送結果會跳出提示，寄不出去時請主辦方自行通知。
6. **直接確認已收款**：會員已經匯款但沒有在系統按「我已完成匯款」時，主辦方在「報名名單／強制取消」該會員旁邊按「直接確認已收款」（可順便記下後五碼／備註），票券直接變成已繳費、算進開課人數，並寄確認收款信給會員。

5. **匯款提醒信**：「報名名單／強制取消」裡付費活動尚未繳費（也還沒送出匯款通知）的會員旁邊有「寄匯款提醒信」按鈕（`sendPaymentReminderEmail`），信中附上匯款資訊與原本的繳費期限（提醒不會延長期限；已逾期時改成請對方盡快匯款、名額暫時保留），也告訴會員不參加了可以自己在「我的票券」取消。寄出成功會記錄在票券的 `paymentReminderSentAt`，名單上顯示「上次寄匯款提醒」時間。
   - 釋出名額（`currentCount` -1）；不會算進會員自己的「取消次數」；報名時用掉的 95 折折扣券會還給會員；如果會員剛好有審核中的取消申請，會一併結案。
   - 已報到的會員不能強制取消。取消後會員之後仍可以重新報名。
   - 不需要改 Firestore 規則（主辦方本來就能更新票券、活動、折扣券）。

退款比例（`js/events.js` 的 `calcRefundPercent`，只有這裡一份，其他地方不要重複寫判斷）：

- 距離活動開始 ≥ 7 天：全額退款（另外扣除轉帳手續費）
- 距離活動開始 3～6 天：退款 50%
- 距離活動開始 < 3 天：不退款

實際退款一樣是主辦方手動轉帳處理（系統不會自動退款），只是先幫忙算好比例、留下紀錄。

## 主辦專區的會員總覽

「主辦專區」的「會員總覽」會列出所有會員的姓名、Email、報名次數、匯款次數（主辦方確認收到匯款的次數，只算付費活動，之後被取消的也算；`js/payment.js` 的 `countPaymentsByUser`）、出席次數、取消次數與出席率（`js/tickets.js` 的 `listAllUsers`），作為活動成效與會員經營的參考依據。

## Firebase 後台設定步驟

1. **建立 Firebase 專案**
   前往 [Firebase Console](https://console.firebase.google.com/) → 新增專案 → 依指示完成建立（免費 Spark 方案即可）。

2. **啟用 Google 登入**
   左側選單 → Build → Authentication → 「開始使用」→ Sign-in method 分頁 → 啟用「Google」→ 設定支援電子郵件 → 儲存。

3. **設定已授權網域**
   Authentication → Settings → Authorized domains → 新增網站的網域（目前是 `checkin.lumifarm.org`；`localhost` 預設已存在，本機測試不用額外加）。

4. **建立 Firestore Database**
   左側選單 → Build → Firestore Database → Create database → 選擇正式模式（Production mode）→ 選擇離使用者最近的區域（例如 `asia-east1`）。

5. **貼上安全性規則**
   Firestore Database → Rules 分頁 → 把本專案 `firestore.rules` 的內容整份貼上 → Publish。

6. **設定主辦方帳號（admins collection）**
   用你自己的 Google 帳號登入網站一次，讓 `users` collection 產生你的 uid（在 Authentication → Users 分頁可以查到 uid）。接著到 Firestore Database → Start collection → Collection ID 填 `admins` → 文件 ID 貼上你的 uid → 隨意加一個欄位（例如 `role: "organizer"`）→ 儲存。這個帳號之後就能使用「報到管理」與「主辦專區」頁面。

7. **建立活動**
   在 Firestore Database 新增 collection `events`，每個文件代表一個活動，欄位請依照上面的資料結構表建立，`date` 記得選 Timestamp 型別，`currentCount` 初始值填 `0`。

8. **取得網頁的 Firebase 設定**
   專案設定（齒輪圖示）→ 一般 → 往下捲到「你的應用程式」→ 新增網頁應用程式（`</>` 圖示）→ 複製 `firebaseConfig` 物件 → 貼到 `js/firebase-config.js` 取代裡面的 `YOUR_...` 佔位字串。

## 樣式與外部函式庫（不從 CDN 載入可執行的程式）

主辦專區看得到所有會員的身分證字號，所以頁面上不載入外部 CDN 的程式：外部 CDN 一旦被入侵，惡意程式就能在主辦方的瀏覽器裡讀走個資。

- **Tailwind**：不用 Play CDN（`cdn.tailwindcss.com`），改用預先產生好的 `css/tailwind.css`（Tailwind 3.4.17，跟原本 CDN 同版本）。
  **新增或修改 HTML／JS 裡的 Tailwind class 之後，一定要重新產生**，不然新的 class 不會有樣式：
  ```bash
  npx -y tailwindcss@3.4.17 -c tailwind.config.js -i css/tailwind.input.css -o css/tailwind.css --minify
  ```
  Tailwind 會掃描 `*.html` 與 `js/**/*.js` 裡的文字找 class，所以 class 名稱要完整寫出來（例如 `"text-red-600"`），不能用字串拼（例如 `` `text-${color}-600` ``）。活動標籤的顏色是 `css/style.css` 自己定義的 `tag-*` class，不受影響。
  `index.html` 裡 `tailwind.css` 放在 `style.css` 後面，跟原本 Play CDN 的順序一致（同權重時 Tailwind 優先）。
- **QR Code 函式庫**：放在 `vendor/`，檔名含版本號。
  - `vendor/qrcode-1.0.0.min.js`（npm `qrcodejs@1.0.0`）
  - `vendor/html5-qrcode-2.3.8.min.js`（npm `html5-qrcode@2.3.8`）
  升級時下載新版、和 npm 公布的雜湊值比對後替換，並更新 `index.html` 與 `sw.js` 的檔名。
- **Firebase SDK**：仍從 Google 的 `www.gstatic.com` 載入（固定版本 10.13.0）。
- 改了這些檔案後，把 `sw.js` 的 `VERSION` 加一版，讓已安裝 App 的手機丟掉舊快取。
- **內容安全政策（CSP）**：`index.html` 開頭的 `<meta http-equiv="Content-Security-Policy">` 只允許自己網站、Firebase／Google 登入（`www.gstatic.com`、`apis.google.com`、`*.googleapis.com`、`lumifarm-event-checkin.firebaseapp.com`）、Google 字型、寄信中繼站，「聯絡我們」的防機器人驗證（`challenges.cloudflare.com`，`script-src` 與 `frame-src`），以及流量統計程式（`static.cloudflareinsights.com`，只在 `script-src`；統計資料送回自己網站的 `/cdn-cgi/rum`，見下方）。萬一哪裡有注入漏洞，外部程式、行內程式、`onerror` 這類屬性和把資料傳到其他網站都會被瀏覽器擋下。
  **新增外部服務（新的 API 網址、新的嵌入內容）時，要把網域加進對應項目**（API 加 `connect-src`、iframe 加 `frame-src`），不然會被擋，瀏覽器主控台會出現「violates the following Content Security Policy directive」。活動海報圖片允許任何 `https:` 網址。
  meta 版不支援 `frame-ancestors`（防止被其他網站嵌入），所以另外放在 `_headers`（Cloudflare Pages 的回應標頭設定）。
- **流量統計**：`js/analytics.js` 載入 Cloudflare Web Analytics（不用 Cookie、只看總數）。只在一打開就是公開頁面（活動列表、活動頁、常見問題、聯絡我們）且在正式網域時才載入；主辦專區、報到、票券、個人資料不載入。`CF_ANALYTICS_TOKEN` 是公開的網站代碼，留空就不載入。改統計方式時，官網的隱私權頁要一起更新。

## 本機測試

因為使用了 ES Modules 和 Google 登入彈跳視窗，**不能**直接用 `file://` 開啟 HTML，需要用本機伺服器，例如：

```bash
npx serve .
# 或使用 VS Code 的 Live Server 套件
```

## 部署（Cloudflare Pages）

1. 推到 `main` 分支，Cloudflare Pages 專案 `lumifarm-event-checkin` 會自動部署（不需建置，輸出目錄是根目錄），約 1 分鐘。
2. 網域 `checkin.lumifarm.org` 在 Cloudflare 後台的 Pages 專案「自訂網域」設定。換網域時要把新網域加進 Firebase 的已授權網域清單（上面步驟 3），Google 登入才會成功；寄信中繼站（`worker/mailer.js` 的允許來源）與防機器人驗證的網域也要一起加。
3. `_headers` 是回應標頭：禁止被嵌入、相機只給自己、`Cache-Control: no-transform`（擋掉 Cloudflare 對整個網域自動加入的流量統計，統計只由 `js/analytics.js` 在公開頁面載入）。同一個標頭不要在兩條規則重複設定，Cloudflare 會用逗號合併成無效值。
4. Cloudflare Pages 會把 `xxx.html` 轉址到 `xxx`（例如 `index.html` → `/`），站內連結與 `sw.js` 的快取請用 `./`，不要寫 `index.html`。

## 安全性規則重點

- 每個人只能讀寫自己的個資與票券；`paymentStatus` 可由本人更新（例如標記自己已完成轉帳），但報到狀態 `isCheckedIn` 只有 `admins` 名單內的帳號能改。
- `admins` collection 完全禁止透過前端寫入，只能在 Firebase Console 手動新增，避免使用者自行把自己加進主辦方名單。
- QR Code 內容包含 `ticketId` 與隨機產生的 `securityCode`，報到掃描時會比對 Firestore 內存的驗證碼，避免有人自行編造 QR Code 內容混入報到。
- 報名（`tickets` 的 create，以及取消後重新報名的 update 分支）都會用 `hasCompleteProfile()` 讀本人 `users/{uid}` 的 `realName`／`nationalId`／`birthDate`，沒填齊就擋下來，前端沒攔到的話規則這邊會是最後一關。
- `users/{uid}.workPoints`（換工點數餘額）不在會員自己能更新的欄位清單裡，只有主辦方能改；`workPointTransactions` 只有主辦方能新增、任何人都不能修改或刪除既有紀錄，確保點數異動有完整、不可竄改的歷史軌跡。
- 折扣券套用用 `usesValidUnusedCoupon()` 讀真正的 `discountCoupons` 文件確認 `userId` 跟 `status` 都對得上，不能只信任前端送來的 `discountApplied`；`discountCoupons` 本身只有主辦方能建立，會員只能把自己名下「未使用」的那張改成「已使用」（且只能改 `status`／`usedAt`／`usedTicketId` 這三個欄位），其餘一律只有主辦方能動。
- 活動評價（`reviews`）不公開：本人只能讀自己的評價（送出前檢查是否評過），主辦方可讀全部；評價 ID 固定「活動ID_本人uid」，每人每場只能評一次，而且必須已報到。
- 據點名冊（`groupParticipants`）有身分證字號與緊急聯絡人，讀寫都只限 `admins` 名單內的帳號。
- 個資的對外說明在官網的[隱私權與個資保護](https://www.lumifarm.org/privacy/)（資料維護、孩童報名、聯絡我們、常見問題都有連結）。改變個資的蒐集或使用方式時，記得一起更新那一頁（官網 repo 的 `content/privacy.md`）。

## 可能的後續擴充（非本版本範圍）

- 串接金流（例如綠界、藍新）自動更新 `paymentStatus`，目前為手動標記。
- 用 Cloud Functions 寄送報名成功/提醒 Email（Firestore 免費方案已足夠目前需求，Functions 需要升級到 Blaze 方案）。
