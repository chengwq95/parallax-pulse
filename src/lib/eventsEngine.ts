import * as Astronomy from 'astronomy-engine';
import { computeBodyOrbitalState } from './orbitalMechanics';

export type AstronomicalEventCategory =
  | 'eclipse'
  | 'moon_phase'
  | 'season'
  | 'planetary'
  | 'meteor_shower';

export interface AstronomicalEventItem {
  id: string;
  category: AstronomicalEventCategory;
  date: Date;
  titleEn: string;
  titleZh: string;
  subtitleEn: string;
  subtitleZh: string;
  detailEn: string;
  detailZh: string;
  focusBodyId: string;
  provenanceEn: string;
  provenanceZh: string;
  highlight?: boolean;
}

export interface MeteorShowerDef {
  id: string;
  nameEn: string;
  nameZh: string;
  month: number; // 1-12
  day: number;
  zhr: number;
  parentBodyEn: string;
  parentBodyZh: string;
  radiantConstellationEn: string;
  radiantConstellationZh: string;
  velocityKmS: number;
}

/** Authoritative International Meteor Organization (IMO) annual major meteor shower calendar */
export const MAJOR_METEOR_SHOWERS: MeteorShowerDef[] = [
  {
    id: 'quadrantids',
    nameEn: 'Quadrantids',
    nameZh: '象限仪座流星雨',
    month: 1,
    day: 3,
    zhr: 80,
    parentBodyEn: 'Asteroid 2003 EH1',
    parentBodyZh: '小行星 2003 EH1',
    radiantConstellationEn: 'Boötes',
    radiantConstellationZh: '牧夫座',
    velocityKmS: 41,
  },
  {
    id: 'lyrids',
    nameEn: 'Lyrids',
    nameZh: '天琴座流星雨',
    month: 4,
    day: 22,
    zhr: 18,
    parentBodyEn: 'Comet C/1861 G1 (Thatcher)',
    parentBodyZh: '撒切尔彗星 C/1861 G1',
    radiantConstellationEn: 'Lyra',
    radiantConstellationZh: '天琴座',
    velocityKmS: 49,
  },
  {
    id: 'eta-aquariids',
    nameEn: 'Eta Aquariids',
    nameZh: '宝瓶座η流星雨',
    month: 5,
    day: 6,
    zhr: 50,
    parentBodyEn: 'Comet 1P/Halley',
    parentBodyZh: '哈雷彗星 1P/Halley',
    radiantConstellationEn: 'Aquarius',
    radiantConstellationZh: '宝瓶座',
    velocityKmS: 66,
  },
  {
    id: 'perseids',
    nameEn: 'Perseids',
    nameZh: '英仙座流星雨',
    month: 8,
    day: 12,
    zhr: 100,
    parentBodyEn: 'Comet 109P/Swift-Tuttle',
    parentBodyZh: '斯威夫特-塔特尔彗星 109P',
    radiantConstellationEn: 'Perseus',
    radiantConstellationZh: '英仙座',
    velocityKmS: 59,
  },
  {
    id: 'orionids',
    nameEn: 'Orionids',
    nameZh: '猎户座流星雨',
    month: 10,
    day: 21,
    zhr: 20,
    parentBodyEn: 'Comet 1P/Halley',
    parentBodyZh: '哈雷彗星 1P/Halley',
    radiantConstellationEn: 'Orion',
    radiantConstellationZh: '猎户座',
    velocityKmS: 66,
  },
  {
    id: 'leonids',
    nameEn: 'Leonids',
    nameZh: '狮子座流星雨',
    month: 11,
    day: 17,
    zhr: 15,
    parentBodyEn: 'Comet 55P/Tempel-Tuttle',
    parentBodyZh: '坦普尔-塔特尔彗星 55P',
    radiantConstellationEn: 'Leo',
    radiantConstellationZh: '狮子座',
    velocityKmS: 71,
  },
  {
    id: 'geminids',
    nameEn: 'Geminids',
    nameZh: '双子座流星雨',
    month: 12,
    day: 14,
    zhr: 120,
    parentBodyEn: 'Asteroid 3200 Phaethon',
    parentBodyZh: '法厄同小行星 3200',
    radiantConstellationEn: 'Gemini',
    radiantConstellationZh: '双子座',
    velocityKmS: 35,
  },
];

