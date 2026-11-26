# 交接重點：流通神聖的愛圖卡（line-love-letter，2026-11-24）

- 網站：https://isaiahovercomer.github.io/line-love-letter/（GitHub Pages，推 main 自動部署）
- LIFF `2012412693-IhnpCNtr`（LINE Login channel「活動報名」`2012412693`）
- 後端網頁應用程式：`https://script.google.com/macros/s/AKfycbyRPDBwkXP07TJgbR-Q9L1h5uOJshcB138artDDfGuztX9DEtcDA4J4_UMqDqdESndH/exec`（改 Code.gs 要貼回 Apps Script 並部署新版本，見 README）
- service worker 快取：`loveletter-v20`；頁面最下面顯示「版本 v20・日期」（index.html 的 `#app::after`），改版時兩處一起改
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
- 每次改版都要更新 `index.html` 的 `APP_VERSION`（格式：日期.當天第幾版，例如 2026.11.26.1），會顯示在每頁最下面；同時更新 `sw.js` 的快取版本。
