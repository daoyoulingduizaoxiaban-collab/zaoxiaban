# BACKLOG（唯一進度依據）

> 規則見 `開發規範.md` 第 1 節。狀態：`todo` / `doing` / `done-and-self-tested` / `deployed`。
> 開始工作前、交付前都要重讀本檔。新要求先加到這裡再做。
> 「規格」欄指 `需求規格書.md` 的章節。後端（B）與畫面（F）分開追蹤：後端規則有自動化測試，畫面要在開發者工具實測。

最後更新：2026-12-16

## A. OWNER 提過的要求（流程類）

| # | 要求 | 狀態 | 怎麼驗證 |
| --- | --- | --- | --- |
| A1 | repo 放在「程式」資料夾下的 zaoxiaban，不放進 taiwan-made-shops | done-and-self-tested | 路徑 `~/Desktop/程式/zaoxiaban` |
| A2 | 讀舊規格，重新規劃完整需求並補齊 | done-and-self-tested | `需求規格書.md` 取代舊 7 份文件 |
| A3 | 比對舊開發結果與需求的落差 | done-and-self-tested | `舊版差異報告.md` |
| A4 | 必要時刪掉舊程式重寫 | done-and-self-tested | 前後端全部重寫；舊程式在 tag 可還原 |
| A5 | 版本控管、獨立分支 | done-and-self-tested | 分支 `rewrite/v2` |
| A6 | 刪改前打 tag 可 rollback | done-and-self-tested | tag `backup/before-rewrite-20261216` 指向舊 main |
| A7 | 動資料前先備份；測試不用真實資料 | done-and-self-tested | 測試全用記憶體資料庫與專案外暫存資料夾 |
| A8 | 測試通過才算完成 | done-and-self-tested | 自動化 37 項全過；2026-12-16 模擬器逐頁目視 |
| A9 | 子代理用 worktree 隔離 | done-and-self-tested | 寫入開發規範第 5 節（本次未派子代理） |
| A10 | 效能與體驗：不閃爍、不跳頂端 | doing | 程式已做（就地刷新、不先清空列表）；模擬器截圖看不出閃爍，需真機滑動確認 |
| A11 | 以免費方案為主 | done-and-self-tested | 只用雲開發免費版；不需 npm 套件 |
| A12 | 新決定取代規格書舊內容，派工前檢查一致性 | done-and-self-tested | 規格書第 13 節；開發規範第 3 節 |
| A13 | push 或部署前先給 OWNER 確認 | done-and-self-tested | 2026-12-16 OWNER 同意上傳 GitHub 與部署測試環境；只推新分支、不強推、不動 main |
| A14 | 中途不停下來問，做完一次回報 | done-and-self-tested | 本輪未中途提問 |
| A15 | 用 BACKLOG 追蹤需求，規則寫進開發規範，回報附各狀態數量 | done-and-self-tested | 本檔；`開發規範.md` 第 1 節 |
| A16 | 需要登入時用平常瀏覽器已登入的帳號、不開無痕、不要求貼金鑰 | done-and-self-tested | clone 不需登入即成功 |
| A17 | 開網頁不要把畫面切走：背景開（不搶前景），仍用平常瀏覽器、不開無痕；只在需要時才開 | done-and-self-tested | 本輪未開任何網頁；之後開頁一律背景開啟 |
| A18 | 完整規劃需求：操作跳轉流程、角色權限、資料安全、版面設計、欄位必填，含基本與進階規劃 | done-and-self-tested | 規格書新增 2.1 權限總表、4.1 流程與跳轉、10.1 版面、11.1 資料安全、各欄位字數與必填、附錄 A 進階規劃；逐條對照後端程式一致 |
| A19 | 規範改用全機共用一份；做完的工作副本立即收掉，專案只留主程式 | done-and-self-tested | `開發規範.md` 開頭指向共用規範並刪除重複通用規則；查無殘留工作副本 |
| A20 | 與 GPT 分工：獨立工作派給 GPT（各自工作副本），我負責規劃、合併、檢查 | done-and-self-tested | 2026-12-16 GPT 在獨立副本寫冒煙測試；我讀過差異、實跑、合併並收掉副本 |
| A21 | 13 頁模擬器冒煙測試與七件計價（只在失敗時截圖） | done-and-self-tested | `npm run e2e` 實跑 15 項全過；故意改錯金額時正確報 1 項失敗並截圖 |
| A22 | 【強制】畫面驗證用自動化測試，只有失敗才截圖；寫進共用與本專案規範 | done-and-self-tested | 共用規範與 `開發規範.md` 已標【強制】；`npm run e2e` 只在失敗時截圖（故意改錯時驗證過） |
| A23 | 【強制】不准做任何可能切到前景的動作 | done-and-self-tested | 2026-12-16 14:30 我開自動化埠時切走了畫面；已刪掉該啟動腳本，規範改為不准自行啟動或喚起開發者工具，畫面測試只連線到 OWNER 自己開好的工具 |
| A24 | 派給 GPT 一律用 gpt-6.3-astra 模型，不可用就回報 | done-and-self-tested | 已查 Codex 模型清單確有此模型；之前派的工作紀錄顯示就是用它；之後指令一律明寫 |

