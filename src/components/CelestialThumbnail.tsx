import { CONSTELLATION_FIGURES, type CelestialObjectDef } from '../lib/celestialCatalog';

interface CelestialThumbnailProps {
  obj: CelestialObjectDef;
  size?: number;
  phaseFraction?: number;
  className?: string;
}

export function CelestialThumbnail({
  obj,
  size = 48,
  phaseFraction = 0.65,
  className = '',
}: CelestialThumbnailProps) {
  const uid = `thumb-${obj.id}-${size}`;

  if (obj.category === 'constellation') {
    const fig = CONSTELLATION_FIGURES.find((c) => c.id === obj.id);
    if (fig && fig.stars.length > 0) {
      const ras = fig.stars.map((s) => s.ra);
      const decs = fig.stars.map((s) => s.dec);
      // Handle RA wrap around 0/360 (e.g., Pegasus)
      const spread = Math.max(...ras) - Math.min(...ras);
      const normRas = spread > 180 ? ras.map((r) => (r > 180 ? r - 360 : r)) : ras;
      const minRa = Math.min(...normRas);
      const maxRa = Math.max(...normRas);
      const minDec = Math.min(...decs);
      const maxDec = Math.max(...decs);
      const pad = 12;
      const span = Math.max(maxRa - minRa, maxDec - minDec, 6);
      const mapPt = (idx: number) => {
        const rx = normRas[idx];
        const dy = decs[idx];
        const x = 32 - ((rx - (minRa + maxRa) / 2) / span) * (64 - pad * 2);
        const y = 32 - ((dy - (minDec + maxDec) / 2) / span) * (64 - pad * 2);
        return { x, y };
      };
      const pts = fig.stars.map((_, i) => mapPt(i));
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 64 64"
          className={`shrink-0 rounded-lg bg-[#1C1C1E] ring-1 ring-white/[0.08] ${className}`}
          aria-hidden="true"
        >
          {fig.edges.map(([a, b], idx) => (
            <line
              key={idx}
              x1={pts[a].x}
              y1={pts[a].y}
              x2={pts[b].x}
              y2={pts[b].y}
              stroke="#38BDF8"
              strokeOpacity="0.55"
              strokeWidth="1.2"
            />
          ))}
          {pts.map((pt, i) => (
            <circle
              key={i}
              cx={pt.x}
              cy={pt.y}
              r={Math.max(1.2, 2.7 - fig.stars[i].mag * 0.35)}
              fill="#E8EEF7"
            />
          ))}
        </svg>
      );
    }
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={`shrink-0 rounded-lg bg-[#1C1C1E] ring-1 ring-white/[0.08] ${className}`}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={`${uid}-glow`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={obj.color} stopOpacity="0.65" />
          <stop offset="55%" stopColor={obj.accentColor || obj.color} stopOpacity="0.16" />
          <stop offset="100%" stopColor={obj.color} stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${uid}-sphere`} cx="36%" cy="32%" r="65%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.45" />
          <stop offset="35%" stopColor={obj.color} stopOpacity="1" />
          <stop offset="100%" stopColor="#090D16" stopOpacity="0.92" />
        </radialGradient>
        <clipPath id={`${uid}-clip`}>
          <circle cx="32" cy="32" r="15" />
        </clipPath>
      </defs>

      {/* Ambient glow */}
      <circle cx="32" cy="32" r="28" fill={`url(#${uid}-glow)`} />

      {obj.id === 'sun' && (
        <>
          <circle cx="32" cy="32" r="22" fill={`url(#${uid}-glow)`} />
          <circle cx="32" cy="32" r="14" fill="#FFFBEB" />
          <circle cx="32" cy="32" r="14" fill="none" stroke="#F59E0B" strokeOpacity="0.5" strokeWidth="1.5" />
        </>
      )}

      {obj.id === 'moon' && (
        <>
          <circle cx="32" cy="32" r="15" fill="#1E293B" />
          <g clipPath={`url(#${uid}-clip)`}>
            <circle
              cx={32 - (1 - phaseFraction * 2) * 14 * 0.7}
              cy="32"
              r="15.5"
              fill="#E2E8F0"
            />
            <circle cx="27" cy="27" r="3" fill="#94A3B8" fillOpacity="0.28" />
            <circle cx="36" cy="35" r="4" fill="#94A3B8" fillOpacity="0.22" />
            <circle cx="33" cy="24" r="1.8" fill="#94A3B8" fillOpacity="0.25" />
          </g>
          <circle cx="32" cy="32" r="15" fill="none" stroke="#CBD5E1" strokeOpacity="0.3" strokeWidth="1" />
        </>
      )}

      {obj.id === 'saturn' && (
        <>
          <g transform="translate(32,32) rotate(-22)">
            <ellipse cx="0" cy="0" rx="24" ry="7" fill="none" stroke="#E7D19A" strokeOpacity="0.45" strokeWidth="3.5" />
            <ellipse cx="0" cy="0" rx="19.5" ry="5.4" fill="none" stroke="#FEF3C7" strokeOpacity="0.7" strokeWidth="1.2" />
          </g>
          <circle cx="32" cy="32" r="11.5" fill={`url(#${uid}-sphere)`} />
          <g transform="translate(32,32) rotate(-22)">
            <path d="M -24 0 A 24 7 0 0 0 24 0" fill="none" stroke="#E7D19A" strokeOpacity="0.82" strokeWidth="2.4" />
          </g>
        </>
      )}

      {obj.id === 'jupiter' && (
        <>
          <circle cx="32" cy="32" r="15" fill={`url(#${uid}-sphere)`} />
          <g clipPath={`url(#${uid}-clip)`}>
            <rect x="14" y="23" width="36" height="3.2" fill="#B45309" fillOpacity="0.38" />
            <rect x="14" y="30" width="36" height="2.4" fill="#FEF3C7" fillOpacity="0.25" />
            <rect x="14" y="36" width="36" height="3.5" fill="#92400E" fillOpacity="0.42" />
            <ellipse cx="37" cy="37.5" rx="3.5" ry="2" fill="#DC6B45" fillOpacity="0.78" />
          </g>
        </>
      )}

      {obj.id === 'voyager1' && (
        <g stroke="#93C5FD" strokeWidth="1.4" fill="none">
          <ellipse cx="30" cy="30" rx="9" ry="5" transform="rotate(-30 30 30)" fill="#38BDF8" fillOpacity="0.18" />
          <line x1="34" y1="34" x2="50" y2="48" strokeOpacity="0.85" />
          <line x1="26" y1="35" x2="14" y2="45" strokeOpacity="0.65" />
          <line x1="35" y1="24" x2="48" y2="16" strokeOpacity="0.5" />
          <circle cx="30" cy="30" r="2.2" fill="#E0F2FE" stroke="none" />
        </g>
      )}

      {obj.id === 'earth' && (
        <>
          <circle cx="32" cy="32" r="14" fill="#1D4ED8" />
          <g clipPath={`url(#${uid}-clip)`}>
            <ellipse cx="26" cy="27" rx="6.5" ry="4.8" fill="#22C55E" fillOpacity="0.7" />
            <ellipse cx="38" cy="36" rx="5.8" ry="6.2" fill="#16A34A" fillOpacity="0.65" />
            <ellipse cx="32" cy="21" rx="9" ry="2.2" fill="#F8FAFC" fillOpacity="0.55" />
            <path d="M 18 33 Q 32 29 46 35" fill="none" stroke="#F8FAFC" strokeWidth="2.2" strokeOpacity="0.38" />
          </g>
          <circle cx="32" cy="32" r="14.6" fill="none" stroke="#60A5FA" strokeOpacity="0.45" strokeWidth="1.2" />
        </>
      )}

      {(obj.id === 'halley' || obj.id === 'neowise') && (
        <g>
          <path d="M 22 42 L 54 14 L 46 29 Z" fill="#38BDF8" fillOpacity="0.34" />
          <path d="M 22 42 Q 39 30 55 24 L 48 34 Z" fill="#FDE68A" fillOpacity="0.28" />
          <circle cx="22" cy="42" r="6.5" fill="#7DD3FC" fillOpacity="0.38" />
          <circle cx="22" cy="42" r="2.8" fill="#F0F9FF" />
        </g>
      )}

      {obj.id === 'oumuamua' && (
        <g transform="translate(32,32) rotate(-32)">
          <path d="M -24 12 Q 0 -10 24 12" fill="none" stroke="#FCA5A5" strokeOpacity="0.38" strokeWidth="1.2" strokeDasharray="3 2" />
          <ellipse cx="0" cy="0" rx="13" ry="3.8" fill="#B45348" stroke="#FCA5A5" strokeOpacity="0.6" strokeWidth="1" />
          <ellipse cx="-3" cy="-0.8" rx="4.5" ry="1.3" fill="#FECACA" fillOpacity="0.35" />
        </g>
      )}

      {obj.category === 'solar' &&
        !['sun', 'moon', 'saturn', 'jupiter', 'voyager1', 'earth', 'halley', 'neowise', 'oumuamua'].includes(obj.id) && (
          <>
            {obj.id === 'uranus' && (
              <ellipse
                cx="32"
                cy="32"
                rx="21"
                ry="5"
                transform="rotate(78 32 32)"
                fill="none"
                stroke="#8CD7DF"
                strokeOpacity="0.45"
                strokeWidth="1.2"
              />
            )}
            <circle cx="32" cy="32" r="13.5" fill={`url(#${uid}-sphere)`} />
            {obj.id === 'mars' && (
              <ellipse cx="30" cy="20" rx="4.5" ry="1.6" fill="#F8FAFC" fillOpacity="0.65" />
            )}
            {obj.id === 'pluto' && (
              <ellipse cx="35" cy="34" rx="5.2" ry="4" fill="#F5EDE4" fillOpacity="0.62" />
            )}
          </>
        )}

      {obj.category === 'star' && (
        <>
          <line x1="32" y1="10" x2="32" y2="54" stroke={obj.color} strokeOpacity="0.55" strokeWidth="1.1" />
          <line x1="10" y1="32" x2="54" y2="32" stroke={obj.color} strokeOpacity="0.55" strokeWidth="1.1" />
          <line x1="20" y1="20" x2="44" y2="44" stroke={obj.color} strokeOpacity="0.24" strokeWidth="0.9" />
          <line x1="44" y1="20" x2="20" y2="44" stroke={obj.color} strokeOpacity="0.24" strokeWidth="0.9" />
          <circle cx="32" cy="32" r="5" fill={obj.color} />
          <circle cx="32" cy="32" r="2.6" fill="#FFFFFF" />
        </>
      )}

      {obj.category === 'galaxy' && (
        <g transform="translate(32,32) rotate(-28)">
          <ellipse cx="0" cy="0" rx="22" ry="9" fill={obj.accentColor || '#818CF8'} fillOpacity="0.22" />
          <ellipse cx="0" cy="0" rx="16" ry="6" fill="none" stroke={obj.color} strokeOpacity="0.55" strokeWidth="1.2" strokeDasharray="10 4" />
          <ellipse cx="0" cy="0" rx="10" ry="3.8" fill={obj.color} fillOpacity="0.52" />
          <circle cx="0" cy="0" r="3.4" fill="#FFFFFF" fillOpacity="0.95" />
          {obj.id === 'm104' && (
            <line x1="-21" y1="0.8" x2="21" y2="0.8" stroke="#07090F" strokeWidth="1.8" strokeOpacity="0.8" />
          )}
        </g>
      )}

      {obj.category === 'nebula' && (
        <>
          <circle cx="28" cy="30" r="14" fill={obj.color} fillOpacity="0.34" />
          <circle cx="37" cy="34" r="12" fill={obj.accentColor || '#0A84FF'} fillOpacity="0.32" />
          {obj.id === 'm57' ? (
            <>
              <ellipse cx="32" cy="32" rx="13" ry="10" fill="none" stroke="#2DD4BF" strokeWidth="3.2" strokeOpacity="0.78" />
              <ellipse cx="32" cy="32" rx="15" ry="12" fill="none" stroke="#F472B6" strokeWidth="1.4" strokeOpacity="0.55" />
              <circle cx="32" cy="32" r="1.4" fill="#FFFFFF" />
            </>
          ) : (
            <>
              <circle cx="31" cy="31" r="6" fill="#FFFFFF" fillOpacity="0.22" />
              <circle cx="29" cy="30" r="1.5" fill="#FFFFFF" />
              <circle cx="34" cy="32" r="1.2" fill="#E0F2FE" />
              <circle cx="32" cy="27" r="1.1" fill="#FDE68A" />
            </>
          )}
        </>
      )}

      {obj.category === 'cluster' && (
        <>
          {[
            [32, 32, 2.3],
            [26, 28, 1.8],
            [38, 29, 1.7],
            [30, 38, 1.6],
            [36, 36, 1.5],
            [23, 35, 1.2],
            [41, 35, 1.1],
            [32, 22, 1.3],
            [27, 22, 1.0],
            [39, 23, 1.0],
            [21, 29, 0.9],
            [35, 42, 1.0],
          ].map(([x, y, r], i) => (
            <circle
              key={i}
              cx={x}
              cy={y}
              r={r}
              fill={i < 3 ? '#FFFFFF' : obj.color}
              fillOpacity={i < 5 ? 0.95 : 0.7}
            />
          ))}
        </>
      )}
      {obj.category === 'exoplanet' && (
        <>
          <ellipse cx="32" cy="32" rx="22" ry="9" transform="rotate(-24 32 32)" fill="none" stroke="#60C5FF" strokeOpacity="0.45" strokeWidth="1" strokeDasharray="3 2" />
          <circle cx="23" cy="36" r="4.5" fill="#F4BD79" />
          <circle cx="23" cy="36" r="2.2" fill="#FFFBEB" />
          <circle cx="43" cy="27" r="7.2" fill={`url(#${uid}-sphere)`} />
          <circle cx="43" cy="27" r="7.8" fill="none" stroke="#60C5FF" strokeOpacity="0.55" strokeWidth="0.9" />
        </>
      )}

      {obj.category === 'exotic' && (
        <>
          <ellipse cx="32" cy="32" rx="24" ry="7.5" transform="rotate(-18 32 32)" fill="none" stroke={obj.color} strokeOpacity="0.72" strokeWidth="3" />
          <circle cx="32" cy="32" r="11" fill="none" stroke={obj.accentColor || '#8E8CFF'} strokeOpacity="0.65" strokeWidth="2.2" />
          <circle cx="32" cy="32" r="8.2" fill="#05070D" />
          {obj.id === 'crab-pulsar' && (
            <>
              <line x1="16" y1="12" x2="48" y2="52" stroke="#60C5FF" strokeWidth="1.5" strokeOpacity="0.8" />
              <circle cx="32" cy="32" r="3" fill="#EDF3FA" />
            </>
          )}
        </>
      )}
    </svg>
  );
}
