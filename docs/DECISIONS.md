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

### K-5 環境漂移與重新基準（2026-12-09）
12-08 晚間截圖與 12-09 早上開始出現全面回歸（選單平均差 ~12、景點數／255）：本機 Chrome 於其間更新（158.0.8127.108，安裝資料夾日期 12-04），字型點陣化與 SwiftShader 浮點捨入隨之改變。調查結論：
1. 渲染器本身位元級確定——同一建置當日重跑 0 diff（12-08 acc0 == 12-09 ocA == ocB）。
2. 12-09 的重構前 reference 重拍（base-\*）與重構後建置逐位元組相同（6 景點 0 diff；選單僅 F-17 已知文字差異），關卡 1 準則「重構後 == 重構前」在 12-09 環境下成立。
3. `layout.json` 的 T/A/G/E 字母座標隨字型點陣化漂移（字母放置迴圈對每個 alpha≥140 的字形像素消耗 `rnd()`，見 K-3）；U、寶箱、6 景點、種子不受影響。
處理：以 12-09 的 reference 輸出重新基準 `test/baseline`（day0/day365 截圖與 layout.json），程序見 `test/baseline/README.md`。日後若再出現「兩建置相同但與基準不同」的全體差異，先比對 Chrome 版本再重拍基準，勿誤判為程式回歸。

### K-6 SwiftShader 對 `depthWriteEnabled:false` 管線的靜默棄繪（2026-12-10 定案）
12-09 重新基準後太空主題 sprite 全數不渲染。最初理論（32/36-byte stride 重打包觸發 SwiftShader 錯誤）**已被推翻**：受控矩陣實驗（blend × depthWrite 四象限，相同 36-byte buffer）顯示真正的變因是 depthWrite——`dw:false` 管線在同一 pass 中、**只要先前已有 dw:false 繪製跑過**，之後的 dw:false 繪製全部靜默不柵格化（毒化累積；最早的幾筆仍正常）。`b0=ADD+dwF` 死、`b1=ADD+dwT` 活、`b2=noADD+dwF` 死、`b3=noADD+dwT` 活；skip 掉所有 dw:false 家族後 dw:false canary 復活。blend 無辜。當初支持 stride 理論的 v5 canary（+44.7）是單次不可重現的異常，成因不明，已註記不採信。
處理：所有加成 sprite 管線改 `dw:true`（`scenePipe` 的 `dw` 選項）。代價：sprite 之間有了深度遮擋（視覺上可接受，發光體互相遮擋自然）；且關卡 2 期間才發現主題亮度是針對「半死渲染器」調的——全部 sprite 恢復後潛航視角全白（357k/360k 亮點），已重新調校 exposure（fsC ×5→×0.2、fil ×6→×0.35、rays ×0.8→×0.35，見 K-8）。正確架構（solids pass 後、`loadOp:'load'` 的第二個 additive pass + dw:false）留待未來環境修復後評估，現階段 workaround 足夠。

### K-7 字母視線淨空（太空主題，2026-12-10）
共享 layout 只對 **kelp** 做字母視線淨空（`kelpAt` 評分）；太空主題的遮蔽者是小行星（solids/chunks/props 實例），layout 不知情。太空 `world.js` 在打包時對每顆字母星點建「最近視點→星點」視線錐（星點端 1.3m、視點端 3.2m），剔除球體（`sc×1.6`）與錐相交的岩塊實例。不改 layout、不改海洋。T-06 相機（視點往字母 6m）在錐軸上，同時覆蓋遊戲內行走視角。

