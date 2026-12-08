import { AU_KM, type Vec3AU, computeBodyOrbitalState } from './orbitalMechanics';

export type MissionStatus = 'active' | 'completed' | 'en_route';
export type TrajectoryProvenance =
  | 'live_ephemeris_anchor'
  | 'interpolated_jpl_vector'
  | 'historical_reconstruction';

export interface SpaceMissionDef {
  id: string;
  nameEn: string;
  nameZh: string;
  agency: string;
  status: MissionStatus;
  launchDateIso: string;
  endDateIso?: string;
  targetBodyId: string;
  targetLabelEn: string;
  targetLabelZh: string;
  trajectoryProvenance: TrajectoryProvenance;
  provenanceNoteEn: string;
  provenanceNoteZh: string;
  summaryEn: string;
  summaryZh: string;
  objectivesEn: string[];
  objectivesZh: string[];
  milestones: Array<{ year: string; labelEn: string; labelZh: string }>;
  color: string;
  /** Reference epoch distance & outward ecliptic direction for deep-space trajectories */
  interstellarRef?: {
    epochIso: string;
    distAUAtEpoch: number;
    speedAUPerYear: number;
    eclLonDeg: number;
    eclLatDeg: number;
  };
}

export const SPACE_MISSIONS: SpaceMissionDef[] = [
  {
    id: 'voyager-1',
    nameEn: 'Voyager 1',
    nameZh: '旅行者 1 号',
    agency: 'NASA / JPL',
    status: 'active',
    launchDateIso: '1977-09-05T12:56:00Z',
    targetBodyId: 'jupiter',
    targetLabelEn: 'Interstellar Medium (via Jupiter & Saturn)',
    targetLabelZh: '星际空间（飞掠木星与土星）',
    trajectoryProvenance: 'interpolated_jpl_vector',
    provenanceNoteEn:
      'Outward heliocentric radial trajectory propagated from JPL Horizons 2026 epoch state (~169 AU, +3.57 AU/yr, ecliptic lat +35°).',
    provenanceNoteZh:
      '基于 JPL Horizons 2026 历元状态向外推算（约 169 AU，速率 3.57 AU/年，黄纬 +35°）。',
    summaryEn:
      'Humanity’s farthest spacecraft, cruising through the local interstellar medium beyond the heliopause since August 2012.',
    summaryZh: '人类距地球最远的探测器，自 2012 年 8 月穿越日球层顶进入星际空间。',
    objectivesEn: [
      'Flyby reconnaissance of Jupiter, Saturn, and Titan.',
      'Direct in-situ sampling of the heliopause and interstellar plasma.',
      'Carried the Voyager Golden Record into deep space.',
    ],
    objectivesZh: [
      '近距探测木星、土星及其最大卫星土卫六。',
      '原位测量日球层顶与星际介质等离子体及磁场。',
      '携带旅行者金唱片飞向深空。',
    ],
    milestones: [
      { year: '1977', labelEn: 'Launched from Cape Canaveral', labelZh: '卡纳维拉尔角发射升空' },
      { year: '1979', labelEn: 'Jupiter closest approach; Io volcanism discovered', labelZh: '飞掠木星，发现木卫一活火山' },
      { year: '1980', labelEn: 'Saturn & Titan flyby', labelZh: '飞掠土星与土卫六' },
      { year: '1990', labelEn: 'Captured Pale Blue Dot portrait at 40.5 AU', labelZh: '在 40.5 AU 回望拍摄“暗淡蓝点”' },
      { year: '2012', labelEn: 'Crossed the heliopause into interstellar space', labelZh: '穿越日球层顶进入星际空间' },
    ],
    color: '#0A84FF',
    interstellarRef: {
      epochIso: '2026-01-01T00:00:00Z',
      distAUAtEpoch: 169.4,
      speedAUPerYear: 3.57,
      eclLonDeg: 255.1,
      eclLatDeg: 35.1,
    },
  },
  {
    id: 'voyager-2',
    nameEn: 'Voyager 2',
    nameZh: '旅行者 2 号',
    agency: 'NASA / JPL',
    status: 'active',
    launchDateIso: '1977-08-20T14:29:00Z',
    targetBodyId: 'neptune',
    targetLabelEn: 'Interstellar Medium (Grand Tour: All 4 Giants)',
    targetLabelZh: '星际空间（四大巨行星大巡游）',
    trajectoryProvenance: 'interpolated_jpl_vector',
    provenanceNoteEn:
      'Outward heliocentric trajectory propagated from JPL Horizons 2026 epoch state (~141 AU, +3.24 AU/yr, ecliptic lat −48°).',
    provenanceNoteZh:
      '基于 JPL Horizons 2026 历元状态推算（约 141 AU，速率 3.24 AU/年，黄纬 −48°）。',
    summaryEn:
      'The only spacecraft ever to visit all four giant planets—Jupiter, Saturn, Uranus, and Neptune—before crossing into interstellar space.',
    summaryZh: '迄今唯一造访全部四颗巨行星（木、土、天、海）并进入星际空间的探测器。',
    objectivesEn: [
      'Complete the once-in-175-year Grand Tour gravity-assist alignment.',
      'First close-up imaging of Uranus, Neptune, Miranda, and Triton.',
      'Measure southern heliosheath & interstellar magnetic boundary.',
    ],
    objectivesZh: [
      '利用 175 年一遇的行星连珠完成巨行星引力弹弓大巡游。',
      '首次近距拍摄天王星、海王星及海卫一氮冰喷流。',
      '探测南日球层鞘与星际边界。',
    ],
    milestones: [
      { year: '1979', labelEn: 'Jupiter flyby', labelZh: '飞掠木星' },
      { year: '1981', labelEn: 'Saturn ring plane crossing', labelZh: '飞掠土星' },
      { year: '1986', labelEn: 'First spacecraft at Uranus', labelZh: '首次飞掠天王星' },
      { year: '1989', labelEn: 'Neptune & Triton closest approach', labelZh: '飞掠海王星与海卫一' },
      { year: '2018', labelEn: 'Entered interstellar medium', labelZh: '穿越日球层顶进入星际空间' },
    ],
    color: '#7D7AFF',
    interstellarRef: {
      epochIso: '2026-01-01T00:00:00Z',
      distAUAtEpoch: 141.3,
      speedAUPerYear: 3.24,
      eclLonDeg: 290.6,
      eclLatDeg: -48.0,
    },
  },
  {
    id: 'new-horizons',
    nameEn: 'New Horizons',
    nameZh: '新视野号',
    agency: 'NASA / JHUAPL',
    status: 'active',
    launchDateIso: '2006-01-19T19:00:00Z',
    targetBodyId: 'pluto',
    targetLabelEn: 'Pluto System & Kuiper Belt',
    targetLabelZh: '冥王星系统与柯伊伯带',
    trajectoryProvenance: 'interpolated_jpl_vector',
    provenanceNoteEn:
      'Kuiper Belt escape trajectory propagated from JPL 2026 reference (~64 AU, +2.89 AU/yr along Sagittarius ecliptic azimuth).',
    provenanceNoteZh:
      '基于 JPL 2026 参考历元推算（约 64 AU，速率 2.89 AU/年，沿人马座方向穿行柯伊伯带）。',
    summaryEn:
      'Fastest launch from Earth, revealing Pluto’s nitrogen-ice glaciers and flying past primordial Kuiper Belt contact binary Arrokoth.',
    summaryZh: '揭示冥王星氮冰心形平原与柯伊伯带原始天体“天空”的高速深空探测器。',
    objectivesEn: [
      'Map Pluto and Charon geology, atmosphere, and composition.',
      'Explore pristine Kuiper Belt planetesimal 486958 Arrokoth.',
      'Survey heliospheric dust and distant Kuiper Belt objects.',
    ],
    objectivesZh: [
      '测绘冥王星与卡戎地质、氮冰平原及大气。',
      '近距飞掠柯伊伯带双瓣天体“天空”（Arrokoth）。',
      '探测外日球层尘埃与柯伊伯带环境。',
    ],
    milestones: [
      { year: '2006', labelEn: 'Launched at 16.26 km/s Earth-escape velocity', labelZh: '以 16.26 km/s 高速发射升空' },
      { year: '2007', labelEn: 'Jupiter gravity assist', labelZh: '借力木星引力加速' },
      { year: '2015', labelEn: 'Pluto & Charon historic flyby', labelZh: '历史性飞掠冥王星与卡戎' },
      { year: '2019', labelEn: '486958 Arrokoth flyby at 43.4 AU', labelZh: '在 43.4 AU 飞掠柯伊伯带天体“天空”' },
    ],
    color: '#FF9F0A',
    interstellarRef: {
      epochIso: '2026-01-01T00:00:00Z',
      distAUAtEpoch: 63.8,
      speedAUPerYear: 2.89,
      eclLonDeg: 287.8,
      eclLatDeg: 2.3,
    },
  },
  {
    id: 'jwst',
    nameEn: 'James Webb Space Telescope',
    nameZh: '詹姆斯·韦布空间望远镜',
    agency: 'NASA / ESA / CSA',
    status: 'active',
    launchDateIso: '2021-12-25T12:20:00Z',
    targetBodyId: 'earth',
    targetLabelEn: 'Sun–Earth L2 Halo Orbit (1.5M km)',
    targetLabelZh: '日地拉格朗日 L2 晕轨道（150 万公里）',
    trajectoryProvenance: 'live_ephemeris_anchor',
    provenanceNoteEn:
      'Anchored live at the anti-solar Sun–Earth L2 point (1.50M km radially outside Earth’s VSOP87 heliocentric position).',
    provenanceNoteZh:
      '实时锚定于地球反日向 150 万公里的日地 L2 点（同步 Earth VSOP87 位置）。',
    summaryEn:
      '6.5-meter segmented gold-coated beryllium infrared observatory probing the first galaxies, exoplanet atmospheres, and star-forming nurseries.',
    summaryZh: '口径 6.5 米镀金拼接红外太空望远镜，探索早期星系、系外行星大气与恒星摇篮。',
    objectivesEn: [
      'Observe redshifted light from the earliest galaxies (< 300 Myr after Big Bang).',
      'Transmission spectroscopy of temperate exoplanet atmospheres.',
      'Infrared imaging through opaque molecular dust clouds.',
    ],
    objectivesZh: [
      '观测宇宙大爆炸后数亿年内的最早星系红移光。',
      '对系外行星大气开展红外透射光谱分析。',
      '穿透致密分子尘埃云观测恒星与行星诞生。',
    ],
    milestones: [
      { year: '2021', labelEn: 'Ariane 5 launch from Kourou', labelZh: '阿丽亚娜 5 号火箭发射升空' },
      { year: '2022', labelEn: 'Arrived at Sun–Earth L2 & released Deep Field', labelZh: '抵达 L2 轨道并发布首张深场图像' },
      { year: '2024', labelEn: 'Confirmed JADES-GS-z14-0 at z = 14.32', labelZh: '确认红移 z=14.32 的极早期星系' },
    ],
    color: '#F59E0B',
  },
  {
    id: 'iss',
    nameEn: 'International Space Station',
    nameZh: '国际空间站（ISS）',
    agency: 'NASA / Roscosmos / ESA / JAXA / CSA',
    status: 'active',
    launchDateIso: '1998-11-20T06:40:00Z',
    targetBodyId: 'earth',
    targetLabelEn: 'Low Earth Orbit (~420 km · 51.6° Inclination)',
    targetLabelZh: '近地轨道（约 420 公里 · 倾角 51.6°）',
    trajectoryProvenance: 'live_ephemeris_anchor',
    provenanceNoteEn:
      'Co-located with Earth in heliocentric space; instantaneous LEO ground-track requires live TLE ephemerides (Celestrak/NORAD).',
    provenanceNoteZh:
      '日心尺度与地球共轨；实时近地过境星下点需依赖实时 TLE 轨道根数。',
    summaryEn:
      'Continuously crewed orbital laboratory circling Earth every 92.9 minutes at 7.66 km/s, visible to the naked eye up to magnitude −3.9.',
    summaryZh: '每 92.9 分钟绕地球一周、速度 7.66 km/s 的常驻载人空间站，肉眼最亮可达 −3.9 等。',
    objectivesEn: [
      'Long-duration microgravity biology, physics, and Earth observation.',
      'Technology testbed for Artemis lunar and Mars human exploration.',
    ],
    objectivesZh: [
      '开展长期微重力科学实验与对地遥感观测。',
      '为重返月球与载人火星探测验证生命保障技术。',
    ],
    milestones: [
      { year: '1998', labelEn: 'Zarya module launched', labelZh: '曙光号功能货舱发射' },
      { year: '2000', labelEn: 'Expedition 1 began continuous human presence', labelZh: '远征 1 号开启人类持续太空驻留' },
      { year: '2011', labelEn: 'Core orbital assembly completed', labelZh: '主体舱段在轨组装完成' },
    ],
    color: '#0A84FF',
  },
  {
    id: 'hubble',
    nameEn: 'Hubble Space Telescope',
    nameZh: '哈勃空间望远镜',
    agency: 'NASA / ESA',
    status: 'active',
    launchDateIso: '1990-04-24T12:33:51Z',
    targetBodyId: 'earth',
    targetLabelEn: 'Low Earth Orbit (~535 km · 28.5° Inclination)',
    targetLabelZh: '近地轨道（约 535 公里 · 倾角 28.5°）',
    trajectoryProvenance: 'live_ephemeris_anchor',
    provenanceNoteEn: 'Co-located with Earth in heliocentric view (535 km altitude LEO).',
    provenanceNoteZh: '日心视图中位于地球近地轨道（高度约 535 公里）。',
    summaryEn:
      '2.4-meter UV/optical/near-IR space observatory that pinned down the Hubble constant, dark energy acceleration, and Ultra Deep Field galaxies.',
    summaryZh: '口径 2.4 米的紫外-光学-近红外望远镜，精确测定宇宙膨胀率并拍摄超深场星系。',
    objectivesEn: [
      'High-resolution ultraviolet and visible-light astrophysics.',
      'Precision Cepheid distance ladder & exoplanet UV spectroscopy.',
    ],
    objectivesZh: [
      '开展高分辨率紫外与可见光天体物理观测。',
      '标定宇宙距离阶梯与系外行星紫外光谱。',
    ],
    milestones: [
      { year: '1990', labelEn: 'Deployed by Space Shuttle Discovery', labelZh: '由发现号航天飞机部署入轨' },
      { year: '1993', labelEn: 'COSTAR optics correction on SM1', labelZh: '首次在轨维修校正主镜球差' },
      { year: '1995', labelEn: 'Hubble Deep Field revealed 3,000 distant galaxies', labelZh: '哈勃深场揭示数千个遥远星系' },
    ],
    color: '#A78BFA',
  },
  {
    id: 'perseverance',
    nameEn: 'Mars 2020 Perseverance & Ingenuity',
    nameZh: '毅力号火星车与机智号',
    agency: 'NASA / JPL',
    status: 'active',
    launchDateIso: '2020-07-30T11:50:00Z',
    targetBodyId: 'mars',
    targetLabelEn: 'Jezero Crater, Mars (18.38°N, 77.58°E)',
    targetLabelZh: '火星杰泽罗陨石坑（18.38°N, 77.58°E）',
    trajectoryProvenance: 'live_ephemeris_anchor',
    provenanceNoteEn: 'Surface rover co-moving with Mars live VSOP87 heliocentric state.',
    provenanceNoteZh: '火星表面探测器，实时同步火星 VSOP87 日心位置。',
    summaryEn:
      'Astrobiology rover caching Martian rock cores in an ancient river delta, accompanied by the first powered flight on another world (72 flights).',
    summaryZh: '在古老火星河口三角洲采集岩芯样本的天体生物学火星车，并携机智号完成 72 次外星飞行。',
    objectivesEn: [
      'Search for ancient microbial biosignatures in Jezero lacustrine sediments.',
      'Cache sealed rock cores for Mars Sample Return.',
      'Demonstrate MOXIE in-situ oxygen production from Martian CO₂.',
    ],
    objectivesZh: [
      '在杰泽罗古湖泊沉积岩中搜寻远古生命印记。',
      '封装火星岩芯样本以备后续采样返回。',
      '通过 MOXIE 验证火星二氧化碳原位制氧。',
    ],
    milestones: [
      { year: '2021', labelEn: 'Sky-crane touchdown in Jezero Crater', labelZh: '空中吊车成功着陆杰泽罗坑' },
      { year: '2021', labelEn: 'Ingenuity achieved first powered flight on Mars', labelZh: '机智号完成人类首次地外行星动力飞行' },
      { year: '2024', labelEn: 'Reached Jezero Crater western rim ascent', labelZh: '开始攀登杰泽罗坑西缘古老地层' },
    ],
    color: '#EA580C',
  },
  {
    id: 'cassini',
    nameEn: 'Cassini–Huygens',
    nameZh: '卡西尼-惠更斯号',
    agency: 'NASA / ESA / ASI',
    status: 'completed',
    launchDateIso: '1997-10-15T08:43:00Z',
    endDateIso: '2017-09-15T11:55:46Z',
    targetBodyId: 'saturn',
    targetLabelEn: 'Saturn System (2004–2017 Grand Finale)',
    targetLabelZh: '土星系统（2004–2017 壮丽终章）',
    trajectoryProvenance: 'historical_reconstruction',
    provenanceNoteEn: 'Historical mission (concluded Sept 2017 with atmospheric entry into Saturn).',
    provenanceNoteZh: '历史任务（2017 年 9 月受控坠入土星大气层结束使命）。',
    summaryEn:
      '13-year Saturn orbiter that delivered the Huygens lander to Titan and discovered Enceladus’s subsurface ocean hydrothermal plumes.',
    summaryZh: '环绕土星探测 13 年的传奇任务，释放惠更斯号登陆泰坦并发现土卫二地下海洋冰喷流。',
    objectivesEn: [
      'Characterize Saturn’s magnetosphere, ring dynamics, and hexagonal polar jet.',
      'Deploy Huygens probe onto Titan’s methane-carved surface.',
      'Sample Enceladus’s south-polar cryovolcanic plumes.',
    ],
    objectivesZh: [
      '全面测绘土星磁场、环系动力学与北极六边形风暴。',
      '释放惠更斯号着陆器登陆土卫六表面。',
      '穿越采样土卫二南极冰羽流。',
    ],
    milestones: [
      { year: '2004', labelEn: 'Entered Saturn orbit', labelZh: '成功进入土星轨道' },
      { year: '2005', labelEn: 'Huygens touched down on Titan', labelZh: '惠更斯号成功着陆土卫六' },
      { year: '2005', labelEn: 'Discovered water-ice geysers on Enceladus', labelZh: '发现土卫二水冰间歇泉' },
      { year: '2017', labelEn: 'Grand Finale plunge between rings & Saturn', labelZh: '穿越环缝并受控坠入土星' },
    ],
    color: '#EAB308',
  },
  {
    id: 'apollo-11',
    nameEn: 'Apollo 11',
    nameZh: '阿波罗 11 号',
    agency: 'NASA',
    status: 'completed',
    launchDateIso: '1969-07-16T13:32:00Z',
    endDateIso: '1969-07-24T16:50:35Z',
    targetBodyId: 'moon',
    targetLabelEn: 'Mare Tranquillitatis, Moon (0.67°N, 23.47°E)',
    targetLabelZh: '月球静海（0.67°N, 23.47°E）',
    trajectoryProvenance: 'historical_reconstruction',
    provenanceNoteEn: 'Historical crewed lunar landing mission (July 1969); retroreflector array remains active on Moon.',
    provenanceNoteZh: '1969 年 7 月历史载人登月任务，留置月面的激光后向反射器至今仍用于地月测距。',
    summaryEn:
      'First crewed landing on the Moon, returning 21.55 kg of lunar basalt and deploying the Lunar Laser Ranging Retroreflector.',
    summaryZh: '人类首次载人登月任务，带回 21.55 公斤月岩并布设月球激光测距反射器。',
    objectivesEn: [
      'Perform crewed lunar landing and safe Earth return.',
      'Deploy seismic and laser-ranging geophysical experiments.',
    ],
    objectivesZh: [
      '完成载人月球表面着陆与安全返回地球。',
      '布设月震仪与激光测距实验装置。',
    ],
    milestones: [
      { year: '1969', labelEn: 'Saturn V launch from LC-39A (July 16)', labelZh: '土星五号火箭发射升空' },
      { year: '1969', labelEn: 'Eagle landed at Tranquility Base (July 20)', labelZh: '鹰号登月舱着陆静海基地' },
      { year: '1969', labelEn: 'Splashdown in Pacific Ocean (July 24)', labelZh: '返回舱安全溅落太平洋' },
    ],
    color: '#E2E8F0',
  },
  {
    id: 'pioneer-10',
    nameEn: 'Pioneer 10',
    nameZh: '先驱者 10 号',
    agency: 'NASA Ames',
    status: 'completed',
    launchDateIso: '1972-03-03T01:49:00Z',
    endDateIso: '2003-01-23T00:00:00Z',
    targetBodyId: 'jupiter',
    targetLabelEn: 'Interstellar Trajectory toward Aldebaran',
    targetLabelZh: '星际轨迹（飞向毕宿五方向）',
    trajectoryProvenance: 'interpolated_jpl_vector',
    provenanceNoteEn:
      'Last radio contact Jan 2003 at 82 AU; current ballistic coast (~140 AU) propagated at +2.50 AU/yr.',
    provenanceNoteZh:
      '2003 年 1 月在 82 AU 失去通信，当前无动力惯性位置（约 140 AU）按 2.50 AU/年推算。',
    summaryEn:
      'First spacecraft to traverse the asteroid belt and fly past Jupiter, carrying the gold-anodized Pioneer Plaque.',
    summaryZh: '首个穿越小行星带并飞掠木星的探测器，携有先驱者镀金铝板。',
    objectivesEn: [
      'Test asteroid belt navigation and Jupiter radiation belts.',
      'First direct close-up photometry of Jupiter.',
    ],
    objectivesZh: [
      '验证穿越主小行星带可行性与木星强辐射带环境。',
      '首次近距观测木星大气与磁层。',
    ],
    milestones: [
      { year: '1972', labelEn: 'Launched aboard Atlas-Centaur', labelZh: '发射升空' },
      { year: '1973', labelEn: 'First spacecraft flyby of Jupiter', labelZh: '人类探测器首次飞掠木星' },
      { year: '2003', labelEn: 'Final weak signal received from 12.2 billion km', labelZh: '在 122 亿公里处传回最后微弱信号' },
    ],
    color: '#94A3B8',
    interstellarRef: {
      epochIso: '2026-01-01T00:00:00Z',
      distAUAtEpoch: 140.1,
      speedAUPerYear: 2.5,
      eclLonDeg: 78.9,
      eclLatDeg: 3.1,
    },
  },
];

