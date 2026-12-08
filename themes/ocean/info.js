// Ocean theme identity (node-safe: imported by build.mjs for RUNTIME, and by index.js for the meta).
export const INFO = {
  id: 'ocean',
  label: '海洋',
  names: { collectible: '金色字母', treasure: '寶箱', plant: '珊瑚' },
  plantKinds: { 0: '海綿', 1: '海綿', 2: '海綿', 3: '珊瑚', 4: '珊瑚', 5: '珊瑚' },
  palette: {
    bg: '#1a1208', themeColor: '#1a1208', favicon: '#f0b43c',
  },
  loading: ['調配海水的顏色…', '雕塑專屬的海床…', '鑿出峽谷與拱門…', '種下海帶森林…', '安放沉船和寶箱…', '讓陽光照進來…'],
  visitorLabels: ['兩群新的魚', '第三隻魔鬼魟', '遠方的魚群', '第四隻魔鬼魟', '深海魚群', '第五隻魔鬼魟', '最後兩群魚', '第六隻魔鬼魟', '長滿的花園'],
  enter: '潛入花園',
  presetLabels: { 'kelp-forest': '海帶森林', 'coral-reef': '珊瑚礁', 'deep-canyon': '深海峽谷' },
};