const QUARTER_LABELS = [
  { en: 'New Moon', zh: '新月（朔）', noteEn: 'Optimal dark-sky window for faint deep-sky targets.', noteZh: '最佳暗夜深空观测窗口，无月光干扰。' },
  { en: 'First Quarter Moon', zh: '上弦月', noteEn: 'Crisp lunar crater shadows along the evening terminator.', noteZh: '傍晚可见清晰月面晨昏线与环形山阴影。' },
  { en: 'Full Moon', zh: '满月（望）', noteEn: '100% sunlit lunar disc; bright sky washes out faint nebulae.', noteZh: '月面 100% 受照，强烈月光会降低暗弱深空对比度。' },
  { en: 'Last Quarter Moon', zh: '下弦月', noteEn: 'Dark evening skies before moonrise after local midnight.', noteZh: '前半夜无月光，午夜后升起。' },
];

/**
 * Generates a validated, chronological astronomical event timeline anchored at `anchorDate`
 * spanning the next ~14 months using astronomy-engine's exact ephemeris solvers.
 */
export function computeAstronomicalEventTimeline(anchorDate: Date): AstronomicalEventItem[] {
  const events: AstronomicalEventItem[] = [];
  const startTime = Astronomy.MakeTime(anchorDate);
  const year = anchorDate.getUTCFullYear();

  // 1. Next 2 Global Solar Eclipses
  try {
    let se = Astronomy.SearchGlobalSolarEclipse(startTime);
    for (let i = 0; i < 2; i++) {
      const d = se.peak.date;
      const kindEn =
        se.kind === 'total' ? 'Total Solar Eclipse' : se.kind === 'annular' ? 'Annular Solar Eclipse' : 'Partial Solar Eclipse';
      const kindZh =
        se.kind === 'total' ? '日全食' : se.kind === 'annular' ? '日环食' : '日偏食';
      const latTxt = typeof se.latitude === 'number' ? `${Math.abs(se.latitude).toFixed(1)}°${se.latitude >= 0 ? 'N' : 'S'}` : 'Polar/Partial';
      const lonTxt = typeof se.longitude === 'number' ? `${Math.abs(se.longitude).toFixed(1)}°${se.longitude >= 0 ? 'E' : 'W'}` : '';
      events.push({
        id: `solar-eclipse-${i}-${d.getTime()}`,
        category: 'eclipse',
        date: d,
        titleEn: kindEn,
        titleZh: kindZh,
        subtitleEn: lonTxt ? `Greatest eclipse near ${latTxt}, ${lonTxt}` : `Greatest eclipse (${latTxt})`,
        subtitleZh: lonTxt ? `食甚中心约位于 ${latTxt}, ${lonTxt}` : `食甚区域（${latTxt}）`,
        detailEn: `Calculated via VSOP87/ELP2000 shadow geometry. Switch to the World Map or 3D Solar System at this epoch to inspect the shadow cone.`,
        detailZh: '由 VSOP87/ELP2000 日月影锥几何解算，跳转至此历元可在世界地图查看食带覆盖。',
        focusBodyId: 'sun',
        provenanceEn: 'astronomy-engine · VSOP87 / ELP2000',
        provenanceZh: 'astronomy-engine · VSOP87 / ELP2000',
        highlight: se.kind === 'total',
      });
      se = Astronomy.NextGlobalSolarEclipse(se.peak);
    }
  } catch {
    // ignore outside range
  }

  // 2. Next 2 Lunar Eclipses
  try {
    let le = Astronomy.SearchLunarEclipse(startTime);
    for (let i = 0; i < 2; i++) {
      const d = le.peak.date;
      const kindEn =
        le.kind === 'total' ? 'Total Lunar Eclipse' : le.kind === 'partial' ? 'Partial Lunar Eclipse' : 'Penumbral Lunar Eclipse';
      const kindZh =
        le.kind === 'total' ? '月全食' : le.kind === 'partial' ? '月偏食' : '半影月食';
      const magStr = typeof le.obscuration === 'number' ? `${Math.round(le.obscuration * 100)}% umbral obscuration` : 'Earth shadow transit';
      events.push({
        id: `lunar-eclipse-${i}-${d.getTime()}`,
        category: 'eclipse',
        date: d,
        titleEn: kindEn,
        titleZh: kindZh,
        subtitleEn: magStr,
        subtitleZh: typeof le.obscuration === 'number' ? `本影食分约 ${Math.round(le.obscuration * 100)}%` : '月球进入地影',
        detailEn: 'Visible across the entire night hemisphere facing the Moon at greatest eclipse.',
        detailZh: '食甚时刻面向月球的整个夜半球均可观测。',
        focusBodyId: 'moon',
        provenanceEn: 'astronomy-engine · ELP2000',
        provenanceZh: 'astronomy-engine · ELP2000',
        highlight: le.kind === 'total',
      });
      le = Astronomy.NextLunarEclipse(le.peak);
    }
  } catch {
    // ignore
  }

  // 3. Next 6 Moon Quarters (New / First / Full / Last)
  try {
    let mq = Astronomy.SearchMoonQuarter(startTime);
    for (let i = 0; i < 6; i++) {
      const info = QUARTER_LABELS[mq.quarter] ?? QUARTER_LABELS[0];
      events.push({
        id: `moon-quarter-${i}-${mq.time.date.getTime()}`,
        category: 'moon_phase',
        date: mq.time.date,
        titleEn: info.en,
        titleZh: info.zh,
        subtitleEn: mq.quarter === 0 ? '0% illuminated' : mq.quarter === 2 ? '100% illuminated' : '50% illuminated',
        subtitleZh: mq.quarter === 0 ? '受照比例 0%' : mq.quarter === 2 ? '受照比例 100%' : '受照比例 50%',
        detailEn: info.noteEn,
        detailZh: info.noteZh,
        focusBodyId: 'moon',
        provenanceEn: 'astronomy-engine · ELP2000',
        provenanceZh: 'astronomy-engine · ELP2000',
      });
      mq = Astronomy.NextMoonQuarter(mq);
    }
  } catch {
    // ignore
  }

  // 4. Seasons (Equinoxes & Solstices for current & next year)
  for (const y of [year, year + 1]) {
    try {
      const s = Astronomy.Seasons(y);
      const list = [
        { date: s.mar_equinox.date, en: 'March Equinox', zh: '春分（北半球）', noteEn: 'Sun crosses the celestial equator northward (Dec 0°).', noteZh: '太阳直射赤道并向北移动（赤纬 0°）。' },
        { date: s.jun_solstice.date, en: 'June Solstice', zh: '夏至（北半球）', noteEn: 'Sun reaches northernmost declination (+23.44°).', noteZh: '太阳到达最北赤纬（+23.44°）。' },
        { date: s.sep_equinox.date, en: 'September Equinox', zh: '秋分（北半球）', noteEn: 'Sun crosses the celestial equator southward (Dec 0°).', noteZh: '太阳直射赤道并向南移动（赤纬 0°）。' },
        { date: s.dec_solstice.date, en: 'December Solstice', zh: '冬至（北半球）', noteEn: 'Sun reaches southernmost declination (−23.44°).', noteZh: '太阳到达最南赤纬（−23.44°）。' },
      ];
      for (const item of list) {
        if (item.date.getTime() >= anchorDate.getTime() - 86400_000 && item.date.getTime() <= anchorDate.getTime() + 400 * 86400_000) {
          events.push({
            id: `season-${y}-${item.en}`,
            category: 'season',
            date: item.date,
            titleEn: item.en,
            titleZh: item.zh,
            subtitleEn: `Earth Axial Geometry · ${y}`,
            subtitleZh: `地球公转节气 · ${y}`,
            detailEn: item.noteEn,
            detailZh: item.noteZh,
            focusBodyId: 'earth',
            provenanceEn: 'astronomy-engine · VSOP87',
            provenanceZh: 'astronomy-engine · VSOP87',
          });
        }
      }
    } catch {
      // ignore
    }
  }

  // 5. Outer Planet Oppositions (Mars, Jupiter, Saturn, Uranus, Neptune)
  const outerBodies: Array<{ body: Astronomy.Body; id: string; en: string; zh: string }> = [
    { body: Astronomy.Body.Mars, id: 'mars', en: 'Mars', zh: '火星' },
    { body: Astronomy.Body.Jupiter, id: 'jupiter', en: 'Jupiter', zh: '木星' },
    { body: Astronomy.Body.Saturn, id: 'saturn', en: 'Saturn', zh: '土星' },
  ];
  for (const ob of outerBodies) {
    try {
      const oppTime = Astronomy.SearchRelativeLongitude(ob.body, 0, startTime);
      const d = oppTime.date;
      if (d.getTime() <= anchorDate.getTime() + 460 * 86400_000) {
        const st = computeBodyOrbitalState(ob.id, d);
        const distLabel = st ? `${st.geoDistAU.toFixed(2)} AU` : 'opposition';
        events.push({
          id: `opposition-${ob.id}-${d.getTime()}`,
          category: 'planetary',
          date: d,
          titleEn: `${ob.en} at Opposition`,
          titleZh: `${ob.zh}冲日`,
          subtitleEn: `Closest annual approach · ${distLabel}`,
          subtitleZh: `年度近地窗口 · 距地 ${st ? `${st.geoDistAU.toFixed(2)} AU` : '冲日'}`,
          detailEn: `${ob.en} stands directly opposite the Sun, rising at sunset and culminating high at local midnight.`,
          detailZh: `${ob.zh}与太阳黄经相差 180°，日落时升起，午夜到达最高中天，整夜适宜观测。`,
          focusBodyId: ob.id,
          provenanceEn: 'astronomy-engine · VSOP87',
          provenanceZh: 'astronomy-engine · VSOP87',
          highlight: true,
        });
      }
    } catch {
      // ignore
    }
  }

  // 6. Inner Planet Greatest Elongations (Mercury, Venus)
  const innerBodies: Array<{ body: Astronomy.Body; id: string; en: string; zh: string }> = [
    { body: Astronomy.Body.Mercury, id: 'mercury', en: 'Mercury', zh: '水星' },
    { body: Astronomy.Body.Venus, id: 'venus', en: 'Venus', zh: '金星' },
  ];
  for (const ib of innerBodies) {
    try {
      const elong = Astronomy.SearchMaxElongation(ib.body, startTime);
      const d = elong.time.date;
      const sideEn = elong.visibility === 'evening' ? 'Greatest Eastern (Evening)' : 'Greatest Western (Morning)';
      const sideZh = elong.visibility === 'evening' ? '东大距（傍晚可见）' : '西大距（黎明可见）';
      events.push({
        id: `elong-${ib.id}-${d.getTime()}`,
        category: 'planetary',
        date: d,
        titleEn: `${ib.en} ${sideEn} Elongation`,
        titleZh: `${ib.zh}${sideZh}`,
        subtitleEn: `${elong.elongation.toFixed(1)}° angular separation from Sun`,
        subtitleZh: `距太阳最大角距 ${elong.elongation.toFixed(1)}°`,
        detailEn: `Peak visibility window for ${ib.en} before dawn or after sunset.`,
        detailZh: `${ib.zh}脱离太阳眩光、最易观测的最佳窗口期。`,
        focusBodyId: ib.id,
        provenanceEn: 'astronomy-engine · VSOP87',
        provenanceZh: 'astronomy-engine · VSOP87',
      });
    } catch {
      // ignore
    }
  }

  // 7. Major Annual Meteor Showers (IMO Calendar)
  for (const sh of MAJOR_METEOR_SHOWERS) {
    let peakDate = new Date(Date.UTC(year, sh.month - 1, sh.day, 2, 0, 0));
    if (peakDate.getTime() < anchorDate.getTime() - 2 * 86400_000) {
      peakDate = new Date(Date.UTC(year + 1, sh.month - 1, sh.day, 2, 0, 0));
    }
    if (peakDate.getTime() <= anchorDate.getTime() + 370 * 86400_000) {
      const moonIllum = Astronomy.Illumination(Astronomy.Body.Moon, Astronomy.MakeTime(peakDate));
      const moonPct = Math.round(moonIllum.phase_fraction * 100);
      events.push({
        id: `meteor-${sh.id}-${peakDate.getUTCFullYear()}`,
        category: 'meteor_shower',
        date: peakDate,
        titleEn: `${sh.nameEn} Meteor Shower Peak`,
        titleZh: `${sh.nameZh}极大期`,
        subtitleEn: `ZHR ~${sh.zhr}/hr · Moon ${moonPct}% · ${sh.velocityKmS} km/s`,
        subtitleZh: `天顶每时出现率约 ${sh.zhr} · 月相 ${moonPct}% · ${sh.velocityKmS} km/s`,
        detailEn: `Parent body: ${sh.parentBodyEn}. Radiant in ${sh.radiantConstellationEn}. Best observed under dark skies after local midnight.`,
        detailZh: `母体：${sh.parentBodyZh}；辐射点位于${sh.radiantConstellationZh}。午夜后暗夜条件下观赏最佳。`,
        focusBodyId: sh.parentBodyEn.includes('Halley') ? 'halley' : 'earth',
        provenanceEn: 'IMO Working List of Visual Meteor Showers',
        provenanceZh: '国际流星组织（IMO）流星雨年历',
        highlight: sh.zhr >= 80 && moonPct <= 45,
      });
    }
  }

  return events.sort((a, b) => a.date.getTime() - b.date.getTime());
}
