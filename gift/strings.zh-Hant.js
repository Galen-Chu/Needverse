// UI strings (SA 5.8). Placeholders: {name} {title} {n} {day} {visitor} {x} {k} {place} {dir}
// {collectible} {treasure} {plant} come from theme.meta.names. Occasion-specific lines live under OCCASION.
export const OCCASION = {
  birthday:    { countdown: '距離 {name} 的生日還有 {n} 天，花園正在等你', today: '🎂 生日快樂，{name}！' },
  anniversary: { countdown: '距離 {name} 的紀念日還有 {n} 天', today: '紀念日快樂，{name}！' },
  graduation:  { countdown: '距離 {name} 畢業還有 {n} 天', today: '🎓 畢業快樂，{name}！' },
};

export const STRINGS = {
  // loading (theme.meta.ui.loading overrides the middle steps)
  loadingStart: '準備潛水…',
  noWebGPU: '這個世界需要 WebGPU：請用最新版的電腦版 Chrome、Edge，或 iPhone（iOS 26 以上）的 Safari、Android 的 Chrome 開啟。',
  noAdapter: '找不到可用的顯示卡（WebGPU）。請用最新版的 Chrome 或 Edge 開啟。',
  deviceLost: '顯示卡中斷了，重新整理頁面再試一次。',
  browserHint: '建議使用電腦版 Chrome 或 Edge 開啟',
  inAppBrowser: '這個 App 內建的瀏覽器可能打不開這個世界，請點右上角選單，改用 Safari 或 Chrome 開啟。',
  copyLink: '複製網址',

  // menu
  enter: '潛入花園',            // space theme: theme.meta.ui may override (e.g. 飛進星海)
  resume: '繼續',
  quality: '畫質', qualityLow: '低', qualityMid: '中', qualityHigh: '高',
  dayLine: '{title}的第 {day} 天',
  nextVisitor: ' · {n} 天後：{visitor}',
  allGrown: ' · 花園已經長滿了',
  planted: ' · 你種了 {n} 株',
  worldLabel: '{label}',        // e.g. 海洋・海帶森林 (SA 11.5)
  collectHint: '{collectibleCount} 個{collectible}藏在這裡，還差 {n} 個，找齊就能打開{treasure}',
  treasureOpenHint: '{treasure}已經打開了：按 {k} 到{place}，往前方找找看',

  // controls
  keysMove: '游動', keysUpDown: '下潛 / 上浮', keysFast: '加速', keysViews: '回憶景點', keysPlant: '種一株{plant}', keysMenu: '選單', keysMute: '靜音',
  touchHint: '按住往前游 · 滑動轉向 · 第二根手指加速',
  gyroHint: '轉動手機看看四周，按住畫面往前游',            // shown once after gyro starts
  steerHint: '傾斜手機轉向，放平就停，按住畫面往前游',
  padHint: '左搖桿游動 · 右搖桿轉向 · A 種植 · 方向鍵切換景點 · Start 選單',
  padConnected: '已連接手把 🎮',
  padDisconnected: '手把已中斷',

  // mobile controls (SA 15.6, 15.8)
  controls: '操控',
  gyroOn: '體感操控', modeWindow: '視窗模式', modeSteer: '方向盤模式', modeWindowDesc: '手機轉到哪就看哪', modeSteerDesc: '傾斜轉向，適合坐著或躺著',
  recenter: '置中', recentered: '已重新置中',
  virtualStick: '虛擬搖桿',
  btnPlant: '種植', btnMenu: '選單',
  gyroDenied: '沒有取得動作感應權限，改用手指滑動轉向；可在選單重新開啟體感操控',
  gyroNeedsHttps: '用網址開啟才能使用體感操控，現在改用手指滑動轉向',
  gyroUnavailable: '這台裝置沒有提供動作感應，改用手指滑動轉向',
  rotateHint: '橫拿手機視野更大',
  qualityMobile: '手機',

  // in-world toasts
  near: '附近有一個{collectible}，大約在你的{dir} ✨',
  found: '找到{collectible}「{x}」，還差 {n} 個',
  foundAll: '{items} 全部找齊了！{treasure}打開了：按 {k} 到{place}，往前方找找看 ✨',
  locked: '{treasure}還鎖著，還差 {n} 個{collectible}',
  plantOk: '種下了第 {n} 株{plant}，它會在兩週內慢慢長大',
  plantFull: '已經種滿了 🌊',
  plantTooFar: '這裡太遠了，靠近一點再種',

  // direction words for the near hint
  dir: { front: '前方', back: '後方', left: '左邊', right: '右邊', frontLeft: '前左方', frontRight: '前右方', backLeft: '後左方', backRight: '後右方', up: '上方', down: '下方' },

  credit: '原作：Abyssal Garden by Noniv（MIT）',
};

// fill('{a} x {b}', {a:1, b:2}) -> '1 x 2'
export const fill = (tpl, vars) => tpl.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? vars[k] : '{' + k + '}'));
