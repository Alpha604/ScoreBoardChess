import React, { useEffect, useMemo, useState } from 'react';
import { MonthlyRatingRecord } from '../types/fide';
import { formatPeriodLabel } from '../utils/fideMath';

interface EloEvolutionChartProps {
  records: MonthlyRatingRecord[];
  targetElo?: number;
  showCadences?: {
    standard: boolean;
    rapid: boolean;
    blitz: boolean;
  };
}

function buildSmoothPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;

  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const dx = (p1.x - p0.x) * 0.42;
    const c1x = p0.x + dx;
    const c1y = p0.y;
    const c2x = p1.x - dx;
    const c2y = p1.y;
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

export const EloEvolutionChart: React.FC<EloEvolutionChartProps> = ({
  records,
  targetElo = 2000,
  showCadences,
}) => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [visibleCadences, setVisibleCadences] = useState({
    standard: showCadences?.standard ?? true,
    rapid: showCadences?.rapid ?? true,
    blitz: showCadences?.blitz ?? true,
  });

  useEffect(() => {
    if (showCadences) {
      setVisibleCadences(showCadences);
    }
  }, [showCadences]);

  const sorted = useMemo(() => {
    return [...records].sort((a, b) => a.period.localeCompare(b.period));
  }, [records]);

  if (sorted.length === 0) {
    return (
      <div className="h-64 flex items-center justify-center border border-dashed border-[#242C3B] rounded-xl bg-[#0D1016] text-sm font-medium text-[#8F9CB0]">
        Aucun relevé mensuel FIDE enregistré pour le moment.
      </div>
    );
  }

  const width = 880;
  const height = 315;
  const padLeft = 56;
  const padRight = 28;
  const padTop = 26;
  const padBottom = 40;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const allValues: number[] = [];
  sorted.forEach((r) => {
    if (visibleCadences.standard) allValues.push(r.standardElo);
    if (visibleCadences.rapid) allValues.push(r.rapidElo);
    if (visibleCadences.blitz) allValues.push(r.blitzElo);
  });
  if (allValues.length === 0) {
    sorted.forEach((r) => allValues.push(r.standardElo));
  }
  if (targetElo) allValues.push(targetElo);

  const rawMin = Math.min(...allValues);
  const rawMax = Math.max(...allValues);
  const minElo = Math.floor((rawMin - 30) / 25) * 25;
  const maxElo = Math.ceil((rawMax + 30) / 25) * 25;
  const range = Math.max(50, maxElo - minElo);

  const getX = (index: number) => {
    if (sorted.length === 1) return padLeft + plotW / 2;
    return padLeft + (index / (sorted.length - 1)) * plotW;
  };

  const getY = (elo: number) => {
    return padTop + plotH - ((elo - minElo) / range) * plotH;
  };

  const stdPoints = sorted.map((r, i) => ({ x: getX(i), y: getY(r.standardElo) }));
  const rapidPoints = sorted.map((r, i) => ({ x: getX(i), y: getY(r.rapidElo) }));
  const blitzPoints = sorted.map((r, i) => ({ x: getX(i), y: getY(r.blitzElo) }));

  const buildAreaFromPoints = (pts: { x: number; y: number }[]) => {
    if (pts.length === 0) return '';
    const curve = buildSmoothPath(pts);
    const firstX = pts[0].x.toFixed(1);
    const lastX = pts[pts.length - 1].x.toFixed(1);
    const bottomY = (padTop + plotH).toFixed(1);
    return `${curve} L ${lastX} ${bottomY} L ${firstX} ${bottomY} Z`;
  };

  const yTicks = 5;
  const gridLevels = Array.from({ length: yTicks + 1 }, (_, i) =>
    Math.round(minElo + (i * range) / yTicks)
  );

  const activeRecord =
    hoveredIndex !== null ? sorted[hoveredIndex] : sorted[sorted.length - 1];

  const toggleCadence = (key: 'standard' | 'rapid' | 'blitz') => {
    setVisibleCadences((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (!next.standard && !next.rapid && !next.blitz) {
        return prev;
      }
      return next;
    });
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Barre de télémétrie & filtres de courbes sans boîtes imbriquées */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-[#202734] text-xs">
        <div className="flex flex-wrap items-center gap-2.5 text-[#9BA7B8]">
          <span className="font-display font-semibold text-[#F3F5F8] text-base">
            {formatPeriodLabel(activeRecord.period)}
          </span>
          <span className="text-[#3A4558]" aria-hidden="true">
            ·
          </span>
          <span className="font-mono tabular-nums">
            {activeRecord.standardGamesCount} partie
            {activeRecord.standardGamesCount > 1 ? 's' : ''} FIDE
          </span>
          {activeRecord.notes && (
            <>
              <span className="text-[#3A4558]" aria-hidden="true">
                ·
              </span>
              <span className="text-[#CBD5E1] truncate max-w-md">
                {activeRecord.notes}
              </span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums text-xs">
          <button
            type="button"
            onClick={() => toggleCadence('standard')}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border transition-all cursor-pointer ${
              visibleCadences.standard
                ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300'
                : 'bg-[#0D1016] border-[#202734] text-[#697588] opacity-60'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            <span>Classique {activeRecord.standardElo}</span>
            {(activeRecord.standardPlayed ??
              (activeRecord.standardGamesCount > 0 ||
                activeRecord.standardDelta !== 0)) && (
              <span
                className={
                  activeRecord.standardDelta > 0
                    ? 'text-emerald-300'
                    : activeRecord.standardDelta < 0
                    ? 'text-rose-400'
                    : 'text-[#697588]'
                }
              >
                {activeRecord.standardDelta > 0
                  ? `+${activeRecord.standardDelta}`
                  : activeRecord.standardDelta}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => toggleCadence('rapid')}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border transition-all cursor-pointer ${
              visibleCadences.rapid
                ? 'bg-[#D4A853]/12 border-[#D4A853]/40 text-[#E5C178]'
                : 'bg-[#0D1016] border-[#202734] text-[#697588] opacity-60'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-[#D4A853]" />
            <span>Rapide {activeRecord.rapidElo}</span>
            {(activeRecord.rapidPlayed ||
              (activeRecord.rapidDelta !== undefined &&
                activeRecord.rapidDelta !== 0)) && (
              <span
                className={
                  (activeRecord.rapidDelta ?? 0) > 0
                    ? 'text-emerald-300'
                    : (activeRecord.rapidDelta ?? 0) < 0
                    ? 'text-rose-400'
                    : 'text-[#697588]'
                }
              >
                {(activeRecord.rapidDelta ?? 0) > 0
                  ? `+${activeRecord.rapidDelta}`
                  : activeRecord.rapidDelta ?? 0}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => toggleCadence('blitz')}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border transition-all cursor-pointer ${
              visibleCadences.blitz
                ? 'bg-sky-500/10 border-sky-400/35 text-sky-300'
                : 'bg-[#0D1016] border-[#202734] text-[#697588] opacity-60'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-sky-400" />
            <span>Blitz {activeRecord.blitzElo}</span>
            {(activeRecord.blitzPlayed ||
              (activeRecord.blitzDelta !== undefined &&
                activeRecord.blitzDelta !== 0)) && (
              <span
                className={
                  (activeRecord.blitzDelta ?? 0) > 0
                    ? 'text-emerald-300'
                    : (activeRecord.blitzDelta ?? 0) < 0
                    ? 'text-rose-400'
                    : 'text-[#697588]'
                }
              >
                {(activeRecord.blitzDelta ?? 0) > 0
                  ? `+${activeRecord.blitzDelta}`
                  : activeRecord.blitzDelta ?? 0}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Graphique SVG monotone lissé */}
      <div className="relative w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto min-w-[580px] select-none"
          onMouseLeave={() => setHoveredIndex(null)}
        >
          <defs>
            <linearGradient id="standardAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10B981" stopOpacity="0.24" />
              <stop offset="85%" stopColor="#10B981" stopOpacity="0.02" />
              <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="rapidAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#D4A853" stopOpacity="0.14" />
              <stop offset="100%" stopColor="#D4A853" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Lignes de grille horizontales */}
          {gridLevels.map((lvl) => {
            const y = getY(lvl);
            return (
              <g key={lvl}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#1E2532"
                  strokeDasharray="3 5"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 12}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-[#697588] font-mono text-[11px] font-medium"
                >
                  {lvl}
                </text>
              </g>
            );
          })}

          {/* Ligne d'objectif Elo */}
          {targetElo >= minElo && targetElo <= maxElo && (
            <g>
              <line
                x1={padLeft}
                y1={getY(targetElo)}
                x2={width - padRight}
                y2={getY(targetElo)}
                stroke="#D4A853"
                strokeDasharray="6 4"
                strokeWidth="1.25"
                opacity="0.65"
              />
              <text
                x={width - padRight - 4}
                y={getY(targetElo) - 7}
                textAnchor="end"
                className="fill-[#D4A853] font-mono text-[11px] font-semibold"
              >
                Objectif {targetElo}
              </text>
            </g>
          )}

          {/* Courbe Blitz */}
          {visibleCadences.blitz && (
            <path
              d={buildSmoothPath(blitzPoints)}
              fill="none"
              stroke="#60A5FA"
              strokeWidth="2"
              strokeDasharray="5 4"
              strokeLinecap="round"
            />
          )}

          {/* Courbe Rapide */}
          {visibleCadences.rapid && (
            <>
              <path
                d={buildAreaFromPoints(rapidPoints)}
                fill="url(#rapidAreaGrad)"
              />
              <path
                d={buildSmoothPath(rapidPoints)}
                fill="none"
                stroke="#D4A853"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            </>
          )}

          {/* Courbe Classique */}
          {visibleCadences.standard && (
            <>
              <path
                d={buildAreaFromPoints(stdPoints)}
                fill="url(#standardAreaGrad)"
              />
              <path
                d={buildSmoothPath(stdPoints)}
                fill="none"
                stroke="#10B981"
                strokeWidth="3"
                strokeLinecap="round"
              />
            </>
          )}

          {/* Curseur vertical laiton au survol */}
          {hoveredIndex !== null && (
            <line
              x1={getX(hoveredIndex)}
              y1={padTop}
              x2={getX(hoveredIndex)}
              y2={padTop + plotH}
              stroke="#D4A853"
              strokeOpacity="0.45"
              strokeWidth="1.25"
              strokeDasharray="3 3"
            />
          )}

          {/* Points et étiquettes de mois */}
          {sorted.map((r, i) => {
            const x = getX(i);
            const isHovered = hoveredIndex === i;
            const showLabel =
              sorted.length <= 14 ||
              i === 0 ||
              i === sorted.length - 1 ||
              i % 2 === 0;

            return (
              <g key={r.id || r.period}>
                {showLabel && (
                  <text
                    x={x}
                    y={height - 12}
                    textAnchor="middle"
                    className={`font-mono text-[11px] ${
                      isHovered
                        ? 'fill-[#D4A853] font-bold'
                        : 'fill-[#697588] font-medium'
                    }`}
                  >
                    {r.period}
                  </text>
                )}

                {visibleCadences.blitz && (
                  <circle
                    cx={x}
                    cy={getY(r.blitzElo)}
                    r={isHovered ? 5.5 : 3.25}
                    className="fill-sky-400 stroke-[#11151C] stroke-2"
                  />
                )}

                {visibleCadences.rapid && (
                  <circle
                    cx={x}
                    cy={getY(r.rapidElo)}
                    r={isHovered ? 5.5 : 3.5}
                    className="fill-[#D4A853] stroke-[#11151C] stroke-2"
                  />
                )}

                {visibleCadences.standard && (
                  <circle
                    cx={x}
                    cy={getY(r.standardElo)}
                    r={isHovered ? 6.5 : 4.25}
                    className="fill-emerald-400 stroke-[#11151C] stroke-2"
                  />
                )}

                <rect
                  x={x - plotW / Math.max(2, sorted.length * 2)}
                  y={padTop}
                  width={plotW / Math.max(1, sorted.length)}
                  height={plotH}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredIndex(i)}
                />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};
