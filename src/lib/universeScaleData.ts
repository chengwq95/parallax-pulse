export type EpistemicBasis = 'measured' | 'inferred' | 'schematic';

export interface CosmicScaleTier {
  id: string;
  orderIndex: number;
  exponentMeters: number; // log10(scale in meters)
  nameEn: string;
  nameZh: string;
  spanLabelEn: string;
  spanLabelZh: string;
  lightTravelEn: string;
  lightTravelZh: string;
  basis: EpistemicBasis;
  basisNoteEn: string;
  basisNoteZh: string;
  summaryEn: string;
  summaryZh: string;
  landmarks: Array<{ nameEn: string; nameZh: string; metric: string }>;
  /** Optional jump altitude in km for the interactive Cosmic Scale canvas (up to 240 AU) */
  canvasAltitudeKm?: number;
  accentColor: string;
}

export const COSMIC_SCALE_TIERS: CosmicScaleTier[] = [
  {
    id: 'human-planetary',
    orderIndex: 1,
    exponentMeters: 3,
    nameEn: 'Local Horizon & Planetary Surface',
    nameZh: '地表尺度与观测站点',
    spanLabelEn: '100 m – 12,742 km',
    spanLabelZh: '100 米 – 12,742 公里',
    lightTravelEn: '0.3 μs – 42.5 ms',
    lightTravelZh: '0.3 微秒 – 42.5 毫秒',
    basis: 'measured',
    basisNoteEn: 'Direct satellite geodesy (WGS84 / Copernicus DEM / Esri tiles).',
    basisNoteZh: '直接卫星大地测量（WGS84 / 哥白尼高程 / 遥感影像）。',
    summaryEn: 'Street-level observation sites rising continuously to continental curvature and full planetary diameter.',
    summaryZh: '从街道级观测站点连续拉升至大陆曲率与完整地球直径。',
    landmarks: [
      { nameEn: 'Mauna Kea Summit', nameZh: '莫纳克亚峰顶', metric: '4.2 km elev' },
      { nameEn: 'ISS Orbital Altitude', nameZh: '国际空间站轨道高度', metric: '420 km' },
      { nameEn: 'Earth Equatorial Diameter', nameZh: '地球赤道直径', metric: '12,756 km' },
    ],
    canvasAltitudeKm: 12,
    accentColor: '#0A84FF',
  },
  {
    id: 'earth-moon',
    orderIndex: 2,
    exponentMeters: 8.6,
    nameEn: 'Earth–Moon System',
    nameZh: '地月系统',
    spanLabelEn: '384,400 km (mean)',
    spanLabelZh: '384,400 公里（平均）',
    lightTravelEn: '1.28 light-seconds',
    lightTravelZh: '1.28 光秒',
    basis: 'measured',
    basisNoteEn: 'Millimeter-precision Lunar Laser Ranging (Apollo retroreflectors) & ELP2000.',
    basisNoteZh: '阿波罗月面激光测距（毫米级精度）与 ELP2000 星历。',
    summaryEn: 'The vast empty gulf between Earth and our natural satellite—wide enough to fit every other planet in the Solar System side by side.',
    summaryZh: '地球与月球之间的广袤空间足以并排容纳太阳系其余全部七颗行星。',
    landmarks: [
      { nameEn: 'Geostationary Belt', nameZh: '地球同步轨道', metric: '35,786 km' },
      { nameEn: 'Lunar Mean Distance', nameZh: '地月平均距离', metric: '384,400 km' },
      { nameEn: 'Sun–Earth L2 (JWST)', nameZh: '日地 L2 点（韦布）', metric: '1.50M km' },
    ],
    canvasAltitudeKm: 650_000,
    accentColor: '#94A3B8',
  },
  {
    id: 'inner-solar',
    orderIndex: 3,
    exponentMeters: 11.7,
    nameEn: 'Inner Solar System & Asteroid Belt',
    nameZh: '内太阳系与主小行星带',
    spanLabelEn: '0.39 – 3.3 AU',
    spanLabelZh: '0.39 – 3.3 天文单位',
    lightTravelEn: '3.2 – 27.4 light-minutes',
    lightTravelZh: '3.2 – 27.4 光分',
    basis: 'measured',
    basisNoteEn: 'Radar ranging, spacecraft radiometrics, and JPL DE440 / VSOP87.',
    basisNoteZh: '行星雷达测距、探测器无线电测轨与 JPL DE440/VSOP87。',
    summaryEn: 'Mercury, Venus, Earth, Mars, and the rocky Main Asteroid Belt anchored by dwarf planet 1 Ceres.',
    summaryZh: '涵盖水星、金星、地球、火星以及谷神星所在的主小行星带。',
    landmarks: [
      { nameEn: '1 Astronomical Unit (Earth)', nameZh: '1 天文单位（地球）', metric: '149.6M km' },
      { nameEn: 'Mars Semi-Major Axis', nameZh: '火星半长轴', metric: '1.524 AU' },
      { nameEn: '1 Ceres', nameZh: '谷神星', metric: '2.77 AU' },
    ],
    canvasAltitudeKm: 320_000_000,
    accentColor: '#FF9F0A',
  },
  {
    id: 'outer-solar-kuiper',
    orderIndex: 4,
    exponentMeters: 13.3,
    nameEn: 'Giant Planets, Kuiper Belt & Heliopause',
    nameZh: '巨行星区、柯伊伯带与日球层顶',
    spanLabelEn: '5.2 – 170 AU',
    spanLabelZh: '5.2 – 170 天文单位',
    lightTravelEn: '43 min – 23.5 hours',
    lightTravelZh: '43 分钟 – 23.5 小时',
    basis: 'measured',
    basisNoteEn: 'Deep Space Network telemetry (Voyager 1/2, New Horizons) & JPL SBDB.',
    basisNoteZh: '深空网遥测（旅行者号、新视野号）与 JPL 小天体数据库。',
    summaryEn: 'Gas and ice giants, Pluto’s inclined resonant orbit, the icy Kuiper Belt, and Voyager 1 crossing into interstellar space.',
    summaryZh: '气态与冰巨行星、冥王星共振倾斜轨道、冰质柯伊伯带及旅行者 1 号所处的星际边界。',
    landmarks: [
      { nameEn: 'Neptune Orbit', nameZh: '海王星轨道', metric: '30.07 AU' },
      { nameEn: 'Heliopause Crossing', nameZh: '日球层顶边界', metric: '~121 AU' },
      { nameEn: 'Voyager 1 (2026)', nameZh: '旅行者 1 号（2026）', metric: '~169 AU' },
    ],
    canvasAltitudeKm: 28_000_000_000,
    accentColor: '#0A84FF',
  },
  {
    id: 'nearby-stars',
    orderIndex: 5,
    exponentMeters: 17.2,
    nameEn: 'Solar Neighbourhood (Nearby Stars)',
    nameZh: '太阳近邻恒星圈',
    spanLabelEn: '4.24 – 50 light-years (1.3 – 15 pc)',
    spanLabelZh: '4.24 – 50 光年（1.3 – 15 秒差距）',
    lightTravelEn: '4.24 – 50 years',
    lightTravelZh: '4.24 – 50 年',
    basis: 'measured',
    basisNoteEn: 'ESA Gaia DR3 / Hipparcos trigonometric parallax measurements.',
    basisNoteZh: '欧空局盖亚卫星 DR3 与依巴谷三角视差实测。',
    summaryEn: 'Our closest stellar neighbours including Proxima Centauri, Sirius, Vega, and the seven Earth-sized worlds of TRAPPIST-1.',
    summaryZh: '包括比邻星、天狼星、织女星及拥有七颗类地行星的 TRAPPIST-1 系统。',
    landmarks: [
      { nameEn: 'Proxima Centauri (b)', nameZh: '比邻星（及行星 b）', metric: '4.244 ly' },
      { nameEn: 'Sirius A/B', nameZh: '天狼星双星', metric: '8.60 ly' },
      { nameEn: 'TRAPPIST-1 System', nameZh: 'TRAPPIST-1 行星系', metric: '40.66 ly' },
    ],
    accentColor: '#7D7AFF',
  },
  {
    id: 'milky-way',
    orderIndex: 6,
    exponentMeters: 21.0,
    nameEn: 'The Milky Way Galaxy',
    nameZh: '银河系',
    spanLabelEn: '~105,700 light-years (~32 kpc)',
    spanLabelZh: '约 105,700 光年（约 32 千秒差距）',
    lightTravelEn: '105,700 years across',
    lightTravelZh: '横跨 10.57 万年',
    basis: 'inferred',
    basisNoteEn: 'VLBI maser parallaxes, Gaia astrometry, and radio HI spiral-arm reconstruction.',
    basisNoteZh: 'VLBI 脉泽视差、盖亚天体测量与中性氢射电旋臂反演。',
    summaryEn: 'A barred spiral galaxy of 100–400 billion stars; the Solar System orbits ~26,670 ly from central supermassive black hole Sagittarius A*.',
    summaryZh: '包含数千亿颗恒星的棒旋星系，太阳系位于距银心黑洞人马座 A* 约 2.67 万光年的猎户旋臂内缘。',
    landmarks: [
      { nameEn: 'Orion Nebula (M42)', nameZh: '猎户座大星云 M42', metric: '1,344 ly' },
      { nameEn: 'Sagittarius A* (Galactic Center)', nameZh: '银心黑洞人马座 A*', metric: '26,670 ly' },
      { nameEn: 'Galactic Disk Diameter', nameZh: '银盘直径', metric: '~105,700 ly' },
    ],
    accentColor: '#0A84FF',
  },
  {
    id: 'local-group',
    orderIndex: 7,
    exponentMeters: 22.8,
    nameEn: 'The Local Group',
    nameZh: '本星系群',
    spanLabelEn: '~10 million light-years (~3.1 Mpc)',
    spanLabelZh: '约 1,000 万光年（约 3.1 百万秒差距）',
    lightTravelEn: '10 million years',
    lightTravelZh: '1,000 万年',
    basis: 'measured',
    basisNoteEn: 'Cepheid variable & Tip of the Red Giant Branch (TRGB) extragalactic distances.',
    basisNoteZh: '造父变星周光关系与红巨星支顶（TRGB）河外测距。',
    summaryEn: 'Gravitationally bound family of >80 galaxies dominated by the Milky Way, Andromeda (M31), and Triangulum (M33).',
    summaryZh: '由银河系、仙女座星系（M31）与三角座星系（M33）主导的引力束缚星系群。',
    landmarks: [
      { nameEn: 'Large Magellanic Cloud', nameZh: '大麦哲伦云', metric: '163,000 ly' },
      { nameEn: 'Andromeda Galaxy (M31)', nameZh: '仙女座大星系 M31', metric: '2.54 Mly' },
      { nameEn: 'Triangulum Galaxy (M33)', nameZh: '三角座星系 M33', metric: '2.73 Mly' },
    ],
    accentColor: '#7D7AFF',
  },
  {
    id: 'virgo-laniakea',
    orderIndex: 8,
    exponentMeters: 24.7,
    nameEn: 'Virgo Cluster & Laniakea Supercluster',
    nameZh: '室女座星系团与拉尼亚凯亚超星系团',
    spanLabelEn: '54M – 520M light-years (16 – 160 Mpc)',
    spanLabelZh: '5,400 万 – 5.2 亿光年',
    lightTravelEn: '54 – 520 million years',
    lightTravelZh: '5,400 万 – 5.2 亿年',
    basis: 'inferred',
    basisNoteEn: 'Cosmicflows peculiar-velocity field mapping (Tully et al.) & spectroscopic redshifts.',
    basisNoteZh: 'Cosmicflows 本动速度场测绘与星系光谱红移推演。',
    summaryEn: 'Gravity watersheds channeling ~100,000 galaxies toward the Great Attractor, including giant elliptical galaxy M87.',
    summaryZh: '汇聚约十万个星系的引力流域结构，涵盖 M87 巨椭圆星系与巨引源方向。',
    landmarks: [
      { nameEn: 'M87 Supermassive Black Hole', nameZh: 'M87* 超大质量黑洞', metric: '53.5 Mly' },
      { nameEn: 'Coma Cluster', nameZh: '后发座星系团', metric: '321 Mly' },
      { nameEn: 'Laniakea Basin Span', nameZh: '拉尼亚凯亚流域跨度', metric: '~520 Mly' },
    ],
    accentColor: '#FF9F0A',
  },
  {
    id: 'observable-universe',
    orderIndex: 9,
    exponentMeters: 26.9,
    nameEn: 'Cosmic Web & Observable Universe',
    nameZh: '宇宙网与可观测宇宙',
    spanLabelEn: '93 billion light-years (comoving diameter)',
    spanLabelZh: '930 亿光年（共动直径）',
    lightTravelEn: '13.8 Gyr lookback (ΛCDM expansion)',
    lightTravelZh: '138 亿年回溯时间（ΛCDM 膨胀）',
    basis: 'schematic',
    basisNoteEn:
      'Cosmological ΛCDM horizon from Planck CMB & DESI/SDSS surveys. Deep cosmic web beyond survey cones is statistical/schematic—not a fully mapped 3D catalogue.',
    basisNoteZh:
      '基于普朗克微波背景与 DESI/SDSS 巡天的 ΛCDM 视界；巡天视锥之外的宇宙网属统计示意模型，非逐星精确三维地图。',
    summaryEn: 'Filaments, vast cosmic voids, distant quasars (3C 273), and the Cosmic Microwave Background surface of last scattering.',
    summaryZh: '星系纤维、巨型宇宙空洞、类星体（3C 273）以及宇宙微波背景最后散射面。',
    landmarks: [
      { nameEn: 'Quasar 3C 273', nameZh: '类星体 3C 273', metric: '2.44 Bly' },
      { nameEn: 'JADES-GS-z14-0 (JWST)', nameZh: '极早期星系 z=14.32', metric: '33.8 Bly comoving' },
      { nameEn: 'Particle Horizon Diameter', nameZh: '可观测宇宙直径', metric: '93.0 Bly' },
    ],
    accentColor: '#7D7AFF',
  },
];
