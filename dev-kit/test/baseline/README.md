# 關卡 1 基準（Utage，重構前）

這些檔案是「重構前」的海洋版，用 `spec/gifts/utage.js` 的內容建置後截下的基準。重構後的 `dist/utage.html` 必須產生完全相同的截圖與座標，才算通過關卡 1（SA 13、`CHECKLIST.md`）。

## 檔案

| 檔案 | 內容 |
| --- | --- |
| `utage-baseline.html` | 以 `reference/ocean-current` 原始碼建置，只把 `gift.js` 的名字、標題、祝福改成 Utage |
| `gift.utage-baseline.js` | 建置時用的 `gift.js`（與 reference 版只差名字、標題、祝福三處） |
| `layout.json` | 第 0 天的寶箱、5 個字母、6 個景點的世界座標；種子 1246926515 |
| `shots/day0-menu.png` | 選單（第 0 天：「花園的第 1 天 · 3 天後：兩群新的魚」） |
| `shots/day0-1.png` 到 `day0-6.png` | 第 0 天的 6 個景點 |
| `shots/day365-1.png`、`day365-5.png` | 第 365 天的景點 1、5（海帶長滿、訪客到齊） |
| `shots/card.png` | 收集完成後靠近寶箱時的祝福卡片 |
| `contact-sheet.png` | 以上截圖的總覽 |

## 如何重新產生

```bash
cd test/harness && npm install
U="file:///abs/path/test/baseline/utage-baseline.html"
node shot.mjs "$U?day=0#test"   out/day0   menu dive 1 2 3 4 5 6
node shot.mjs "$U?day=365#test" out/day365 dive 1 5
```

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

## 手機橫向參考圖（v1.1 新增）

`shots/mobile-landscape-day0-1-current.png`：現行海洋版在 `mshot.mjs` 的手機橫拿模擬（844×390、觸控、iPhone UA）下的景點 1。只用來確認手機模擬環境能正常載入與截圖，**不是**關卡比對基準；手機畫質等級（SA 15.7）完成後畫面會不同。
