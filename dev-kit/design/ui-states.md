# Needverse 介面狀態與畫面規格

本文件補足 SA v1.1 沒有逐一列出的介面畫面。視覺基準是已驗收的海洋禮物版（`reference/ocean-current/source/template.html`），截圖見 `test/baseline/shots/`。顏色一律使用 `design/ui-tokens.css` 的變數，不寫死色碼。

## 1. 畫面與狀態

| 狀態 | body class（沿用現行） | 顯示內容 | 進入條件 | 離開條件 |
| --- | --- | --- | --- | --- |
| 載入中 | `l` | 標題、副標、狀態文字（依序顯示主題的 `loading` 步驟） | 頁面開啟 | 世界生成完成 → 選單 |
| 錯誤 | `l e` | 標題、錯誤說明（`STRINGS.noWebGPU` 等）、瀏覽器建議 | 無 WebGPU、無顯示卡、裝置遺失 | 無（需重新整理） |
| 選單 | `m` | 標題、日數行、世界類型、提示行、進入按鈕、畫質切換、操作說明、原作授權 | 載入完成；遊玩中按 Esc 或失去指標鎖定 | 按進入按鈕 → 遊玩 |
| 遊玩 | `g` | 只有畫面；必要時顯示提示泡泡、景點名稱、卡片 | 按進入按鈕 | Esc → 選單 |
| 卡片開啟 | `g` + `#cd.on` | 祝福卡片置中 | 寶藏已解鎖且靠近到 `scale.cardRadius` 內 | 離開超過約 1.5 倍半徑 |

選單背景是模糊、變暗的即時畫面（沿用現行 CSS 的 blur），讓收禮者一打開就看到自己的世界。

## 2. 選單版面（由上到下）

1. **標題**：`config.title`，字級 `--nv-title-size`，漸層 `--nv-title-gradient`。
2. **日數行**（`#y`，可兩行）：
   - 第 0 天前：`OCCASION.countdown`
   - 第 0 天當天：第一行 `OCCASION.today`
   - 平日：`dayLine` + `nextVisitor` 或 `allGrown` + 有種植時加 `planted`
   - 第二行：收集未完成時 `collectHint`，完成後 `treasureOpenHint`
3. **世界類型**：`RUNTIME.label`，例如「海洋・海帶森林」（SA 11.5 新增，現行版沒有）。
4. **進入按鈕**：`enter`；從遊玩回到選單時改為 `resume`。
5. **畫質**：低、中、高三個按鈕，目前選中的有外框。
6. **操作說明**：WASD、Q/E、Shift、1–6、G、Esc、M；觸控裝置改顯示 `touchHint`（陀螺儀啟用時為 `gyroHint` 或 `steerHint`），接上手把時改顯示 `padHint`；依 `Input.active` 即時切換。
7. **頁尾**：原作授權連結（`credit`），必須保留（N-09）。

選單每次打開都要重新產生日數行與提示行（收集或種植後數字要更新）。

## 3. 遊玩中的提示泡泡

- 位置：畫面下方置中，距底 `--nv-toast-bottom`，單行不換行。
- 一次只顯示一則，新的取代舊的；顯示約 4.2 秒後淡出（`--nv-fade`）。
- 觸發時機與文字：

| 事件 | 文字鍵 | 備註 |
| --- | --- | --- |
| 按數字鍵前往景點 | `config.places[i]` | 名稱為空字串時不顯示 |
| 進入收集物提示半徑 | `near` | 每個收集物每次接近只提示一次；離開 `hintResetRadius` 後重設 |
| 收集到一個 | `found` | |
| 收集到最後一個 | `foundAll` | 文字較長，顯示時間可延長到 7 秒 |
| 寶藏上鎖時靠近 | `locked` | 進入時提示一次 |
| 種植成功、已滿、太遠 | `plantOk`、`plantFull`、`plantTooFar` | |

## 4. 祝福卡片

