# Needverse 主題開發者指南

給要新增主題或環境預設的開發者。讀完本檔可以：在現有架構上加一個預設、
評估加一個新主題的工作量、並知道哪些規則絕對不能違反。
規格的完整依據是 `dev-kit/docs/SA-v1.1.md`（特別是第 6、8 節）；本指南是實作視角的導讀。
開發期間的決定與已知偏離記錄在 `docs/DECISIONS.md`（K-1 到 K-11），動手前建議先看 K-9 到 K-11。

## 架構與資料流

```
gifts/<name>.js ─┐
                 ├─ build.mjs ──> dist/<name>.html（單一 HTML檔，正式版無外部依賴）
themes/<id>/ ────┘
```

- 建置時 `build.mjs` 以 esbuild 打包 `main.js`，透過兩個 alias 注入差異：
  `gift-config` → 你那份 `gifts/*.js`；`active-theme` → `themes/<id>/index.js`。
  **只有設定檔指名的主題會被打包**（單檔體積上限 300 kB 的前提）。
- 種子由 `name + date + seedSalt` 算出（`params/schema.js` 的 `seedOf`，FNV-1a），
  連同主題資訊寫進頁面的 `RUNTIME` 物件與 `<html data-theme data-preset>`（SA 11.5）。
- 前端啟動時：讀 `RUNTIME` → `resolvePreset()` 展開參數 → `computeLayout()` 算出
  所有世界座標（景點、寶箱、字母、地標——只在這一步算）→ `theme.build(ctx)` →
  禮物模組接手 `viewpoints()/placeCollectibles()/treasure()/setPlants()`。

## Theme Contract（主題介面）

主題 = `themes/<id>/index.js` 匯出的 `meta`（描述資料）與 `theme`（行為）。
以海洋主題為例（`themes/ocean/index.js`）：

```javascript
export const meta = {
  ...INFO,                    // 來自 info.js：id、label、names、palette、loading、enter、presetLabels
  presets: PRESETS,           // 預設登記表
  scale: { collectRadius, hintRadius, hintResetRadius, cardRadius },  // 距離門檻自報（公尺）
};

export const theme = {
  meta,
  build(ctx) {},              // 載入一次：依 ctx（layout/params/seed/growth/visitors）生成世界
  update(dt, t, cam) {},      // 每幀：主題自己的動畫（海洋全在 shader 裡，此處為空）
  renderScene(enc, rt) {},    // 每幀：畫到 HDR 目標
  dispose() {},
  viewpoints() {},            // 景點清單（共用 layout 的 POSES）
  placeCollectibles(items) {},// 收集物：位置由共用 layout 決定，主題只負責畫
  setCollected(i) {},         // 收集後的視覺回饋
  treasure() {},              // { position, viewpoint }：寶藏位置＋最近景點編號
  setTreasureState(s) {},     // locked / unlocked / opened
  placeAt(x, y, z) {},        // 種植：回傳可放位置或 null
  setPlants(list, growDays) {},
};
```

完整契約（含 BuildContext 欄位與呼叫時序表）見 SA 第 6 節。

## 共用參數骨架（params/）

- **15 層參數**（`LAYERS`）：介質、光線、密度場、地標、柱體、群落、漂石、訪客、
  佈景、粒子、星點、背景、景點。層的鍵名與範圍是主題之間的共用合約，**不得改名**；
  主題專屬參數一律放 `extra`。
- **種子分流**（`STREAMS`）：每個系統用固定編號取獨立亂數流（沿用重構前的 `rseed(n)` 編號，
  1–99）。**主題外觀細節只能用 100 以上**的編號（`THEME_STREAM_MIN`）。
- **預設解析**（`resolvePreset`）：`extends` 同主題深合併；`mirrors` 取**另一主題**預設的
  佈局層（field/landmarks/columns/…/viewpoints，`layoutOnly`）原樣共用——這是 F-16
  「同一份設定、不同主題、同一個世界結構」的機制；`transform` 是佈局層的地標變形
  （關卡 3 的二期變形，見 K-9：岩頂伸縮、貼地物沿帶重座、字母視線走廊保持原狀）。

## 不可違反的規則（紅線）

1. **種子相容**：`seedOf` 公式、噪聲偏移 `GOFF`、STREAMS 編號、每條亂數流的消耗順序都不得改變。
2. **所有位置由 `params/layout.js` 算一次**，主題只畫出來（F-16 的前提）。
3. **只增不減**：亂數消耗不得依成長值改變；元素出現與否用「出生門檻」（位置雜湊）決定。
4. **不用 `Math.random()`**（收禮者種植的外觀變化除外，存進存檔）。
5. **主題不碰 DOM**；介面文字一律來自 `gift/strings.zh-Hant.js`、主題 `names` 與設定檔。
6. **單一 HTML、300 kB 以內、無網路依賴**；保留原作 MIT 標示。
7. 等值比對的截圖**雙側必須用相同指令序列**（K-10）；`menu` 前綴會改變場景時間相位。

