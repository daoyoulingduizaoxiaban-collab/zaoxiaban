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
| A4 | 必要時刪掉舊程式重寫 | doing | 後端已重寫；前端進行中 |
| A5 | 版本控管、獨立分支 | done-and-self-tested | 分支 `rewrite/v2` |
| A6 | 刪改前打 tag 可 rollback | done-and-self-tested | tag `backup/before-rewrite-20261216` 指向舊 main |
| A7 | 動資料前先備份；測試不用真實資料 | done-and-self-tested | 測試全用記憶體資料庫與專案外暫存資料夾 |
| A8 | 測試通過才算完成 | doing | 本清單狀態規則 |
| A9 | 子代理用 worktree 隔離 | done-and-self-tested | 寫入開發規範第 5 節（本次未派子代理） |
| A10 | 效能與體驗：不閃爍、不跳頂端 | todo | 見 F14 |
| A11 | 以免費方案為主 | done-and-self-tested | 只用雲開發免費版；不需 npm 套件 |
| A12 | 新決定取代規格書舊內容，派工前檢查一致性 | done-and-self-tested | 規格書第 13 節；開發規範第 3 節 |
| A13 | push 或部署前先給 OWNER 確認 | doing | 尚未 push、未部署 |
| A14 | 中途不停下來問，做完一次回報 | doing | — |
| A15 | 用 BACKLOG 追蹤需求，規則寫進開發規範，回報附各狀態數量 | done-and-self-tested | 本檔；`開發規範.md` 第 1 節 |
| A16 | 需要登入時用平常瀏覽器已登入的帳號、不開無痕、不要求貼金鑰 | done-and-self-tested | clone 不需登入即成功 |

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
| B22 | 小程式碼產生（雲端） | 5.3 | todo | 需部署後在雲端實測 |
| B23 | 雲端資料庫轉接（查詢語法、自動建集合） | 11 | todo | 需部署後在雲端實測 |
| B24 | 本機後端（API、上傳圖片、清空資料） | 3、11 | done-and-self-tested | 本機伺服器實打登入與上傳成功 |

## F. 小程式畫面（開發者工具實測）

| # | 需求 | 規格 | 狀態 | 怎麼驗證 |
| --- | --- | --- | --- | --- |
| F1 | 依角色顯示底部導覽 | 4 | todo | |
| F2 | 團單列表（總覽、搜尋、篩選、分頁、開團鈕） | 4、5 | todo | |
| F3 | 開團／編輯／複製（商品、價格檔、圖片、供應商、時間選擇器） | 5 | todo | |
| F4 | 團單詳情管理（收單切換、分享、小程式碼、統計、彙總複製、代下單、刪除） | 5.3 | todo | |
| F5 | 下單頁（分享／掃碼進入、計價、關閉原因、我在本團的訂單） | 5.4、6 | todo | |
| F6 | 訂單列表（本團訂單／我下的單、篩選、搜尋、代下單標記） | 6.4 | todo | |
| F7 | 訂單詳情與各操作（聲明、憑證、撤回、確認、退回、取消、歷史） | 6.2 | todo | |
| F8 | 我的頁（依角色入口、開發工具區） | 4、3 | todo | |
| F9 | 個人資料編輯 | 3 | todo | |
| F10 | 申請團主頁（狀態、管理員 QR） | 7 | todo | |
| F11 | 用戶管理（待審核／全部、各操作） | 7 | todo | |
| F12 | 供應商列表與編輯 | 8 | todo | |
| F13 | 操作記錄頁 | 9 | todo | |
| F14 | 三態畫面、不閃爍不跳頂、按鈕防連點、統一提示 | 10 | todo | |
| F15 | 停用帳號畫面 | R2.4 | todo | |
| F16 | 正式版不出現內部字樣與開發工具 | U5 | todo | |

## 數量

| 狀態 | 數量 |
| --- | --- |
| todo | 19 |
| doing | 4 |
| done-and-self-tested | 33 |
| deployed | 0 |