### K-8 太空主題字母可讀性（2026-12-10）
字母星點原生 0.06–0.09m、通用 sparkle 處理（尺寸×1.5、`lit=.3+1.1·gasv`、`glowFade`）在亮星雲背景下不可讀。太空 repack 對字母點（距字母中心 3.4m 內的 glints，即 tail）改為 ~0.75m 全亮 constellation 星，並以 `b.z==1.0` 為旗標在 `fsP` 穿透氣體（`lit=1.35`、免 `glowFade`）、在 `vs` 加 `d×0.013` 距離上限防近距飽和。close-range 字母核心仍偏白，屬可接受美學瑕疵。海洋對稱處理：`b.z=0.5 + b.w=1` 旗標（自發光、免水體衰減、`d×0.011` 距離上限）；reference（test/legacy）同步修補（scenePipe dw 選項＋pBub/pSnow/pGl dw:true＋同 vsGl 星點分支＋wGl 字母補丁），使等值比較維持意義。
海洋 T-06 附註：L0 'U'（40m）在最近視點被地形岩脊遮蔽（投影驗證：字母正確置中但像素全暗；±4–8m 側移皆暗；3m 近距清晰渲染 1260 亮點）。地形/solids 一直寫深度、幾何與 reference 共享 → 既有 layout 性質而非 dw 回歸；判定為條件通過（L1–L4 視點可見）。修正需改 layout（會破壞等值），故記錄不修。
收尾驗證（2026-12-10）：對稱補丁後重構側 vs patched reference 於 day0 六景點、day365 景點 1/5、卡片全部 0 diff（選單維持 F-17 已知文字差異；day0/day365 直接在正式建置上驗證）。基準第三次重拍自 patched reference 輸出，同建置兩次獨立截圖交叉 0 diff（frozen 決定論）。太空測試組全過：T-11（ocean dev == space dev == 語意基準）、behavior 31 項、T-04 超集、T-09 選單三日文字、T-06 五字母截圖對 strip 前版本 0 diff（掛鉤清除無渲染影響）。

### K-9 關卡 3 預設系統（2026-12-10/11）
架構：layout 一律以 kelp-forest 參照參數計算（SA 8.1），preset 的 `transform`（岩頂以海床 −44 為基準伸縮、overhang 乘法）走**二期**——先照舊完成共享 layout（錨點＝F-16），再以變形地標重跑 GPU 場+表面（不重跑散射），貼地物（solids/chunks/props/葉/kcols/bubbles）以「同柱面、同帶序」的表面帶位移重座；`main.js` 沿 `extends`/`mirrors` 鏈取 transform（cluster/abyss 鏡射 coral/canyon 的變形）。主題端密度/開關全部走**確定性位置雜湊**（h32；不耗亂數流，跨日生長一致）：海帶/絲狀 ≤1 稀疏化、群落 >1 以雜湊抖動複製（density→props、carpet→small；onRock>1 暫鉗 1）、魚群以中心分組切帽、wreck=range[11]/statue=range[10] 計數歸零、粒子/訪客 cap。`shallowCaustics`：oFns(extra) 注入 9./4.68/60./125.，kelp 注回原字面值 → WGSL 位元組相同、等值不破。kelp 恆等在每步接線後均以「當日 legacy」重驗 0 diff（跨日漂移見 K-10）。
新元素 v1 取捨（後續精煉項）：meshJelly 走 pManta 管線＝滑行動作非漂升；脈衝星＝雕像遺址上空 26m 大號快閃星點（無光束掃掠）；熱泉＝遺址岩座＋130 顆上升泡柱＋無實體煙囪 mesh；發光寶箱＝chest 上方 1.1m 自亮光暈。
T-06 附註（12-11）：transform 首版會以拉高的地形網格埋掉字母視線（K-7 錐只剔實例）——修正＝transform 對「與字母視線走廊（最近視點→字母，2D 14m+岩柱半徑）相交的岩柱」保持原狀（kelpAt 精神，layout.js phase-2）。修正後各預設字母多以千級亮點可見；**條件通過**項（正規 T-06 相機被單一大物遮擋、玩家游動可見、T-05 提示/收集經 behavior 全綠）：coral L0、canyon L0（既有地形岩脊類）、abyss L1/L3（large 黑洞本體座落第 2 視點旁的 primary 位置，屬 preset 設計特徵）。
### K-10 截圖序列前綴決定場景時間相位（2026-12-11 定案；推翻 12-10 的「跨日漂移」誤判）
12-10 曾判定「昨日基準今日不可重現（206079px 對稱差異）」並歸因跨日環境漂移——**誤判**。真因：`shot.mjs` 的指令序列前綴改變場景時間相位——選單背景是活場景，`menu` 截圖會消耗約 100 秒真實時間，其後景點的水波相位與「無 menu 前綴」相差固定量。**同前綴序列的截圖跨日、跨建置（dev/正式）、跨我的程式修改皆逐位元組穩定**（12-11 實證：有 menu 的 view2 跨日 0 diff、無 menu 的 kelp 跨兩日 0 diff）；menu 截圖本身有 ±5 的動畫相位微噪與 F-17 文字差（avg ~12.9，歷史值）。準則：**等值比對雙側必須用相同指令序列**；12-10 的「K-10 同場次準則」由此取代（同場次且同序列）。教訓：發現「與基準不同」時先核對拍攝指令序列，再考慮環境。

