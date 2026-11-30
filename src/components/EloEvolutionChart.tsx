import React, { useEffect, useMemo, useRef, useState } from 'react';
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

type RangeFilter = '6M' | '1Y' | '2Y' | 'ALL';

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
  const [rangeFilter, setRangeFilter] = useState<RangeFilter>('ALL');
  const [visibleCadences, setVisibleCadences] = useState({
    standard: showCadences?.standard ?? true,
    rapid: showCadences?.rapid ?? true,
    blitz: showCadences?.blitz ?? true,
  });

  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (showCadences) {
      setVisibleCadences(showCadences);
    }
  }, [showCadences]);

  const sortedAll = useMemo(() => {
    return [...records].sort((a, b) => a.period.localeCompare(b.period));
  }, [records]);

  const sorted = useMemo(() => {
    if (rangeFilter === '6M') return sortedAll.slice(-6);
    if (rangeFilter === '1Y') return sortedAll.slice(-12);
    if (rangeFilter === '2Y') return sortedAll.slice(-24);
    return sortedAll;
  }, [sortedAll, rangeFilter]);

  useEffect(() => {
    setHoveredIndex(null);
  }, [rangeFilter, sorted.length]);

  const periodTelemetry = useMemo(() => {
    if (sorted.length === 0) return null;
    const stdVals = sorted.map((r) => r.standardElo);
    const maxStd = Math.max(...stdVals);
    const minStd = Math.min(...stdVals);
    const firstStd = stdVals[0];
    const lastStd = stdVals[stdVals.length - 1];
    const netPeriod = Math.round((lastStd - firstStd) * 10) / 10;
    const gapToTarget = targetElo - lastStd;
    return { maxStd, minStd, netPeriod, gapToTarget };
  }, [sorted, targetElo]);

  if (sorted.length === 0) {
    return (
      <div className="h-64 flex items-center justify-center border border-dashed border-[#263040] rounded-xl bg-[#0D1015] text-sm font-medium text-[#94A3B8]">
        Aucun relevé mensuel FIDE enregistré pour le moment.
      </div>
    );
  }

  const width = 920;
  const height = 325;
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
    hoveredIndex !== null && sorted[hoveredIndex]
      ? sorted[hoveredIndex]
      : sorted[sorted.length - 1];

  const toggleCadence = (key: 'standard' | 'rapid' | 'blitz') => {
    setVisibleCadences((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (!next.standard && !next.rapid && !next.blitz) {
        return prev;
      }
      return next;
    });
  };

  const handlePointerScrub = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg || sorted.length === 0) return;
    const rect = svg.getBoundingClientRect();
    const relX = ((clientX - rect.left) / rect.width) * width;
    const clamped = Math.max(padLeft, Math.min(width - padRight, relX));
    const ratio = (clamped - padLeft) / Math.max(1, plotW);
    const idx = Math.round(ratio * (sorted.length - 1));
    setHoveredIndex(Math.max(0, Math.min(sorted.length - 1, idx)));
  };

  return (
    <div className="flex flex-col gap-3.5">
      {/* Barre supérieure : Période inspectée + Sélecteur de fenêtre temporelle */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#222A36] text-xs">
        <div className="flex flex-wrap items-center gap-2.5 text-[#94A3B8]">
          <span className="font-display font-bold text-[#F1F5F9] text-base">
            {formatPeriodLabel(activeRecord.period)}
          </span>
          <span className="text-[#334155]" aria-hidden="true">
            ·
          </span>
          <span className="font-mono tabular-nums text-[#CBD5E1]">
            {activeRecord.standardGamesCount} partie
            {activeRecord.standardGamesCount > 1 ? 's' : ''} Std
          </span>
          {periodTelemetry && (
            <>
              <span className="text-[#334155]" aria-hidden="true">
                ·
              </span>
              <span className="font-mono tabular-nums text-[#94A3B8]">
                Pic <strong className="text-[#F1F5F9]">{periodTelemetry.maxStd}</strong> · Plancher{' '}
                <strong className="text-[#CBD5E1]">{periodTelemetry.minStd}</strong>
              </span>
              <span className="text-[#334155]" aria-hidden="true">
                ·
              </span>
              <span
                className={`font-mono tabular-nums font-bold ${
                  periodTelemetry.netPeriod >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {periodTelemetry.netPeriod >= 0
                  ? `+${periodTelemetry.netPeriod}`
                  : periodTelemetry.netPeriod}{' '}
                pts sur la fenêtre
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#0D1015] border border-[#222A36] font-mono text-[11px]">
          {(['6M', '1Y', '2Y', 'ALL'] as RangeFilter[]).map((key) => {
            const label =
              key === '6M' ? '6M' : key === '1Y' ? '1A' : key === '2Y' ? '2A' : 'Tout';
            const active = rangeFilter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setRangeFilter(key)}
                className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#E5A93C] text-[#07090C]'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Sélecteurs de courbes avec valeurs en direct */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums text-xs">
          <button
            type="button"
            onClick={() => toggleCadence('standard')}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border transition-all cursor-pointer ${
              visibleCadences.standard
                ? 'bg-emerald-500/12 border-emerald-500/40 text-emerald-300'
                : 'bg-[#0D1015] border-[#222A36] text-[#64748B] opacity-60'
            }`}
          >
            <span className="w-2 h-2 rounded-xs bg-emerald-400" />
            <span>Classique {activeRecord.standardElo}</span>
            {(activeRecord.standardPlayed ??
              (activeRecord.standardGamesCount > 0 || activeRecord.standardDelta !== 0)) && (
              <span
                className={
                  activeRecord.standardDelta > 0
                    ? 'text-emerald-300 font-bold'
                    : activeRecord.standardDelta < 0
                    ? 'text-rose-400 font-bold'
                    : 'text-[#64748B]'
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
                ? 'bg-[#E5A93C]/12 border-[#E5A93C]/45 text-[#F5CC7B]'
                : 'bg-[#0D1015] border-[#222A36] text-[#64748B] opacity-60'
            }`}
          >
            <span className="w-2 h-2 rounded-xs bg-[#E5A93C]" />
            <span>Rapide {activeRecord.rapidElo}</span>
            {(activeRecord.rapidPlayed ||
              (activeRecord.rapidDelta !== undefined && activeRecord.rapidDelta !== 0)) && (
              <span
                className={
                  (activeRecord.rapidDelta ?? 0) > 0
                    ? 'text-emerald-300 font-bold'
                    : (activeRecord.rapidDelta ?? 0) < 0
                    ? 'text-rose-400 font-bold'
                    : 'text-[#64748B]'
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
                ? 'bg-sky-500/12 border-sky-400/40 text-sky-300'
                : 'bg-[#0D1015] border-[#222A36] text-[#64748B] opacity-60'
            }`}
          >
            <span className="w-2 h-2 rounded-xs bg-sky-400" />
            <span>Blitz {activeRecord.blitzElo}</span>
            {(activeRecord.blitzPlayed ||
              (activeRecord.blitzDelta !== undefined && activeRecord.blitzDelta !== 0)) && (
              <span
                className={
                  (activeRecord.blitzDelta ?? 0) > 0
                    ? 'text-emerald-300 font-bold'
                    : (activeRecord.blitzDelta ?? 0) < 0
                    ? 'text-rose-400 font-bold'
                    : 'text-[#64748B]'
                }
              >
                {(activeRecord.blitzDelta ?? 0) > 0
                  ? `+${activeRecord.blitzDelta}`
                  : activeRecord.blitzDelta ?? 0}
              </span>
            )}
          </button>
        </div>

        {activeRecord.notes && (
          <div className="text-xs text-[#CBD5E1] truncate max-w-md font-sans">
            Note : {activeRecord.notes}
          </div>
        )}
      </div>

      {/* Graphique SVG usiné avec scrub pointeur/doigt */}
      <div className="relative w-full overflow-x-auto bg-[#0D1015] border border-[#222A36] rounded-xl p-2 sm:p-3">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto min-w-[560px] select-none touch-pan-y"
          onMouseLeave={() => setHoveredIndex(null)}
          onPointerMove={(e) => {
            if (e.pointerType === 'touch') return;
            handlePointerScrub(e.clientX);
          }}
          onPointerDown={(e) => handlePointerScrub(e.clientX)}
        >
          <defs>
            <linearGradient id="standardAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10B981" stopOpacity="0.26" />
              <stop offset="85%" stopColor="#10B981" stopOpacity="0.03" />
              <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="rapidAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#E5A93C" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#E5A93C" stopOpacity="0" />
            </linearGradient>
          </defs>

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
                  strokeDasharray="3 4"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 12}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-[#64748B] font-mono text-[11px] font-medium"
                >
                  {lvl}
                </text>
              </g>
            );
          })}

          {targetElo >= minElo && targetElo <= maxElo && (
            <g>
              <line
                x1={padLeft}
                y1={getY(targetElo)}
                x2={width - padRight}
                y2={getY(targetElo)}
                stroke="#E5A93C"
                strokeDasharray="6 4"
                strokeWidth="1.25"
                opacity="0.7"
              />
              <text
                x={width - padRight - 4}
                y={getY(targetElo) - 7}
                textAnchor="end"
                className="fill-[#E5A93C] font-mono text-[11px] font-semibold"
              >
                Objectif {targetElo}
              </text>
            </g>
          )}

          {visibleCadences.blitz && (
            <path
              d={buildSmoothPath(blitzPoints)}
              fill="none"
              stroke="#38BDF8"
              strokeWidth="2"
              strokeDasharray="5 4"
              strokeLinecap="round"
            />
          )}

          {visibleCadences.rapid && (
            <>
              <path d={buildAreaFromPoints(rapidPoints)} fill="url(#rapidAreaGrad)" />
              <path
                d={buildSmoothPath(rapidPoints)}
                fill="none"
                stroke="#E5A93C"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            </>
          )}

          {visibleCadences.standard && (
            <>
              <path d={buildAreaFromPoints(stdPoints)} fill="url(#standardAreaGrad)" />
              <path
                d={buildSmoothPath(stdPoints)}
                fill="none"
                stroke="#10B981"
                strokeWidth="3"
                strokeLinecap="round"
              />
            </>
          )}

          {hoveredIndex !== null && (
            <line
              x1={getX(hoveredIndex)}
              y1={padTop}
              x2={getX(hoveredIndex)}
              y2={padTop + plotH}
              stroke="#E5A93C"
              strokeOpacity="0.55"
              strokeWidth="1.25"
              strokeDasharray="3 3"
            />
          )}

          {sorted.map((r, i) => {
            const x = getX(i);
            const isHovered = hoveredIndex === i;
            const showLabel =
              sorted.length <= 14 || i === 0 || i === sorted.length - 1 || i % 2 === 0;

            return (
              <g key={r.id || r.period}>
                {showLabel && (
                  <text
                    x={x}
                    y={height - 12}
                    textAnchor="middle"
                    className={`font-mono text-[11px] ${
                      isHovered
                        ? 'fill-[#E5A93C] font-bold'
                        : 'fill-[#64748B] font-medium'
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
                    className="fill-sky-400 stroke-[#0D1015] stroke-2"
                  />
                )}

                {visibleCadences.rapid && (
                  <circle
                    cx={x}
                    cy={getY(r.rapidElo)}
                    r={isHovered ? 5.5 : 3.5}
                    className="fill-[#E5A93C] stroke-[#0D1015] stroke-2"
                  />
                )}

                {visibleCadences.standard && (
                  <circle
                    cx={x}
                    cy={getY(r.standardElo)}
                    r={isHovered ? 6.5 : 4.25}
                    className="fill-emerald-400 stroke-[#0D1015] stroke-2"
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