## B. 後端規則（`npm test` 自動化）

| # | 需求 | 規格 | 狀態 | 怎麼驗證 |
| --- | --- | --- | --- | --- |
| B1 | 打開即靜默登入，新用戶為客戶 | 3、T1 | done-and-self-tested | 測試「T1」；本機伺服器實打 auth.login |
| B2 | owner 白名單／首位登入者成為 owner | 2 | done-and-self-tested | 測試「第一位登錄者成為 owner」 |
| B3 | 申請團主不鎖客戶功能；通過後角色追加 | R2.2、R2.6、T2 | done-and-self-tested | 測試「T2」 |
| B4 | 拒絕申請必填原因、可重新申請 | R7.2 | done-and-self-tested | 測試「團主申請被拒」 |
| B5 | 開團欄位與時間校驗（出團≤截止） | 5.1、T3 | done-and-self-tested | 測試「T3」 |
| B6 | 價格檔規則與最優組合計價，後端重算 | 5.2、T4 | done-and-self-tested | 測試「T4」 |
| B7 | 分享憑證 32 位隨機；錯誤／停止收單／過截止擋下單 | 5.1、5.4、T5 | done-and-self-tested | 測試「T5」 |
| B8 | 付款聲明、撤回、退回、確認、登記收款、取消 | 6.2、T6、T7 | done-and-self-tested | 測試「T6/T7」 |
| B9 | 不擋重複下單 | 6.2、決策 15 | done-and-self-tested | 測試「獨立訂單」 |
| B10 | 代客下單（截止後可下、不綁帳號、客戶看不到） | 6.3、T8 | done-and-self-tested | 測試「T8」 |
| B11 | 團主之間資料隔離、客戶只看自己 | 6.4、T9 | done-and-self-tested | 測試「T9」 |
| B12 | 停用／恢復用戶 | R2.4、T10 | done-and-self-tested | 測試「T10」 |
| B13 | 團主期限到期 | R2.3、T11 | done-and-self-tested | 測試「T11」 |
| B14 | owner 保護、管理員邊界、指派管理員 | R2.5、T12 | done-and-self-tested | 測試「T12」 |
| B15 | 刪團單保留訂單並標記 | 5.3、T13 | done-and-self-tested | 測試「T13」 |
| B16 | 統計與商品彙總（排除取消） | 5.3、T14 | done-and-self-tested | 測試「T14」 |
| B17 | 編輯團單不影響已下訂單 | 5.3 | done-and-self-tested | 測試「編輯團單」 |
| B18 | 分頁無上限 | U3、T15 | done-and-self-tested | 測試「T15」120 筆 |
| B19 | 供應商快照、停用、隔離 | 8、5.2 | done-and-self-tested | 測試「供應商」 |
| B20 | 操作記錄範圍與脫敏 | 9 | done-and-self-tested | 測試「操作記錄」「T8」 |
| B21 | 前後端共用規則逐字一致 | 11 | done-and-self-tested | 測試「utils/rules.js 逐字相同」 |
| B22 | 小程式碼產生（雲端） | 5.3 | deployed | 2026-12-17 雲端自測產生成功（資料庫可見小程式碼檔案） |
| B23 | 雲端資料庫轉接（查詢語法、自動建集合） | 11 | deployed | 2026-12-17 雲端自測 16 步全過：登入、團單／訂單／供應商／記錄／用戶列表、開團、客戶看團、下單 7 件 ¥600、聲明、確認收款、小程式碼；結果寫回資料庫查證 |
| B24 | 本機後端（API、上傳圖片、清空資料） | 3、11 | done-and-self-tested | 本機伺服器實打登入、上傳成功；改用 3917 埠（3000 被其他專案佔用） |
| B25 | 雲資料庫各集合權限：前端讀不到 | 11.1 | done-and-self-tested | OWNER 已設「仅创建者可读写」；前端全程不直接讀寫資料庫（程式查無直接存取），資料由雲函數寫入不屬任何用戶 |
| B26 | 忽略規則誤排除操作記錄頁，已補進版本庫 | — | done-and-self-tested | 版本庫已含該頁；`npm test` 37 項通過 |
| B27 | 舊版用戶資料相容：登入時補成新格式，保留身分 | 11.1 | deployed | 測試「舊版用戶資料」；2026-12-17 真雲端查資料庫確認 OWNER 帳號已轉換、身分保留；備份在本機 `~/.zaoxiaban-backup/` |
| B28 | 修正：開發者工具留著「本地後端」設定時顯示連不上；手機預覽誤判為開發者工具 | 3、11 | done-and-self-tested | 測試「自動切回雲端」「手機預覽一律用雲端」；原因是我測試時留下本地設定又關了本地後端 |
| B30 | 修正「系统繁忙」：沒有篩選條件時產生空查詢，真雲端拒絕 | 11 | deployed | 測試「沒有任何篩選條件」重現後修正；雲端自測訂單列表通過 |
| B31 | 開發者工具專用雲端流程自測頁（結果寫回資料庫） | 開發規範 6 | done-and-self-tested | 本地測試「開發自測頁」；雲端實跑 16 步全過 |
| B29 | 雲函數 api 逾時設 20 秒（保險用） | 11 | todo | 雲端仍是 3 秒；實測全流程含小程式碼都在時限內完成，不急；之後在雲開發後台改 |