export interface MissionLiveState {
  helioEclAU: Vec3AU;
  helioDistAU: number;
  earthDistAU: number;
  oneWayLightSec: number;
  isPreLaunch: boolean;
}

const D2R = Math.PI / 180;
const C_KM_S = 299_792.458;

/**
 * Computes live heliocentric position, Earth distance, and one-way light travel time for a mission.
 */
export function computeMissionLiveState(mission: SpaceMissionDef, date: Date): MissionLiveState {
  const launchMs = Date.parse(mission.launchDateIso);
  const earth = computeBodyOrbitalState('earth', date)?.helioEclAU ?? { x: 1, y: 0, z: 0 };
  const isPreLaunch = date.getTime() < launchMs;

  let pos: Vec3AU;
  if (isPreLaunch) {
    pos = earth;
  } else if (mission.interstellarRef) {
    const ref = mission.interstellarRef;
    const epochMs = Date.parse(ref.epochIso);
    const yearsFromEpoch = (date.getTime() - epochMs) / (365.25 * 86_400_000);
    const distAU = Math.max(1.0, ref.distAUAtEpoch + yearsFromEpoch * ref.speedAUPerYear);
    const lonR = ref.eclLonDeg * D2R;
    const latR = ref.eclLatDeg * D2R;
    pos = {
      x: distAU * Math.cos(latR) * Math.cos(lonR),
      y: distAU * Math.cos(latR) * Math.sin(lonR),
      z: distAU * Math.sin(latR),
    };
  } else if (mission.id === 'jwst') {
    const r = Math.hypot(earth.x, earth.y, earth.z) || 1;
    const l2AU = 1_500_000 / AU_KM;
    pos = {
      x: earth.x + (earth.x / r) * l2AU,
      y: earth.y + (earth.y / r) * l2AU,
      z: earth.z + (earth.z / r) * l2AU,
    };
  } else if (mission.targetBodyId === 'mars' || mission.targetBodyId === 'saturn') {
    pos = computeBodyOrbitalState(mission.targetBodyId, date)?.helioEclAU ?? earth;
  } else {
    pos = earth;
  }

  const helioDistAU = Math.hypot(pos.x, pos.y, pos.z);
  const earthDistAU = Math.hypot(pos.x - earth.x, pos.y - earth.y, pos.z - earth.z);
  const oneWayLightSec = (earthDistAU * AU_KM) / C_KM_S;

  return {
    helioEclAU: pos,
    helioDistAU,
    earthDistAU,
    oneWayLightSec,
    isPreLaunch,
  };
}
