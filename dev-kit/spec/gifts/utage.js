// Example gift config (SA 5.1). Utage is the project's reference example.
// With this file and theme 'ocean' / preset 'kelp-forest', the refactored build must match test/baseline exactly.
export default {
  occasion: 'birthday',            // birthday | anniversary | graduation
  name: 'Utage',                   // shown in the menu; part of the seed
  date: '2026-11-22',              // day 0
  title: 'Utage 的海底花園',
  theme: 'ocean',                  // ocean | space (decided at build time, written into the page: SA 11.5)
  preset: 'kelp-forest',           // ocean: kelp-forest | coral-reef | deep-canyon; space: nebula-sea | cluster-reef | black-hole-abyss
  card: {
    message: '恭喜 Utage！\n你成功蛻變了，\n這是專屬於「宴然」的修煉領域！\n\n祝你生日快樂！',
    from: '— Galen',
  },
  places: ['龍洞灣', '蘭嶼', '綠島', '小琉球', '恆春半島', '南方四島'],
  collect: { items: 'UTAGE', style: 'letters' },
  growth: { days: 365, visitors: 'default' },
  plant: { enabled: true, max: 80, growDays: 14 },
  controls: { gyro: true, gamepad: true, defaultMode: 'window', virtualStick: false },  // optional (SA 15.9)
  seedSalt: '',                    // keep '' for the baseline seed
};