## 新增一個環境預設（最常見的工作）

1. 複製 `themes/<id>/presets/` 底下最接近的預設檔，改：
   - `id`／`theme`；同主題變體用 `extends`（繼承再覆寫），跨主題用 `mirrors` 指向
     欲共用佈局的海洋預設。
   - `params`：只寫差異（深合併）。外觀走 15 層；主題專屬的開關與數值放 `extra`。
   - `transform`（選填）：地標變形量。**字母視線走廊會自動保持原狀**（layout.js phase-2）。
2. 在 `themes/<id>/presets/index.js` 的 `PRESETS`／`PRESET_LABELS` 註冊（中文標籯會顯示在選單）。
3. `info.js` 的 `presetLabels` 加上中文名。
4. 驗證：
   - `node build.mjs gifts/<測試禮物>.js`（臨時把 preset 指到新預設）成功、無 `warn:`、
     `dist` 輸出 ≤ 300 kB。
   - T-01（載入零錯誤進選單）：`node test/harness/shot.mjs "file:///D:/Needverse/dist/<檔>.html?day=0" test/out/<前綴> menu`
   - T-11 佈局等值：`node test/harness/layout.mjs` 對照基準（六預設座標必須完全相同）。
   - 收集物可見性（T-06）：從每個字母的最近景點方向截圖，確認沒有被地形或大型物體遮擋
     （遮擋的判定與歷史案例見 K-9 的「條件通過」記錄）。

## 新增一個主題（大工程）

1. 建 `themes/<id>/`：`info.js`（識別資料）、`index.js`（契約實作）、`world.js`
   （世界生成與渲染）、`shaders.js`／`meshes.js`（外觀）、`presets/*.js` 與 `presets/index.js`、
   `audio.js`（可選；不提供則靜音鍵無作用，見 D-3）。
2. `build.mjs` 的 `THEMES` 表加一條；`main.js` 的主題登記表同步。
3. `template.html` 加 `[data-theme="<id>"]` 的介面變數（顏色、卡片、按鈕；
   設計依據 `dev-kit/design/ui-tokens.css` 與 `ui-states.md`）。
4. 至少一個預設用 `mirrors` 共用現有佈局，並通過 T-11（與其他主題座標完全相同）。
5. 全套驗收：T-01 至 T-11（`test/harness/README` 程序）＋行為測試
   `node test/harness/behavior.mjs <url>`（31 項）＋人工驗收清單（`dev-kit/CHECKLIST.md`）。

## 畫質分級

現行三級（`core/quality.js`）：High／Medium／Low，依裝置記憶體與 `pointer:coarse`
初始選擇，存於 `nv:<seed>:quality`；`?q=low` 可強制。降級由主題在 `build()` 時依
等級自行減量（葉片/星點保留率、陰影解析度等）。關卡 5 將新增專屬「手機」等級，
由主題以 `quality.register()` 登記降級步驟（SA 15.7）——降級不得改變佈局與亂數流。

## 測試工具與除錯掛勾

| 指令 | 用途 |
| --- | --- |
| `node build.mjs gifts/utage.js [--dev\|--readable]` | 建置；`--dev` 含測試掛勾 |
| `node test/harness/shot.mjs <url> <prefix> [menu\|dive\|1-9\|js:…]` | 無頭截圖（軟體 WebGPU、時脈凍結） |
| `node test/harness/compare.mjs a.png b.png [maxDiff]` | 逐像素比對（0 = 逐位元組相同） |
| `node test/harness/behavior.mjs [url]` | 31 項行為測試（T-05/07/08、F-17、持久化） |
| `node test/harness/layout.mjs a#test b#test test/baseline/layout.json` | T-11 佈局等值 |

- 掛勾（`--dev` 限定，D-6）：`#test`（`__g`／`__gift`／`__cam`）、`&freeze`、
  `?q=low`／`?day=N`／`?bday`。正式建置完全不含這些程式碼。
- 基準重拍程序與歷史：`test/baseline/README.md`。**先查 Chrome 版本**再懷疑回歸
  （K-5：瀏覽器更新會使舊基準不可重現）；單一 SwiftShader 瀏覽器一次跑一個。
- `test/out/`（gitignore）是工具腳本與輸出區，放一輪調查用的 probe 腳本。

## 還沒做、但介面已預留的事

- **前端主題切換**：`RUNTIME.themes` 目前只有一個值；開放時建置腳本寫入多個主題即可，
  不必改介面結構（SA 11.5）。
- **手機與搖桿**（關卡 5，SA 第 15 節）：`core/input` 將改為「輸入來源 → Intent」架構，
  設定檔的 `controls` 欄位已預留；測試工具 `dev-kit/test/harness/` 已附 `mshot.mjs`、
  `gshot.mjs`、`input-stubs.js` 待接入 repo harness。
