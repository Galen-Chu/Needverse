// Same gift as utage.js, built for the space theme (gate 2 / T-11): the name and date are identical,
// so the seed and therefore every position — viewpoints, landmarks, letters, the treasure — are too.
// Only the theme and preset differ; the title reads for the star-sea version.
export default {
  occasion: 'birthday',
  name: 'Utage',
  date: '2026-11-22',
  title: 'Utage 的星海',
  theme: 'space',
  preset: 'nebula-sea',
  card: {
    message: '恭喜 Utage！\n你成功蛻變了，\n這是專屬於「宴然」的修煉領域！\n\n祝你生日快樂！',
    from: '— Galen',
  },
  places: ['龍洞灣', '蘭嶼', '綠島', '小琉球', '恆春半島', '南方四島'],
  collect: { items: 'UTAGE', style: 'letters' },
  growth: { days: 365, visitors: 'default' },
  plant: { enabled: true, max: 80, growDays: 14 },
  seedSalt: '',
};