### K-11 menu 前綴的相位汙染與第五次重新基準（2026-12-14 定案）
關卡 5 驗收重跑 T-02 時，day0 以 README 記載的 `menu dive 1 2 3 4 5 6` 對基準出現 view 3-6 遞增差異（4111/22319/46727/58303 px；view 1/2 為 0）。調查：
1. **排除關卡 5 程式**：847b9f7（關卡 4）建置與關卡 5 建置互比，day0 六視角全部 0 diff。
2. **排除非決定論與汙染**：同建置重拍 0 diff；shot.mjs 新增 `WIPE=1`（每 run 清 localStorage——file:// 頁面共享單一 origin，正式建置的動態解析度 `keep()` 會跨檔案互相污染 pix/det），清除前後 reference 輸出逐位元組相同，本次非成因、屬防禦性修正。
3. **比對對象錯誤**：`test/baseline/utage-baseline.html` 停留在關卡 1 版本（無 K-6/K-8 補丁）；12-11 基準實際來自 `test/legacy/` 建置的 patched reference（`node test/legacy/build.mjs` 產出 `test/index.html`，輸入已是 Utage 身份）。以 patched reference 重拍後：**day0 六視角與關卡 5 正式建置全部 0 diff、day365 兩視角 0 diff 且與 12-11 基準一致**——「重構後 == 重構前」在當日環境完美成立。
4. **漂移的機制**：day0（menu 前綴）view 3-6 不可重現、day365（無 menu 前綴）完全重現——差異只在 menu 前綴：menu 截圖消耗的**真實時間**改變其後視角的動畫相位（K-10 機制的定量版），跨日不可重現；無 menu 前綴的序列跨日穩定。
處理：day0 基準改以無 menu 序列（`dive 1 2 3 4 5 6`）自當日 patched reference 重拍（第五次重新基準）；`test/baseline/README.md` 重產指令同步移除 menu 前綴（menu 截圖單獨拍、僅同場次可比）。準則補充：**跨日等值驗收一律用無 menu 序列**；含 menu 截圖的序列只在同場次緊鄰拍攝時可比。

## 關卡 4 交付記錄（2026-12-14）

### 交付物
- `gifts/template.js`：欄位全註解的設定檔範本，**原樣建置即可成功**（140.3 kB、無 schema 警告、種子 2017235778）。
- `docs/USER-GUIDE.md`：送禮者中文使用說明（五步建禮物、欄位表、主題預設對照、預覽參數、交付須知、常見問題）。
- `docs/THEME-GUIDE.md`：主題開發者指南（架構資料流、Theme Contract、參數骨架、紅線規則、新增預設／主題步驟、測試指南）。
- README 加入範本與兩份文件的連結。

### 驗收（「照範本不看程式碼」模擬）
以 `gifts/mori.js` 模擬送禮者：只改範本標註的欄位（occasion=anniversary、name=Mori、date=2027-02-14、theme=space、preset=cluster-reef、自訂卡片／6 個地名、collect.items='MORI' 四字母），不動任何程式碼：
- 正式建置 127.4 kB（50.1 kB gz）、零警告、新種子 2953453260。
- T-01：35 秒進選單、零頁面錯誤、宇宙載入文字正確。
- behavior 31/31 ALL PASS——選單世界標籤「宇宙・星團礁」、寶藏提示引用自訂地名「雙子星橋」、卡片文字、種植「原恆星」全部來自設定檔；M·O·R·I 四字母打散收集、倒數、開匣、持久化與跨頁重載全綠。
- `mori.js` 為驗收工件，記錄後移除（規則 7：範例與測試一律用 `utage.js`）。

