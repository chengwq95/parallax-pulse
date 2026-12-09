export type Lang = 'en' | 'zh';

export const APP_NAME = 'Parallax Pulse';
export const FAR_ENOUGH_NAME = 'Far Enough';

const LS_LANG = 'farEnough.lang.v1';

/** A ?lang= link wins, then the visitor's last choice, then the browser's language. */
export function getInitialLang(): Lang {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('lang');
    if (fromUrl === 'en' || fromUrl === 'zh') return fromUrl;
  } catch {
    // ignore malformed URLs
  }
  try {
    const saved = localStorage.getItem(LS_LANG);
    if (saved === 'en' || saved === 'zh') return saved;
  } catch {
    // ignore storage errors
  }
  const preferred = typeof navigator === 'undefined' ? [] : navigator.languages ?? [navigator.language];
  return preferred.some((tag) => tag?.toLowerCase().startsWith('zh')) ? 'zh' : 'en';
}

export function saveLang(lang: Lang): void {
  try {
    localStorage.setItem(LS_LANG, lang);
  } catch {
    // ignore
  }
}

export const COPY = {
  en: {
    scaleExperience: 'Frame two places',
    earthGlobe: 'Earth globe',
    dragToRotateGlobe: 'Drag to rotate',
    resetGlobeView: 'Reset globe view',
    scaleOrigin: 'Origin',
    scaleDestination: 'Target',
    cameraAltitude: 'Camera altitude',
    makePostcard: 'Make postcard',
    from: 'From',
    to: 'To',
    holdToStepBack: 'Hold to step back',
    steppingBack: 'Stepping back…',
    holdingDetent: 'Both in frame',
    keepHoldingSpace: 'Keep holding for space',
    atEdgeOfVoyager: 'At Voyager 1 — release or reset',
    frameBoth: 'Frame both',
    closeUp: 'Close up',
    print: 'Print',
    printPostcard: 'Print postcard',
    distance: 'Distance',
    altitude: 'Altitude',
    lightDelay: 'Light delay',
    bothInFrame: 'Both in frame',
    outOfFrame: 'Out of frame',
    inSamePixel: 'Both fit inside one speck of Earth',
    scaleStreet: 'Street',
    scaleCity: 'City',
    scaleRegion: 'Region',
    scaleContinent: 'Continent',
    scaleEarth: 'Earth',
    scaleLunar: 'Earth–Moon',
    scaleInner: 'Inner Solar System',
    scaleOuter: 'Outer Solar System',
    scaleInterstellar: 'Heliosphere',
    mapAuto: 'Auto',
    mapSat: 'Satellite',
    mapStreet: 'Street',
    offlineNotice: 'Offline atlas active — real coordinates & scale',
    tileFallbackNotice: 'High-zoom imagery unavailable here — showing lower zoom',
    editFromTitle: 'Where are you?',
    editToTitle: 'Where are they?',
    searchPlaceholder: 'Search a city, town, or address…',
    useMyLocation: 'Use my current location',
    locating: 'Locating…',
    locationDenied: 'Location permission declined — search or pick a city below.',
    locationUnavailable: 'Location unavailable on this device — pick a city below.',
    searching: 'Searching places…',
    noResults: 'No matching places found. Try a larger city name.',
    searchError: 'Search service unavailable right now — showing built-in cities.',
    quickPlaces: 'Places',
    celestialPlaces: 'Beyond Earth (real orbits today)',
    sameBlockPreset: 'Down the street (85 m)',
    sameCityPreset: 'Across your city (14 km)',
    antipodePreset: 'Opposite side of Earth',
    swapEnds: 'Swap places',
    close: 'Close',
    soundOn: 'Sound on',
    soundOff: 'Sound muted',
    aboutTitle: 'Scale, Math & Sources',
    postcardTitle: 'Postal Exposure',
    postcardSubtitle: 'Captured at true scale. Add a line before saving or sending.',
    inscriptionLabel: 'Personal note (optional)',
    inscriptionPlaceholder: 'Write a short line for the card…',
    downloadPng: 'Download PNG',
    shareCard: 'Share',
    copiedText: 'Summary copied to clipboard',
    backToCamera: 'Back to aperture',
    sameSky: 'Same sky',
    hoursAhead: (h: number) => (h === 0 ? 'Same hour' : h > 0 ? `+${h}h ahead` : `${h}h behind`),
    solarTimeFallback: 'approx. solar time',
    keysHint: 'Hold Space to pull back · F to frame both · R for street · P to print',
    approxPlanetNote: 'Orbital positions true for today (J2000); disks enlarged for visibility.',
    voyagerApproxNote: 'Voyager 1 distance is an approximation (~24.9B km, receding at 17 km/s).',
  },
  zh: {
    scaleExperience: '拉远同框',
    earthGlobe: '地球视图',
    dragToRotateGlobe: '拖动旋转',
    resetGlobeView: '重置地球视角',
    scaleOrigin: '起点',
    scaleDestination: '目标',
    cameraAltitude: '镜头高度',
    makePostcard: '制作明信片',
    from: '我在这里',
    to: '你在那里',
    holdToStepBack: '按住，慢慢退远',
    steppingBack: '正在拉远…',
    holdingDetent: '都进画框了',
    keepHoldingSpace: '继续按住，离开地球',
    atEdgeOfVoyager: '已到旅行者 1 号尺度',
    frameBoth: '一键同框',
    closeUp: '回到街角',
    print: '印成明信片',
    printPostcard: '印成明信片',
    distance: '真实距离',
    altitude: '镜头高度',
    lightDelay: '光行时间',
    bothInFrame: '已在同一画框',
    outOfFrame: '仍在画框外',
    inSamePixel: '从这里看，你们落在地球的同一点上',
    scaleStreet: '街区',
    scaleCity: '城市',
    scaleRegion: '跨城',
    scaleContinent: '跨洲',
    scaleEarth: '整个地球',
    scaleLunar: '地月之间',
    scaleInner: '内太阳系',
    scaleOuter: '外太阳系',
    scaleInterstellar: '太阳风层',
    mapAuto: '自动',
    mapSat: '卫星',
    mapStreet: '街道',
    offlineNotice: '离线底图模式 · 真实坐标与尺度照常工作',
    tileFallbackNotice: '该区域暂无更高倍影像，已回退到上一级清晰瓦片',
    editFromTitle: '你在哪里？',
    editToTitle: '对方在哪里？',
    searchPlaceholder: '搜索城市、街区或地名…',
    useMyLocation: '使用我的当前位置',
    locating: '正在定位…',
    locationDenied: '未授予位置权限，可以在下方搜索或直接点选城市。',
    locationUnavailable: '当前设备无法定位，请手动搜索或点选城市。',
    searching: '正在搜索地名…',
    noResults: '没有找到匹配地点，试试输入城市名称。',
    searchError: '在线地名搜索暂时不可用，已切换为内置城市列表。',
    quickPlaces: '常用城市',
    celestialPlaces: '离开地球（按今日真实轨道计算）',
    sameBlockPreset: '就在同一条街（85 米）',
    sameCityPreset: '同一座城市（14 公里）',
    antipodePreset: '地球正对面',
    swapEnds: '互换两端',
    close: '关闭',
    soundOn: '声音已开',
    soundOff: '已静音',
    aboutTitle: '尺度说明与数据来源',
    postcardTitle: '尺度明信片',
    postcardSubtitle: '按真实比例定格。可以写一句话再保存或发给对方。',
    inscriptionLabel: '写给对方的一句话（选填）',
    inscriptionPlaceholder: '隔着这么远，依然在同一张照片里…',
    downloadPng: '下载高清图片',
    shareCard: '分享',
    copiedText: '已复制距离与明信片文案',
    backToCamera: '返回取景窗',
    sameSky: '同一片天空',
    hoursAhead: (h: number) => (h === 0 ? '同一时区' : h > 0 ? `快 ${h} 小时` : `慢 ${Math.abs(h)} 小时`),
    solarTimeFallback: '估算太阳时',
    keysHint: '按住空格退远 · F 同框 · R 回到街角 · P 印明信片',
    approxPlanetNote: '行星轨道按今日 J2000 实时计算；星体尺寸为便于观看已放大。',
    voyagerApproxNote: '旅行者 1 号为当前近似日心距离（约 249 亿公里，每秒远离 17 公里）。',
  },
} as const;