## F. 小程式畫面（開發者工具實測）

| # | 需求 | 規格 | 狀態 | 怎麼驗證 |
| --- | --- | --- | --- | --- |
| F1 | 依角色顯示底部導覽 | 4 | done-and-self-tested | `test/pages.test.js` 自動化通過；2026-12-16 開發者工具模擬器以團主／客戶／擁有者身分截圖目視通過 |
| F2 | 團單列表（總覽、搜尋、篩選、分頁、開團鈕） | 4、5 | done-and-self-tested | `test/pages.test.js` 自動化通過；2026-12-16 開發者工具模擬器以團主／客戶／擁有者身分截圖目視通過 |
| F3 | 開團／編輯／複製（商品、價格檔、圖片、供應商、時間選擇器） | 5 | done-and-self-tested | `test/pages.test.js` 自動化通過；2026-12-16 開發者工具模擬器以團主／客戶／擁有者身分截圖目視通過 |
| F4 | 團單詳情管理（收單切換、分享、小程式碼、統計、彙總複製、代下單、刪除） | 5.3 | done-and-self-tested | `test/pages.test.js` 自動化通過；2026-12-16 模擬器目視通過（按鈕原本被撐成整列，已修）；小程式碼實際產生見 B22 |
| F5 | 下單頁（分享／掃碼進入、計價、關閉原因、我在本團的訂單） | 5.4、6 | done-and-self-tested | `test/pages.test.js` 自動化通過；2026-12-16 開發者工具模擬器以團主／客戶／擁有者身分截圖目視通過 |
| F6 | 訂單列表（本團訂單／我下的單、篩選、搜尋、代下單標記） | 6.4 | done-and-self-tested | `test/pages.test.js` 自動化通過；2026-12-16 開發者工具模擬器以團主／客戶／擁有者身分截圖目視通過 |
| F7 | 訂單詳情與各操作（聲明、憑證、撤回、確認、退回、取消、歷史） | 6.2 | done-and-self-tested | `test/pages.test.js` 自動化通過；2026-12-16 開發者工具模擬器以團主／客戶／擁有者身分截圖目視通過 |
| F8 | 我的頁（依角色入口、開發工具區） | 4、3 | done-and-self-tested | `test/pages.test.js` 自動化通過；2026-12-16 開發者工具模擬器以團主／客戶／擁有者身分截圖目視通過 |
| F9 | 個人資料編輯 | 3 | done-and-self-tested | `test/pages.test.js` 自動化通過；2026-12-16 開發者工具模擬器以團主／客戶／擁有者身分截圖目視通過 |
| F10 | 申請團主頁（狀態、管理員 QR） | 7 | done-and-self-tested | `test/pages.test.js` 自動化通過；2026-12-16 開發者工具模擬器以團主／客戶／擁有者身分截圖目視通過 |
| F11 | 用戶管理（待審核／全部、各操作） | 7 | done-and-self-tested | `test/pages.test.js` 自動化通過；2026-12-16 開發者工具模擬器以團主／客戶／擁有者身分截圖目視通過 |
| F12 | 供應商列表與編輯 | 8 | done-and-self-tested | `test/pages.test.js` 自動化通過；2026-12-16 開發者工具模擬器以團主／客戶／擁有者身分截圖目視通過 |
| F13 | 操作記錄頁 | 9 | done-and-self-tested | `test/pages.test.js` 自動化通過；2026-12-16 開發者工具模擬器以團主／客戶／擁有者身分截圖目視通過 |
| F14 | 三態畫面、不閃爍不跳頂、按鈕防連點、統一提示 | 10 | doing | 三態、防連點、統一提示已做並有自動化；不閃爍需真機滑動確認（模擬器截圖無異常） |
| F15 | 停用帳號畫面 | R2.4 | done-and-self-tested | `test/pages.test.js` 自動化通過；2026-12-16 開發者工具模擬器以團主／客戶／擁有者身分截圖目視通過 |
| F16 | 正式版不出現內部字樣與開發工具 | U5 | done-and-self-tested | `test/pages.test.js`「正式文案不含內部字樣」；開發工具區只在開發者工具顯示 |

## 數量

| 狀態 | 數量 |
| --- | --- |
| todo | 1 |
| doing | 2 |
| done-and-self-tested | 64 |
| deployed | 4 |