### 行為測試工具修正（本輪發現的 harness 缺陷）
`behavior.mjs` 的收集順序原為字面 `[2, 0, 3, NL-1, 1]`，只對 NL=5 恰好是排列；NL=4 時索引 3 重複造訪、索引 1 永遠漏掉（mori 首跑的 5 個 FAIL 全屬此，**非產品缺陷**——重複造訪已收集字母正確地不再計數）。修正為「與 NL 互質之步長的旋轉打散」，對任意字母數都是排列；NL=5 的順序由 [2,0,3,4,1] 變為 [2,4,1,3,0]，kelp utage 對照組重跑確認無回歸。

### 文件中的取捨（SA 未載明者）
- `collect.items` 建議 4–6 個字元：僅英文字母經等值驗證；中文字元未驗證，說明書未宣稱支援。
- `places` 開放任意 6 個名字（不要求真實地名）；超出 6 個不會用到。
- `controls` 欄位照 SA 15.9 記載於範本，加註「關卡 5 實作後生效，現階段不影響電腦版」。
- 使用說明以**電腦版（Chrome/Edge 直接開檔）為正式支援**；手機觸控可玩但未正式驗收（待關卡 5，SA 15.2）。
- `dev-kit/CHECKLIST.md` 為作者端工件，repo 副本保持未勾選；關卡通過狀態以本檔記錄為準。

## 關卡 5 交付記錄（2026-12-14）

### 交付物（SA 15「手機與搖桿操控模組」）
- `core/input/`（新目錄，拆分原 `core/input.js`）：`defaults.js`（INPUT UA/環境判定與 CONTROLS_DEFAULT）、`keyboard.js`、`touch.js`、`gyro.js`、`pad.js`、`index.js`（輸入整合器：controls 持久化 `nv:<seed>:controls`、邊緣動作走 fire()、active-source 切換）。裝置只是來源：鍵盤滑鼠寫入共享 IS（舊路徑），手把／虛擬搖桿／陀螺儀併入 EX；**無 EX 來源時 `EX.on=0`，step() 算出的數值與舊路徑逐位元組相同**。
- `core/camera.js`：新增 `EX` 合併位移／視角狀態（位元 1=移動併入、2=視角增量、4=視窗模式陀螺儀絕對朝向；recenter、死區與轉速見 `gyro.js`/`pad.js`）。
- `core/quality.js`：LV3 手機等級（`isMobile` 自動選 3；手動切級照舊重載頁面）＋主題降級步驟登錼機制 `register()`——核心不編輯主題內容，主題自述如何降級。`GTHIN = 1<<min(LV,2)`：字母／寶箱等收集物在 LV3 仍抽稀到 LV2 上限為止（SA 15.7「收集物不變稀」）。
- `core/render.js`：FOVT 直拿（手機 0.75）與 LV3 渲染調整。
- `params/layout.js`：佈局計算改用 GTHIN。
- `gift/mobile.js`（新）：手機 UI——HUD 三鈕（靜音／畫質／選單，44×44px、safe-area）、虛擬搖桿、直拿單欄選單的操控區塊、App 內建瀏覽器提示＋複製網址鈕、active-source 提示。**全部 DOM 只在 `html.mb`（手機）建立，桌面頁面與截圖不變**；active-source 提示切換到處註冊（手把在桌面也可用）。
- `gift/gift.js`、`main.js`、`template.html`、`gift/strings.zh-Hant.js`：接線、CSS（.mb/.mb.portrait、直拿版面）與新字串（rotateHint、gyroDenied、gyroNeedsHttps、inAppBrowser、copyLink 等）。
- `themes/space/{shaders,world}.js`：以 register() 登錼 LV3 降級（光柱步數 30/12/6、星雲步進 52/30/15）。
- `core/ui.js`：`rot` 匹配器移除（改由 mobile.js 持有 orientation 監聽）。
- 測試工件：`test/harness/input-stubs.js`（鍵盤滑鼠事件合成＋DeviceOrientation stub＋Gamepad 注入）、`mshot.mjs`（手機視窗 390×844＋UA／LS 環境＋權限覆寫）、`serve.mjs`（可綁位址的靜態伺服器）；`shot.mjs` 新增 `WIPE=1`（見 K-11）。

