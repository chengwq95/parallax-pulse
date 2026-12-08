import type { ObserverWorldId } from './offWorldObserver';

export interface GuidedTourStop {
  id: string;
  titleEn: string;
  titleZh: string;
  narrationEn: string;
  narrationZh: string;
  viewMode: 'sky' | 'solar3d' | 'scale';
  focusBodyId?: string;
  worldId?: ObserverWorldId;
  isoDate?: string;
  scaleMode?: 'visual' | 'physical';
  frameMode?: 'heliocentric' | 'barycentric' | 'geocentric';
  durationSec: number;
}

export interface GuidedTourDef {
  id: string;
  titleEn: string;
  titleZh: string;
  subtitleEn: string;
  subtitleZh: string;
  stops: GuidedTourStop[];
}

export const GUIDED_UNIVERSE_TOURS: GuidedTourDef[] = [
  {
    id: 'grand-tour',
    titleEn: 'Grand Tour of the Solar System',
    titleZh: '太阳系大巡游',
    subtitleEn: 'Sun, Earth night-side, Mars, Jupiter, Saturn ring shadows & Sun–Earth L2',
    subtitleZh: '太阳临边昏暗、地球夜半球、火星、木星、土星光环阴影与 L2 深空望远镜',
    stops: [
      {
        id: 'gt-sun',
        titleEn: 'The Sun — Solar Limb Darkening & Barycenter',
        titleZh: '太阳 — 光球临边昏暗与质心摆动',
        narrationEn:
          'Observe solar limb darkening across the 5,772 K photosphere and magnetic coronal arches driving planetary dynamics.',
        narrationZh: '观察 5,772 K 光球层的临边昏暗效应与磁力日珥拱，驱动整个太阳系的引力秩序。',
        viewMode: 'solar3d',
        focusBodyId: 'sun',
        scaleMode: 'visual',
        frameMode: 'barycentric',
        durationSec: 8,
      },
      {
        id: 'gt-earth',
        titleEn: 'Earth — Day/Night Terminator & City Lights',
        titleZh: '地球 — 晨昏线、云层与夜半球灯光',
        narrationEn:
          'Our living blue marble spins at 23.44° axial obliquity with Rayleigh-scattered atmosphere, drifting cloud decks, and city lights on the night hemisphere.',
        narrationZh: '以 23.44° 轴倾角自转的蓝色星球，呈现瑞利大气散射、动态云层与夜半球城市灯光。',
        viewMode: 'solar3d',
        focusBodyId: 'earth',
        scaleMode: 'visual',
        frameMode: 'heliocentric',
        durationSec: 9,
      },
      {
        id: 'gt-saturn',
        titleEn: 'Saturn — Ring Shadows & Cassini Division',
        titleZh: '土星 — 行星本影与卡西尼环缝',
        narrationEn:
          'Saturn’s icy ring plane spans 282,000 km while the planet casts a razor-sharp geometric shadow across the rings opposite the Sun.',
        narrationZh: '土星冰质光环横跨 28.2 万公里，行星本体在背日侧投下锐利的几何本影。',
        viewMode: 'solar3d',
        focusBodyId: 'saturn',
        scaleMode: 'visual',
        frameMode: 'heliocentric',
        durationSec: 9,
      },
      {
        id: 'gt-jwst',
        titleEn: 'JWST at Sun–Earth L2',
        titleZh: '日地 L2 点的韦布望远镜',
        narrationEn:
          'Stationed 1.5 million km beyond Earth on the anti-solar line, its five-layer Kapton sunshield protects its segmented gold primary mirror.',
        narrationZh: '驻守地球反日向 150 万公里的 L2 点，五层隔热罩守护 6.5 米镀金拼接主镜。',
        viewMode: 'solar3d',
        focusBodyId: 'observatory',
        scaleMode: 'visual',
        frameMode: 'geocentric',
        durationSec: 8,
      },
    ],
  },
  {
    id: 'offworld-skies',
    titleEn: 'Skies of Other Worlds',
    titleZh: '异星穹顶巡礼',
    subtitleEn: 'See Earth from the Moon, Mars’s dusty twilight, and Jupiter looming over Europa',
    subtitleZh: '从月球静海仰望地球、在火星杰泽罗坑看天空、在木卫二直面巨型木星',
    stops: [
      {
        id: 'ow-moon',
        titleEn: 'Earthrise from Tranquility Base (Moon)',
        titleZh: '月球静海基地仰望地球',
        narrationEn:
          'With no atmosphere to scatter sunlight, stars shine starkly in daylight while Earth hangs almost stationary in the lunar sky.',
        narrationZh: '由于缺乏大气散射，白昼亦可直视满天星斗，而蔚蓝地球高悬于月空近乎静止。',
        viewMode: 'sky',
        worldId: 'moon',
        focusBodyId: 'earth',
        durationSec: 9,
      },
      {
        id: 'ow-mars',
        titleEn: 'Martian Sky from Jezero Crater',
        titleZh: '火星杰泽罗陨石坑的天空',
        narrationEn:
          'Fine iron-oxide dust suspended in Mars’s thin CO₂ atmosphere paints the sky warm butterscotch while the Sun appears two-thirds as wide as from Earth.',
        narrationZh: '火星稀薄二氧化碳大气中悬浮的氧化铁尘埃将天空染成琥珀色，太阳视直径约为地球所见的三分之二。',
        viewMode: 'sky',
        worldId: 'mars',
        focusBodyId: 'sun',
        durationSec: 9,
      },
      {
        id: 'ow-europa',
        titleEn: 'Looming Jupiter from Europa’s Ice Crust',
        titleZh: '木卫二冰壳上的巨型木星',
        narrationEn:
          'From Europa’s tidally locked sub-Jovian hemisphere, Jupiter spans ~12 degrees of sky—over 23 times wider than Earth’s full Moon.',
        narrationZh: '在潮汐锁定的木卫二朝木半球，木星横跨约 12° 天空，视直径超过地球满月的 23 倍。',
        viewMode: 'sky',
        worldId: 'europa',
        focusBodyId: 'jupiter',
        durationSec: 9,
      },
    ],
  },
  {
    id: 'time-machine',
    titleEn: 'Cosmic Time Machine',
    titleZh: '宇宙时光机',
    subtitleEn: '1986 Halley perihelion, 2017 ʻOumuamua hyperbolic flyby & 2026 Total Solar Eclipse',
    subtitleZh: '重返 1986 哈雷彗星回归、2017 奥陌陌双曲线掠过与 2026 日全食',
    stops: [
      {
        id: 'tm-halley',
        titleEn: '1986 Halley’s Comet Perihelion',
        titleZh: '1986 年哈雷彗星近日点',
        narrationEn:
          'On a retrograde 75.3-year orbit with eccentricity 0.967, Halley accelerates to 54.6 km/s as it sweeps inside Venus’s orbit.',
        narrationZh: '沿偏心率 0.967 的 75.3 年逆行轨道掠过金星轨道内侧，近日点速度飙升至 54.6 km/s。',
        viewMode: 'solar3d',
        focusBodyId: 'halley',
        isoDate: '1986-02-09T11:00:00Z',
        scaleMode: 'visual',
        frameMode: 'heliocentric',
        durationSec: 8,
      },
      {
        id: 'tm-oumuamua',
        titleEn: '2017 1I/ʻOumuamua Interstellar Visitor',
        titleZh: '2017 年星际访客奥陌陌',
        narrationEn:
          'With eccentricity e = 1.201, humanity’s first confirmed interstellar object slices through the inner Solar System on an unbound hyperbolic trajectory.',
        narrationZh: '以 e = 1.201 的开放双曲线轨道高速穿过内太阳系，永不回头。',
        viewMode: 'solar3d',
        focusBodyId: 'oumuamua',
        isoDate: '2017-09-09T12:00:00Z',
        scaleMode: 'visual',
        frameMode: 'heliocentric',
        durationSec: 8,
      },
      {
        id: 'tm-eclipse',
        titleEn: 'August 12, 2026 Total Solar Eclipse',
        titleZh: '2026 年 8 月 12 日日全食',
        narrationEn:
          'The Moon aligns precisely between Sun and Earth, sweeping a path of totality across Greenland, Iceland, and Spain.',
        narrationZh: '月球精准运行至日地之间，全食带横扫格陵兰、冰岛与西班牙。',
        viewMode: 'solar3d',
        focusBodyId: 'earth',
        isoDate: '2026-08-12T17:47:00Z',
        scaleMode: 'visual',
        frameMode: 'geocentric',
        durationSec: 8,
      },
    ],
  },
];
