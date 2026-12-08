# 開發期間的決定與已知偏離（SA 未載明者）

本文件記錄重構過程中，SA v1.0 沒有明確規定、由開發者決定的事項，以及與「重構前基準」的已知差異與其原因。驗收時請對照本清單。

## 架構決定

### D-1 佈局一律由 kelp-forest 基準參數計算（SA 8.1「一個種子、一份佈局」）
所有預設（含宇宙主題）共用同一份 `params/layout.js` 產生的世界結構：地形密度場、海帶柱/星雲柱位置、景點、寶箱、收集物座標。
預設差異只影響「渲染外觀」（材質、色調、介質常數、主題專屬網格），不影響亂數消耗與座標。
這是 T-11／關卡 3「六個預設座標完全相同」成立的唯一一致解讀：若各預設各自改變亂數消耗，同一份 `utage.js` 在不同預設下會長出不同世界，違反 F-16。

### D-2 WGSL 不做 minify
原始碼以「可讀組裝」（scenePrologue + 主題 shader 段落）維護，build 輸出保留 WGSL 原文。
理由：shader 內含大量 `${...}` 插值與跨行運算式，regex 式壓縮風險高於收益；輸出 134.7 kB 遠低於 300 KB 上限（T-10）。

### D-3 音訊僅海洋主題（v1）
SA 未定義音訊規格。程序式海洋環境音（`themes/ocean/audio.js`）逐字保留；宇宙主題 v1 無音訊，`theme.sound` 為可選方法，未提供時靜音鍵無作用。

### D-4 `light.direction` 沿用現行常數
SA 8.2 允許 preset 指定 `light.direction`，但 kelp-forest 的現行值（正規化 `[0.27, 1, -0.24]`）內建於 `params/layout.js` 的 `SUN`，未開放給 preset 覆寫，以保持 gate 1 位元級保真。其他主題可透過 medium/light 色彩與強度做視覺差異。

### D-5 `medium.glow` 欄位擴充
schema 允許 `medium.glow`（0–1）；實作為 `scenePrologue` 的 `MGLOW` 常數（乘上 `glowScale`），供宇宙主題的以太輝光使用。海洋預設 `glow: 0` 時完全不含此行，輸出與舊版相同。

### D-6 測試掛勾（僅 `--dev` 建置）
- `#test`：暴露 `window.__g`（lookAt／F／plant／POSES／Wd／layout()，T-11 資料匯出）。
- `__dumpRT(i)`／`__tileRT(i)`：把中繼 render target 雜湊／分塊亮度傾印出來，供管線逐段比對。
- `__WDC()`（themes/ocean/world.js）：世界實例數傾印（big/small/chunks/props/glints），供與 legacy 計數對照。
- `__cam(x,y,z)`（core/camera.js）與 `__gift`（gift/gift.js）：行為測試用（T-05/07/08，test/harness/behavior.mjs）。
- `&freeze`／`#freeze`：凍結動態解析度控制器（見 K-2）。
- `?q=low`／`#low`、`?day=N`、`?bday`（SA 11.3 畫質與日期預覽）。
正式（非 `--dev`）建置完全不含上述程式碼。

### D-7 surfaceNets 抄寫修復（gate 1 收尾，2026-12-08）
`core/geometry.js` 的 `surfaceNets` 自 legacy `math.js` 抄寫時，第 12 條邊（d3–d7）漏了 `sy += 1;`，
導致部分頂點 y 低 1/n 格（約 0.09–0.19 m）、法線跟著偏移，自散布區域 3 起亂數接受率分歧
（實例數 big −263、small +647、pebbles +212，下游串流整體位移），截圖出現孤立閃爍像素。
此差異不影響 D 場、volD、頂點數（780,610 兩邊相同），故先前逐位元組驗證未察覺。
修復後兩邊實例數完全一致（見測試記錄）。此為抄寫錯誤，非設��決定，記錄於此供驗收對照。

## 已知偏離（與 test/baseline 的差異）

### K-1 選單截圖無法與 baseline 逐像素一致
原因（皆為 F-17 指定的新增功能，非意外差異）：
1. 選單多了「世界類型」行（`海洋・海帶森林`，F-17 要求顯示）。
2. dayLine 措辭改為字串表版本：`{title}的第 {day} 天`（舊版寫死「花園的第 N 天」）、訪客標籤來自主題 `visitorLabels`（「兩群新的魚」等）、加入 `nextVisitor`／`planted` 模板。
3. 收集提示文字由字串表 `collectHint`／`treasureOpenHint` 組出。
其餘畫面（景點、day365、卡片）不受影響。

### K-2 動態解析度在無頭測試環境的非確定性（工具限制，非程式差異）
`frame()` 依 GPU timestamp（`timestamp-query`）調整 `pix`/`det`。在 SwiftShader 軟體渲染下，一幀「GPU 時間」高達數十秒，量測值何時回報取決於真實時間，**同一個建置檔跑兩次，景點 2 以後的截圖也會不同**（已實測：舊版 baseline 自跑兩次，景點 2–5 平均差 29–49/255）。選單與景點 1（控制器首次介入前）則完全確定。
處理：`--dev` 建置提供 `&freeze` 凍結控制器；正式驗收的截圖比對以凍結模式進行，兩個建置（重構前 reference 重建版 vs 重構後）在凍結模式下逐像素比對。
另外 `test/harness/shim.js` 會拒絕 pointer lock：headless 下 pointer lock 的「滑鼠回中」事件落在哪一幀取決於真實時間，會隨機轉動相機。

### K-3 `test/baseline/layout.json` 的字母座標產生環境與本機不同
字母（金色 glint 字）的亂數消耗量取決於 canvas 字型點陣化的覆蓋像素（`world.js` letters 迴圈對每個 alpha≥140 的像素呼叫 `rnd()`）。`layout.json` 是在 kit 作者的機器（不同字型環境）產生的，其 T/A/G/E 值在本機**無法由任何建置重現**——包含 kit 附的 `utage-baseline.html` 本身。
本機驗證結果：重構前 baseline HTML 與重構後版本在本機產生的 5 個字母座標**完全相同**（16 位以上有效數字）；寶箱、6 個景點、種子與 `layout.json` 完全一致。字型堆疊維持 `'900 80px "Microsoft JhengHei","PingFang TC","Noto Sans CJK TC","Arial Black",sans-serif'` 不變。

### K-4 `?q=low` 是新功能
舊版沒有畫質 URL 參數（比對基準時誤用會造成 Low vs High 的假差異）。重構版依 SA 11.3 支援 `?q=low`／`#low`。