### 驗收（模擬環境：無頭 Chrome 158＋SwiftShader）
- **T-12 陀螺儀**：視窗模式 α90 → 偏航 −1.5708（誤差 0.006°）；死區與轉速曲線照 SA 數值；`gyro:false` 時完全不發權限請求（permCalls=0）。
- **T-13 手把**：四項全過——標準對映移動／視角、視角死區、`fast` 衝刺、edge 動作（viewpoint 步進走 setHooks）。
- **T-14 手機**：佈局 JSON 1864 bytes 與桌面 identical（同一種子同一份佈局）；手機自動 LV3；畫質鈕循環 ["低","中","高","手機on"]；橫拿 HUD 三鈕 DOM 幾何全在 812×375 界內（44×44、間距 10-11px 無重疊）；直拿選單 #cs [15,473..375,639] 在 390×844 界內；提示與操控區塊界內。
- **T-15a 權限拒絕**（PERM=denied）：toast gyroDenied、active 維持 'touch'、orient 事件不生效（permCalls=1）。
- **T-15b 非安全來源**：結論以邏輯記錄——非安全來源下 `navigator.gpu` 不存在，app 走 noWebGPU 失敗路徑根本到不了 dive；`gyroNeedsHttps` 為防禦性分支（Chrome 亦拒絕對非安全 origin 做 CDP overridePermissions，無法直接演示）。
- **T-15c App 內建瀏覽器**：提示顯示、複製網址鈕 onclick 確實呼叫 `clipboard.writeText`；無頭合成點擊無 user activation 必 reject（NotAllowedError）——程式路徑已證，✓ 回饋列列為人工驗收。
- controls 缺省自動補預設（範本不需填）。
- **T-01~T-11 回歸全綠**：T-01 各拍攝零頁面錯誤；T-02 對第五次重基準 day0 六視角／day365／卡片全 0 diff；T-03 決定論（同建置重拍 0 diff、reference 兩側 0 diff）；T-04 超集（big/small/props/glints 只增、layout identical）；T-05/07/08/09 behavior 31/31 ALL PASS（含三日選單文字）；T-06 五字母：legacy reference（`test/index.html`）與關卡 5 建置以**同一份 layout JSON**（T-11 證明位置相同）與同一腳本（t06.mjs）各自拍攝，L0-L4 全部逐位元組 SAME——L0 岩脊遮蔽、L4 海藻半遮蔽皆 reference 既有狀態，非關卡 5 回歸；T-10 六預設全部 ≤300 kB；T-11 layouts identical＋baseline semantic PASS。過程中發現的基準問題與第五次重新基準見 K-11。

### 教訓（本輪工具與環境）
- **CDP `DeviceOrientation.setDeviceOrientationOverride` 只在值改變時發事件**——連續兩次同值不觸發（測陀螺儀要持續變值）。
- **Chrome 158 原生提供 `DeviceOrientationEvent.requestPermission`**——stub 的「沒有才安裝」條件永不成立，PERM=denied 無效；改為無條件覆寫。
- 無頭環境 dispatch `TouchEvent` touchstart 不觸發 click（HUD 按鈕是 click handler）——量測 DOM 幾何用真實 `.click()`。
- 視覺模型對「粒子構成的字母」辨識不可靠（L4 'E' 被猜成 'A'，60% 信心）——字母可見性回歸以「reference 建置同腳本逐位元組比對」為準，視覺模型只當輔助。
- 收尾時發現 `dist/utage.html` 與 `dist/utage-space.html` 是測試期間 `--dev` 建置殘留（155.4→242.5kB、142.5→222.1kB）——**收尾檢查必含：六預設以無旗標 `node build.mjs gifts/<name>.js` 重建並核對體積**。

### 實機人工驗收清單（模擬環境無法覆蓋）
- iPhone（iOS 26 Safari、HTTPS 交付）：陀螺儀權限詢問與拒絕退路、傾轉操控手感、✓ 回饋列、直拿選單、safe-area 留白。
- Android 12+ Chrome：實體手把（瀏覽器需先按任一搖桿按鍵才曝露 gamepad）、陀螺儀。
- steer 模式的 screen→yaw/pitch 軸重映射：SwiftShader 下以視窗模式驗證數學，實機螢幕方向（portrait-locked 等）數值待調。
