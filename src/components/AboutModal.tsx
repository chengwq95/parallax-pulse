import { useEffect } from 'react';
import { X } from 'lucide-react';
import { COPY, type Lang } from '../lib/i18n';
import { useDialogFocus } from '../lib/useDialogFocus';

interface AboutModalProps {
  open: boolean;
  lang: Lang;
  onClose: () => void;
}

export function AboutModal({ open, lang, onClose }: AboutModalProps) {
  const dialogRef = useDialogFocus<HTMLDivElement>(open);
  const t = COPY[lang];

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-md p-0 sm:items-center sm:p-6"
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={t.aboutTitle}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[86dvh] w-full max-w-xl overflow-y-auto rounded-t-[22px] border border-white/[0.1] bg-[#2C2C2E] p-6 text-starlight shadow-2xl sm:rounded-[22px]">
        <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
          <h2 className="font-display text-lg font-semibold tracking-tight text-starlight">
            {lang === 'zh' ? '天文算法与公开数据源' : 'Ephemeris, Scale & Sources'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-starlight-muted hover:bg-white/[0.06] hover:text-starlight"
            aria-label={t.close}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-5 text-sm leading-relaxed text-starlight-muted">
          <div>
            <h3 className="font-display text-sm font-semibold text-starlight">
              {lang === 'zh' ? '权威星历与天体力学模型' : 'Authoritative ephemerides & orbital mechanics'}
            </h3>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-xs">
              <li>
                {lang === 'zh'
                  ? '太阳、月球及八大行星采用基于 VSOP87、ELP2000 与 USNO NOVAS 模型的 astronomy-engine 星历求解器，经验证在数百年跨度内与 NASA JPL DE405/DE440 偏差小于 1 角分，并完整计算质心偏移、近日点加速、视逆行及日月食。'
                  : 'Sun, Moon, and all major planets are computed via VSOP87, ELP2000, and USNO NOVAS models (astronomy-engine), validated to within ±1 arcminute of NASA JPL DE405/DE440—including Solar System Barycenter reflex motion, variable vis-viva orbital velocity, apparent retrograde motion, and eclipses.'}
              </li>
              <li>
                {lang === 'zh'
                  ? '冥王星、谷神星、灶神星、智神星、阋神星、哈雷彗星（逆行）、新智彗星（近抛物线）及星际天体奥陌陌（双曲线 e = 1.201）采用 NASA JPL 小天体数据库（SBDB）J2000 瞬时轨道根数与二体开普勒/双曲线方程精确求解；长期跨世纪轨道会因大行星摄动产生累积误差。'
                  : 'Dwarf planets (Pluto, Ceres, Eris), asteroids (Vesta, Pallas), comets (1P/Halley, C/2020 F3 NEOWISE), and hyperbolic interstellar 1I/ʻOumuamua (e = 1.201) use NASA JPL Small-Body Database J2000 osculating elements solved with exact elliptical, parabolic, and hyperbolic Kepler solvers (unperturbed two-body model; multi-decade planetary perturbations are disclosed).'}
              </li>
              <li>
                {lang === 'zh'
                  ? '三维太阳系支持“真实 1:1 物理尺度”与“视觉增强尺度”自由切换。在视觉增强模式下，星体半径与径向距离经过单调压缩以便全局观察，但轨道偏心率、倾角、升交点经度与自转轴倾角绝不夸大。'
                  : 'The 3D Solar System toggles cleanly between True 1:1 Physical Scale and Enhanced Visual Scale. Enhanced mode compresses radial distances and body radii monotonically for readability without exaggerating orbital eccentricity, inclination, node orientation, or axial obliquity.'}
              </li>
              <li>
                {lang === 'zh'
                  ? '观测地更改仅实时更新当地地平坐标系（高度角/方位角/晨昏蒙影/升落中天），不会错误改变太阳系日心或质心轨道位置。'
                  : 'Changing the observer city updates local horizontal coordinates (Alt/Az, twilight, rise/transit/set) dynamically while keeping underlying heliocentric and barycentric orbital mechanics strictly invariant.'}
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-display text-sm font-semibold text-starlight">
              {lang === 'zh' ? '公开数据署名' : 'Public data attribution'}
            </h3>
            <p className="mt-1.5 text-xs">
              {lang === 'zh'
                ? '星历由 astronomy-engine 计算，小天体根数来自 NASA JPL SBDB。底图由 Esri 等提供，地名由 Photon 与 OpenStreetMap 提供，天气和时区来自 Open-Meteo。已保存的位置保存在此浏览器，查询时会把所需的地球坐标发送给相应资料服务。'
                : 'Astronomy Engine computes ephemerides with small-body elements from NASA JPL SBDB. Map tiles include Esri imagery. Photon uses OpenStreetMap data, and Open-Meteo provides weather and timezones. Saved locations are stored in this browser. Earth coordinates are sent to the applicable providers when requesting data.'}
            </p>
          </div>

          <div className="border-t border-white/[0.08] pt-3.5 font-mono text-[11px] text-starlight-dim">
            {lang === 'zh'
              ? '拖动旋转视角 · 滚轮缩放 · 点击任意天体追踪 · 底部时间轴支持正反向历史/未来推演 · 按 F 全屏'
              : 'Drag to orbit or pan · Scroll to zoom · Click any body to focus · Bidirectional timeline for past & future epochs · F for fullscreen'}
          </div>
        </div>
      </div>
    </div>
  );
}
