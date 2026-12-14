# AGENTS.md

給在本倉庫工作的開發 Agent（人或 AI）的須知。專案狀態與所有決定的權威記錄在
`docs/DECISIONS.md`；規格的權威是 `dev-kit/docs/SA-v1.1.md`。本檔只是導讀，兩者衝突時以其一為準。

## 專案現況（2026-12-14）

Needverse：把一份設定檔建置成單一 HTML 檔的 WebGPU 3D 禮物世界（core＋gift＋params＋themes
架構，≤300 KB、無網路依賴）。SA 第 13 節的五個關卡**全部完成**並通過自動驗收——
重構等值（重構前後截圖逐位元組相同）、宇宙主題、六個環境預設、範本與雙指南、手機與搖桿。
各關的交付物與驗證數據見 `docs/DECISIONS.md` 的「關卡 N 交付記錄」各節。
尚未完成：實機人工驗收（`dev-kit/CHECKLIST.md` 兩個人工段落）與 steer 模式實機軸向調校。

## 動手前必讀（按順序）

1. `README.md` — 倉庫地圖、快速開始。
2. `dev-kit/README.md` — 原始任務書（關卡定義、執行順序）。
3. `dev-kit/docs/SA-v1.1.md` — 規格唯一依據；測試編號 T-01～T-15 定義在 SA 12.1。
4. `docs/DECISIONS.md` — 所有開發決定與已知偏離 K-1～K-11；動測試前務必看 K-10、K-11。
5. `test/baseline/README.md` 與 `dev-kit/test/harness/README.md` — 基準資料與無頭工具。

## 不可違反的紅線（SA 與 dev-kit 規則的摘錄，違反即打回）

1. **種子相容**：種子公式、噪聲偏移 `GOFF`、亂數分流編號與消耗順序不得改變；主題外觀細節只用 100 以上的分流編號。
2. **所有位置由 `params/layout.js` 算一次**，主題只負責畫（SA 8.5）。
3. **只增不減**：亂數消耗次數不得依成長值改變，只能用出生門檻決定元素出現與否。
4. **不用 `Math.random()`**（收禮者種植外觀除外）。
5. **主題不碰 DOM**；介面文字全部來自 `gift/strings.zh-Hant.js` 與設定檔。
6. **單一 HTML、≤300 KB、無網路依賴**；保留原作 MIT 標示。
7. 範例與測試一律用 `gifts/utage.js`；已送出的 `Tailin.html` 不重建、不當基準。
8. **操控只產生意圖**：輸入來源只寫入意圖（`core/input/`），相機與遊戲邏輯不變——
   `EX.on=0`（無手把／搖桿／陀螺儀）時鍵盤滑鼠的每幀數值與舊路徑**逐位元組相同**，這是 T-01～T-11 截圖不變的前提。
9. 收集物（字母／寶箱）抽稀上限 `GTHIN`：LV3（手機）不得比 LV2 更稀（SA 15.7「收集物不變稀」）。

## 建置

```bash
node build.mjs gifts/utage.js        # 正式版 → dist/utage.html
node build.mjs gifts/utage.js --dev  # 測試掛勾（#test、&freeze、window.__g）
node build.mjs gifts/utage.js --readable
```

- 種子由 `name + date + seedSalt` 決定——**複製設定檔改名會得到不同的世界**。
- **收尾檢查必含**：六個預設與 `utage.html` 全部以無旗標正式建置重建並核對體積
  （`--dev` 殘留曾兩次混進 dist/：155→242 kB，體積核對會抓到）。
- 正式建置沒有測試掛勾（D-6）：需要 `__g.lookAt`／`__g.layout` 時用 `--dev` 建置；
  兩種建置的渲染已驗證逐位元組一致。

## 測試實務（無頭 Chrome＋SwiftShader）

- **一次只能跑一個瀏覽器**（單一 SwiftShader）；拍攝期間避免 CPU 競爭。
- **等值比對雙側必須用相同指令序列**；**跨日等值一律用無 menu 前綴的序列**（K-10/K-11：
  menu 截圖消耗的真實時間會改變其後視角的動畫相位，跨日不可重現）。
- `shot.mjs`：`WIPE=1` 清 localStorage（file:// 共享單一 origin）、`SHOT_STORAGE=K=V` 預寫、`?q=low`。
- `mshot.mjs`：手機模擬（`orient:`／`pad:`／`tap` 指令；`PERM`／`UA`／`LS`／`MOBILE`／`PORTRAIT` 環境變數）。
- 基準比對對象是 `node test/legacy/build.mjs` 產出的 patched reference（`test/index.html`），
  **不是** `test/baseline/utage-baseline.html`（那是關卡 1 版本，見 K-11）；重產指令見 `test/baseline/README.md`。
- CDP orientation override 只在值改變時發事件；Chrome 158 起原生有
  `DeviceOrientationEvent.requestPermission`，stub 必須無條件覆寫。

## 慣例

- 開發決定與 SA 的偏離一律記進 `docs/DECISIONS.md`（已知偏離用 K- 編號延續）；SA 定稿不事後改寫。
- `dev-kit/CHECKLIST.md` 在 repo 副本保持未勾選（作者端工件）；關卡通過狀態以 DECISIONS 交付記錄為準。
- commit 訊息用繁體中文；Windows 環境下 push 用 Bash 工具（PowerShell 執行時 Git Credential Manager 會失敗）。
