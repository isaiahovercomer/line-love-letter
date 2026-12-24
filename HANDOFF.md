# 交接重點：流通神聖的愛圖卡（line-love-letter，2026-11-24）

- 網站：https://isaiahovercomer.github.io/line-love-letter/（GitHub Pages，推 main 自動部署）
- LIFF `2012412693-IhnpCNtr`（LINE Login channel「活動報名」`2012412693`）
- 後端網頁應用程式：`https://script.google.com/macros/s/AKfycbyRPDBwkXP07TJgbR-Q9L1h5uOJshcB138artDDfGuztX9DEtcDA4J4_UMqDqdESndH/exec`（改 Code.gs 要貼回 Apps Script 並部署新版本，見 README）
- service worker 快取名稱跟著版本號（`loveletter-vX.Y.Z`），由 `scripts/bump-version.sh` 一起更新
- 舊的 `RESULT.md` 是 11-10 的紀錄，以這份為準

## 跟代禱牆的整合
- 常設活動 `PRAYCARD`（「代禱卡・寫信關心」，第一次用到時後端自動建立）
- 從代禱卡寫信：`from=praycard` → 寫信頁顯示「‹ 回到我的代禱卡」
- 從代禱牆名單的信封寫信：`from=praywall&wall=ID` → 「‹ 回到代禱牆」，回到那一面牆
- 代禱牆的完整交接在 `isaiahovercomer/line-prayer-wall` 的 HANDOFF.md

## 11-24 改的
- 存成圖片分享（`shareOrDownloadPng`）不再帶 `title`，LINE 不會多送一則檔名文字
- 所有信紙上方都不顯示活動名稱（`actLabel()` 回傳空字串，留白保持版面）
- LINE 圖卡（Flex）標題仍是「✉️ 活動名稱」，使用者還沒說要不要拿掉

## 待確認
- 真機：iPhone 存成圖片傳到 LINE，確認只有圖片、沒有檔名文字


## 版本號
- 語意化版本 vX.Y.Z（`index.html` 的 `APP_VERSION`、`APP_DATE`），每頁最下面顯示「流通神聖的愛 vX.Y.Z（日期）」。改版時執行 `sh scripts/bump-version.sh`（新功能）或 `sh scripts/bump-version.sh patch`（修正），會一起更新日期與 `sw.js` 快取名稱。

## 防重複送出與待同步（v1.31.1 起）
- `Code.gs` 的 `once()`：`ONCE_KEEP` 的動作另記在隱藏工作表「請求紀錄」（鍵值雜湊、精簡結果、到期、建立），24 小時後自動清掉；`onceSlim` 只留編號與數字，重試時 `onceReplay` 從現有資料組回回應。新增會寫入的動作若要跨快取去重，要同時補 `onceSlim`／`onceReplay`。
- 前端 localStorage：`loveletter.retry`（請求內容雜湊 → rid）、`loveletter.pendingSent`（還沒記到「已送出」的信編號 → rid）；登出時隨 `loveletter.*` 一起清掉。
- 測試：`tests/audit-*.mjs`（純 node，不需瀏覽器）。

## 信裏的影片（v1.30.0 起）
- 寫信人選影片 → 在手機上用 `lib/mediabunny.min.mjs`（MPL-2.0，WebCodecs）縮成 480p H.264/AAC MP4，最長 5 分鐘（約 20MB）；手機不能轉檔時，60MB 以內的 MP4 直接傳原檔。
- 縮好先存進手機 IndexedDB（`loveletter-video`），再分段（每段 5MB）上傳到 Cloudflare R2；離開畫面會暫停，下次打開平台自動接著傳。Android Chrome 用 Background Fetch 在背景傳（由 `sw.js` 收尾）。信可以先送出，不用等影片傳完。
- 後端 `Code.gs`：`videoTicket` 發 32 碼影片代碼（快取 6 小時）；`videoCheck`（公開）給 Cloudflare 確認代碼；信件新增「影片」欄（LT.VIDEO = 14）。
- Cloudflare Pages Functions：`functions/api/video/[[path]].js`（start / part / complete / poster）、`functions/v/[[path]].js`（播放，支援 Range）。
- **Cloudflare 設定**：R2 bucket（例如 `loveletter-videos`）綁定到 Pages 專案，變數名稱 `VIDEOS`（Production 與 Preview 都要）。
- 本機測試：`npx wrangler pages dev . --port 18780 --r2 VIDEOS --binding VIDEO_DEV_ALLOW=1`，再跑 `tests/video.mjs`（需要 `VIDEO_FILE` 測試影片）。
