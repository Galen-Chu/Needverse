// ============================================================================
// Needverse 禮物設定檔範本（關卡 4）
//
// 做一份新禮物：複製本檔到 gifts/（檔名即輸出檔名，建議用收禮者的英文名，
// 如 gifts/mori.js），改下面的欄位，然後執行：
//     node build.mjs gifts/mori.js
// 產出 dist/mori.html，用 Chrome 或 Edge 開啟即可。完整說明見 docs/USER-GUIDE.md。
//
// 只有這些欄位需要改；其他程式都不用動。同一個 name + date 永遠長出同一個世界。
// ============================================================================
export default {
  // 場合：birthday（生日）| anniversary（紀念日）| graduation（畢業）
  // 決定「第 0 天前」的倒數文字與當天的祝賀文字（見 gift/strings.zh-Hant.js 的 OCCASION）。
  occasion: 'birthday',

  // 收禮者的名字：顯示在倒數與祝賀文字，也是種子的一部分（改名字＝換一個世界）。
  name: 'Friend',

  // 第 0 天（YYYY-MM-DD）：當天顯示祝賀文字，世界從這天開始成長 365 天。也是種子的一部分。
  date: '2027-01-01',

  // 世界標題：顯示在選單第一行與瀏覽器分頁標題（dayLine 會變成「{title}的第 N 天」）。
  title: 'Friend 的海底花園',

  // 主題：ocean（海洋）| space（宇宙）——在建置時決定，只會打包該主題的程式碼。
  theme: 'ocean',

  // 環境預設（6 選 1，須與主題搭配）：
  //   ocean：kelp-forest（海帶森林）| coral-reef（珊瑚礁）| deep-canyon（深海峽谷）
  //   space：nebula-sea（星雲之海）| cluster-reef（星團礁）| black-hole-abyss（黑洞深淵）
  preset: 'kelp-forest',

  // 祝福卡片：找齊收集物、靠近寶藏後顯示。message 的 \n 是換行。
  card: {
    message: '親愛的 Friend：\n願這座花園陪你度過每一天。\n\n生日快樂！',
    from: '— 你的朋友',
  },

  // 6 個景點的名字（由上而下對應數字鍵 1 到 6）。
  // 寶藏解鎖後的提示會用：「按 2 到〈第 2 個名字〉，往前方找找看」。
  places: ['起點灣', '珊瑚谷', '海龜道', '月光礁', '海藻林', '祕密洞'],

  // 收集物：items 的每個字元是一個收集物（金色字母／星座字），全部找齊後寶箱解鎖。
  // 建議 4 到 6 個字元（英文字母已驗證；例：'UTAGE'、'MORI'）。style 固定 'letters'。
  collect: { items: 'HELLO', style: 'letters' },

  // 成長：days = 長滿的天數（預設 365）；visitors 固定 'default'（SA 5.4 的訪客排程）。
  growth: { days: 365, visitors: 'default' },

  // 種植：收禮者可以按 G 在前方的地面種下東西（海洋＝珊瑚／海綿，宇宙＝原恆星），
  // growDays 天內慢慢長大。enabled: false 可以關閉。
  plant: { enabled: true, max: 80, growDays: 14 },

  // 操控（SA 15.9，選填）：手機陀螺儀／手把設定，已實作（關卡 5）。不填即使用預設值；
  // 收禮者也能在遊戲選單的「操控」區自行開關。gyro=false 可避免 iOS 跳出權限詢問。
  // controls: { gyro: true, gamepad: true, defaultMode: 'window', virtualStick: false },

  // 想讓「同一個名字」長出不同的世界時才填（會改變種子）；平常保持 ''。
  seedSalt: '',
};
