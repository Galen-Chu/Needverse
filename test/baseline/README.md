# 關卡 1 基準（Utage，重構前）

這些檔案是「重構前」的海洋版，用 `spec/gifts/utage.js` 的內容建置後截下的基準。重構後的 `dist/utage.html` 必須產生完全相同的截圖與座標，才算通過關卡 1（SA 13、`CHECKLIST.md`）。

> **2026-12-09 重新基準**：本機 Chrome 更新（158.0.8127.108，資料夾日期 12-04）改變了字型點陣化與 SwiftShader 捨入，舊基準（12-07 產生）自 12-09 起無法由任何建置重現。驗證：重構前 reference 與重構後建置在 12-09 仍彼此逐位元組相同（6 個景點 0 diff），故關卡 1 準則（重構後 == 重構前）成立，改以 12-09 的 reference 輸出重新基準。受影響：`shots/day0-*`（選單維持已知 F-17 文字差異）、`shots/day365-*`、`layout.json`（T/A/G/E 座標隨字型點陣化漂移；U、寶箱、6 景點、種子不變）。詳見 `docs/DECISIONS.md` K-5。

> **2026-12-10 第三次重新基準**：K-6 修復（sprite 管線 `dw:true`）與 K-8 字母強化以對稱補丁套進 reference（`test/legacy`），重拍前先驗證等價：重構側 vs patched reference 在 day0 六景點、day365 景點 1/5、卡片全部 0 diff（選單維持 F-17 已知文字差異；正式建置亦驗證）。本次基準即為該 patched reference 的輸出；同建置兩次獨立截圖交叉比對 0 diff（frozen 決定論）。`layout.json` 不變（K-6/K-8 補丁只在渲染層，不動 layout 生成）。詳見 `docs/DECISIONS.md` K-6/K-8。

> **2026-12-11 第四次重新基準**：關卡 3 收尾重拍（reference 內容不變，同 patched reference）。過程中定案 K-10：截圖的**指令序列前綴**（`menu` 在不在景點之前）決定場景時間相位——等值比對雙側必須用相同序列（本次 kelp 正式建置以 `menu dive 1` 對 `day0-1` 得 0 diff；同前綴截圖跨日、跨 dev/正式建置皆逐位元組穩定）。`layout.json` 仍不變。

> **2026-12-14 第五次重新基準（K-11）**：關卡 5 驗收發現 menu 前綴的**跨日不穩定**——`menu` 截圖消耗的真實時間改變其後視角的動畫相位，同序列隔日即漂（view 3-6 遞增差異），而無 menu 序列跨日逐位元組穩定（day365 基準當日 0 diff 重現）。本次 day0 六景點改以**無 menu 序列**自當日 patched reference 重拍；等值驗證：patched reference 與關卡 5 正式建置在 day0（兩種序列）、day365 全部 0 diff。`day0-menu.png` 保留 12-11 版（微噪 ±5 範圍）。另外 `utage-baseline.html` 為關卡 1 版本（無 K-6/K-8 補丁），**比對請一律用 `test/legacy/` 建置的 `test/index.html`**（`node test/legacy/build.mjs`，輸入已是 Utage 身份）。詳見 `docs/DECISIONS.md` K-11。

## 檔案

| 檔案 | 內容 |
| --- | --- |
| `utage-baseline.html` | 以 `reference/ocean-current` 原始碼建置，只把 `gift.js` 的名字、標題、祝福改成 Utage（**關卡 1 版本，未含 K-6/K-8 補丁——比對請改用 `test/index.html`**） |
| `gift.utage-baseline.js` | 建置時用的 `gift.js`（與 reference 版只差名字、標題、祝福三處） |
| `layout.json` | 第 0 天的寶箱、5 個字母、6 個景點的世界座標；種子 1246926515 |
| `shots/day0-menu.png` | 選單（第 0 天：「花園的第 1 天 · 3 天後：兩群新的魚」） |
| `shots/day0-1.png` 到 `day0-6.png` | 第 0 天的 6 個景點 |
| `shots/day365-1.png`、`day365-5.png` | 第 365 天的景點 1、5（海帶長滿、訪客到齊） |
| `shots/card.png` | 收集完成後靠近寶箱時的祝福卡片 |
| `contact-sheet.png` | 以上截圖的總覽（12-11 版；day0 六景點已於 12-14 重基準，此圖過時僅供參考） |

## 如何重新產生

```bash
cd test/harness && npm install
node ../legacy/build.mjs                 # 產出 test/index.html（patched reference，Utage 身份）
U="file:///abs/path/test/index.html"
WIPE=1 node shot.mjs "$U?day=0#test"   out/day0   dive 1 2 3 4 5 6
WIPE=1 node shot.mjs "$U?day=365#test" out/day365 dive 1 5
```

注意（K-10/K-11）：**景點序列前面不要加 `menu`**——menu 截圖消耗的真實時間會改變後續視角的相位，跨日不可重現；無 menu 序列跨日穩定。`WIPE=1` 清掉 file:// 共享 origin 的 localStorage（否則正式建置的動態解析度 `keep()` 會跨檔案污染 pix/det）。menu 截圖（`menu` 步驟）單獨拍、只在同場次緊鄰拍攝時可比。

卡片截圖：先讓頁面以為 5 個字母都找到了，再把相機放到寶箱前。現行版的存檔鍵是 `'abyssalGift' + 種子 + 'L'`，值為已找到的索引字串：

```js
// 在 shot.mjs 的 evaluateOnNewDocument 加上：
localStorage['abyssalGift1246926515L'] = '01234';
// 參數：dive "js:const c=__g.Wd.chest;__g.lookAt(c.x+Math.sin(c.yaw)*3,c.y+1.5,c.z+Math.cos(c.yaw)*3,c.x,c.y+0.3,c.z)" 0
```

重構後存檔鍵改為 `nv:<seed>:found`（SA 5.7），卡片測試請用新的鍵。

## 比對方式

- 截圖：逐像素比對；工具的時鐘固定，同一個建置檔兩次截圖完全相同（已驗證：重跑選單與景點 1、2，差異為 0），所以門檻設為 0。若重構改變了 GPU 浮點運算順序而出現極小差異，最多允許每個色版差 2 以內，並在交付時說明原因。
- 座標：`layout.json` 的數值必須完全相同（字串化後一致）。
