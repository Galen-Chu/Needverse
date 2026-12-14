# 無頭截圖測試工具

在沒有顯示卡的環境（CI、雲端容器）用 Chrome 的軟體 WebGPU（SwiftShader）跑 Needverse 的建置檔並截圖。海洋禮物版與銀河原型都用這套工具驗證過。

## 為什麼需要特殊處理

無頭 Chrome 的 WebGPU 畫布無法建立顯示用的交換鏈（swap chain），直接截圖只會是黑畫面。`shim.js` 在頁面載入前注入，做兩件事：

1. **畫布改為離屏貼圖**：攔截 `getContext('webgpu')`，回傳一個把畫面畫到普通貼圖的假 context；`__grab()` 把貼圖讀回 CPU，畫到覆蓋在原畫布上的 2D 畫布，截圖才看得到。
2. **手動推進幀**：軟體渲染一幀要好幾秒，即時迴圈會卡死。`requestAnimationFrame` 改為排隊，由 `__step(n, dtMs)` 推進；時鐘固定從 1000 ms 起算，所以**同一個建置檔每次截圖都完全相同**（T-03 依賴這點）。

## 安裝與執行

```bash
cd test/harness
npm install                       # 只需要 puppeteer-core
export CHROME=/path/to/chrome     # 預設 /usr/bin/google-chrome；需要支援 WebGPU 的版本
node shot.mjs "file:///abs/path/dist/utage.html?day=0#test" out/day0 menu dive 1 2 3 4 5 6
```

`shot.mjs` 的參數依序執行：

| 參數 | 動作 |
| --- | --- |
| `menu` | 推進一幀並截下選單（不經 `__grab`，所以只有 DOM 選單與模糊背景） |
| `dive` | 按下進入按鈕 |
| `1` 到 `6` | 按數字鍵前往景點，推進 3 幀，截圖存成 `<prefix>-<n>.png` |
| `0` | 不移動，直接推進並截圖（搭配前一個 `js:` 使用） |
| `js:<程式碼>` | 在頁面執行，例如 `js:__g.lookAt(x,y,z,tx,ty,tz)` |

Chrome 啟動參數：Windows 用 `--enable-unsafe-webgpu --use-webgpu-adapter=swiftshader --no-sandbox`，Linux 用 `--enable-unsafe-webgpu --enable-features=Vulkan --use-angle=swiftshader --no-sandbox`（腳本依平台自動選擇）。畫質以網址 `?q=low` 指定；`SHOT_STORAGE=K=V,K2=V2` 在載入前預寫 localStorage（卡片測試：`nv:<seed>:found=01234`）；`WIPE=1` 每次 run 清空 localStorage——file:// 頁面共享單一 origin，不清空時正式建置的動態解析度存檔會污染下一個 run。視窗 800×450。

`gshot.mjs` 是銀河原型用的版本，等待 `window.__ready`、以 `__g.go(i, true)` 切換景點。

## 頁面需要提供的測試掛勾

`--dev` 建置在網址帶 `#test` 時，要把以下物件掛到 `window.__g`（現行海洋版已有，重構後請保留同樣的名稱）：

| 名稱 | 內容 |
| --- | --- |
| `lookAt(px, py, pz, tx, ty, tz)` | 立即移動相機 |
| `Wd.chest` | 寶藏位置 `{x, y, z, yaw}` |
| `Wd.letters` | 收集物 `[[x, y, z, char], ...]` |
| `POSES` | 景點（y 已轉成世界座標） |
| `F` | 相機狀態陣列 |
| `plant()` | 在前方種植 |

重構後建議另外提供 `__g.layout()`，回傳 SA 8.5 的完整佈局（給 T-11 比對座標用）。

## 注意

- 截圖用低畫質、800×450 的軟體渲染，只用來比對差異與抓錯誤，不代表實機效能或最終畫質。
- 第一次載入約 45 到 60 秒，每張景點截圖約 20 秒。
- 寶藏卡片測試需要先把收集進度寫進 localStorage，見 `test/baseline/README.md`。

## 手機與手把測試（v1.1，T-12 至 T-15）

`mshot.mjs` 以手機模擬開啟頁面：844×390 橫拿（`PORTRAIT=1` 改為 390×844 直拿）、觸控、iPhone Safari 的 UA，並額外注入 `input-stubs.js`。

```bash
# 建置檔要用 http://localhost 提供（安全連線環境，isSecureContext 為 true），file:// 不代表手機實際情況
node serve.mjs <dist目錄> 8080 &   # 也可 npx http-server 或 python3 -m http.server；綁特定位址加第三個參數
node mshot.mjs "http://localhost:8080/utage.html?day=0#test" out/m menu dive orient:0,90,0 js:__g.F orient:90,90,0 js:__g.F
```

| 參數 | 動作 |
| --- | --- |
| `orient:α,β,γ` | 以 DevTools 協定 `DeviceOrientation.setDeviceOrientationOverride` 設定手機方向（度），頁面會收到 `deviceorientation` 事件 |
| `pad:connect`、`pad:disconnect` | 模擬手把連接與中斷（觸發 `gamepadconnected` 等事件） |
| `pad:{"axes":[0,-1,0,0],"pressed":[0]}` | 設定手把搖桿與按下的按鈕（標準對應，見 `spec/input/defaults.js`），然後推進 3 幀 |
| `tap`、`hold:<ms>` | 在畫面中央點一下、按住指定毫秒（按住期間推進幀） |
| `step:<n>` | 推進 n 幀 |
| `shot:<名稱>` | 截圖存成 `<prefix>-<名稱>.png` |
| `menu`、`dive`、`0` 到 `6`、`js:` | 與 `shot.mjs` 相同；`js:` 會把回傳值印成 `[js] …` |

環境變數：`PERM=denied` 讓 iOS 式的 `DeviceOrientationEvent.requestPermission()` 回傳拒絕（T-15）；`UA` 覆寫使用者代理；`LS='{"k":v}'` 在載入前預寫 localStorage（物件自動 JSON 序列化）；`MOBILE=0` 改用 800×450 桌面視窗（測桌面手把）。

注意事項（已在本環境驗證）：

- 感應器事件只有在授予 `accelerometer`、`gyroscope`、`magnetometer` 權限後才會送到頁面，`mshot.mjs` 已對頁面的來源自動授權（非安全來源時 Chrome 拒絕 overridePermissions，已包 try/catch 略過）。
- 每次 `orient:` 之後等待 500 ms 再推進幀，事件才會送達；**CDP 的 orientation override 只在值改變時發事件**——連續兩次同值不觸發，測連續轉動要持續變值。
- `input-stubs.js` 取代 `navigator.getGamepads()`，並**無條件覆寫** `DeviceOrientationEvent.requestPermission`——Chrome 158 起原生就有此方法，「沒有才安裝」的寫法會失效。

建議重構後的頁面在 `#test` 時額外提供：`__g.input.active`（目前輸入來源）、`__g.input.mode`（`window` 或 `steer`）、`__g.quality.level`（手機應為 3），方便 T-12 至 T-14 直接讀值比對。