- 置中，寬 `--nv-card-width`，圓角 `--nv-radius-card`。
- 海洋：紙張質感（`--nv-card-top` → `--nv-card-bottom` 漸層、深棕文字）。宇宙：發光玻璃質感（深靛底、淺色文字、玫瑰色光暈）。
- 內容：`card.message`（保留換行），右下角 `card.from`（斜體）。
- 動畫：淡入加上浮 4%，`--nv-card-fade`。
- 卡片不攔截滑鼠，收禮者可以一邊看一邊轉動視角。

## 5. 主題切換（先開發、不開放）

- 只有在 `RUNTIME.themes.length > 1` 時，選單的世界類型旁才顯示切換按鈕。v1 建置一律只寫入一個主題，所以按鈕不出現。
- 切換流程：顯示載入畫面 → 釋放目前主題（`dispose()`）→ 以同一份 layout 建立另一個主題 → 回到選單。收集進度、寶藏狀態、種植物沿用同一組存檔鍵。

## 6. 文字與字型

- 全部介面文字來自 `spec/strings.zh-Hant.js` 與設定檔，程式中不寫死中文字串。
- 字型堆疊：`--nv-font`。收集字用的字形在建置時預先轉成點陣寫入檔案，不依賴收禮者電腦的字型（SA 13.3）。

## 7. 手機與手把（SA 第 15 節）

### 7.1 啟動與權限

| 狀況 | 畫面 |
| --- | --- |
| App 內建瀏覽器（LINE、Facebook、Instagram） | 載入畫面改顯示 `inAppBrowser` 與「複製網址」按鈕（`copyLink`），仍嘗試載入 |
| 按下進入按鈕 | 在同一個點擊事件中申請動作感應權限（iOS），然後以當下方向置中 |
| 權限允許 | 提示 `gyroHint`（或 `steerHint`）一次，4 秒後淡出 |
| 拒絕、非 HTTPS、沒有感應器 | 提示 `gyroDenied`、`gyroNeedsHttps` 或 `gyroUnavailable` 一次，改用手指拖曳轉向 |
| 直拿手機 | 第一次進入時提示 `rotateHint` 一次；直拿仍可玩，視角自動加寬 |
| 手把連接、中斷 | `padConnected`、`padDisconnected` |

### 7.2 遊玩中的手機按鈕

- 右下角直排三個圓形按鈕：種植（`btnPlant`）、置中（`recenter`）、選單（`btnMenu`）。
- 每個按鈕至少 `--nv-touch-min`，間距 `--nv-hud-gap`，位置 `--nv-hud-inset`（避開瀏海與手勢列）。
- 背景 `--nv-panel`，圖示與文字 `--nv-text`；按下時 `--nv-accent-deep`。
- 這三個按鈕上的觸控不算「按住前進」，也不轉動視角。
- 開啟虛擬搖桿時，左下角顯示 `--nv-stick-size` 的搖桿，上方加上浮、下潛兩個按鈕。
- 桌面電腦不顯示這些按鈕；接上手把時隱藏。

### 7.3 選單的「操控」區塊（手機與手把才顯示）

- 標題 `controls`。
- 開關：`gyroOn`（陀螺儀）、`virtualStick`。
- 二選一：`modeWindow`（說明 `modeWindowDesc`）、`modeSteer`（說明 `modeSteerDesc`）。
- 按鈕：`recenter`，按下後提示 `recentered`。
- 畫質選項在手機上多一個 `qualityMobile`，偵測到手機時預設選它。
- 設定存在 `nv:<seed>:controls`，與畫質設定同一層級，不影響進度存檔。

### 7.4 手機版版面

- 選單：橫拿時與電腦相同；直拿時改單欄，按鈕寬度 100%。
- 提示泡泡、祝福卡片寬 `--nv-mobile-card-width`，文字不小於 `--nv-mobile-text-min`。
- 頁面加上 `viewport-fit=cover`、禁止雙指縮放與長按選字，避免誤觸。
