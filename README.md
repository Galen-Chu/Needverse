# Needverse

把已驗收的海洋 3D 禮物世界（WebGPU、單一 HTML 檔）重構成 `core + gift + params + themes` 架構，並新增宇宙主題。
同一個世界、同一份佈局，換一個宇宙給你重要的人。

## 快速開始

```bash
npm install
node build.mjs gifts/utage.js          # 產出 dist/utage.html（正式版，單檔、無網路依賴）
node build.mjs gifts/utage.js --dev    # 開發版：#test 測試掛勾、&freeze 測試用
```

用 Chrome/Edge 開啟 `dist/utage.html` 即可（需要 WebGPU）。

## 目錄

- `core/` 引擎：GPU、渲染迴圈、相機、輸入、共用 shader 段落
- `params/` 亂數、佈局（所有座標只在這裡算一次）、preset schema
- `gift/` 禮物層：選單、收集、寶藏、種植、字串
- `themes/ocean` `themes/space` 主題：網格、外觀 shader、音訊、預設
- `gifts/` 禮物設定檔（範例：`utage.js`）
- `test/` 無頭截圖工具、基準資料
- `dev-kit/` 開發交付包（SA v1.1 規格、設計、測試工具；與程式碼同步版本控管，規格以 SA 為準）
- `docs/DECISIONS.md` 開發期間的決定與已知偏離

授權：MIT（原作 Abyssal Garden by Noniv）。
