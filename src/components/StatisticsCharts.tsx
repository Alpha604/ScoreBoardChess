import React, { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  BookOpen,
  Layers,
  Target,
} from 'lucide-react';
import {
  FideGame,
  MonthlyRatingRecord,
  TimeControlCategory,
} from '../types/fide';
import {
  computeEcoFamilyBreakdown,
  computeOpponentRatingBrackets,
  computeRoundEndurance,
  computeTerminationBreakdown,
  formatPeriodLabel,
} from '../utils/fideMath';

/* ============================================================================
 * 1. VARIATIONS MENSUELLES (+/-) EN BARRES BIDIRECTIONNELLES
 * ============================================================================ */
interface MonthlyDeltaBarChartProps {
  records: MonthlyRatingRecord[];
  selectedCadence?: 'all' | TimeControlCategory;
  onSelectPeriod?: (period: string) => void;
}

export const MonthlyDeltaBarChart: React.FC<MonthlyDeltaBarChartProps> = ({
  records,
  selectedCadence = 'all',
  onSelectPeriod,
}) => {
  const [cadence, setCadence] = useState<TimeControlCategory>(
    selectedCadence === 'all' ? 'Standard' : selectedCadence
  );
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const activeCadence = selectedCadence === 'all' ? cadence : selectedCadence;

  const bars = useMemo(() => {
    const sorted = [...records].sort((a, b) => a.period.localeCompare(b.period));
    return sorted.slice(-16).map((r) => {
      const delta =
        activeCadence === 'Standard'
          ? r.standardDelta || 0
          : activeCadence === 'Rapid'
          ? r.rapidDelta || 0
          : r.blitzDelta || 0;
      const gamesCount =
        activeCadence === 'Standard'
          ? r.standardGamesCount || 0
          : activeCadence === 'Rapid'
          ? r.rapidGamesCount || 0
          : r.blitzGamesCount || 0;
      const elo =
        activeCadence === 'Standard'
          ? r.standardElo
          : activeCadence === 'Rapid'
          ? r.rapidElo
          : r.blitzElo;
      return {
        period: r.period,
        delta: Math.round(delta * 10) / 10,
        gamesCount,
        elo,
      };
    });
  }, [records, activeCadence]);

  const maxAbs = Math.max(
    15,
    ...bars.map((b) => Math.abs(b.delta))
  );

  const totalNet =
    Math.round(bars.reduce((acc, b) => acc + b.delta, 0) * 10) / 10;
  const positiveMonths = bars.filter((b) => b.delta > 0).length;
  const negativeMonths = bars.filter((b) => b.delta < 0).length;

  const width = 680;
  const height = 220;
  const padL = 44;
  const padR = 16;
  const padT = 22;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const zeroY = padT + plotH / 2;
  const halfH = plotH / 2;

  const activeBar = hoveredIdx !== null ? bars[hoveredIdx] : bars[bars.length - 1];

  return (
    <div className="ind-panel rounded-xl overflow-hidden flex flex-col">
      <div className="px-4 py-3 ind-panel-header flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-sm font-bold text-[#F1F5F9] flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-emerald-400" />
            <span>Variations mensuelles Elo (+/-)</span>
          </h3>
          <p className="text-[11px] text-[#94A3B8] mt-0.5 font-mono tabular-nums">
            Cumul fenêtre :{' '}
            <strong className={totalNet >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
              {totalNet >= 0 ? `+${totalNet}` : totalNet} pts
            </strong>{' '}
            · +{positiveMonths} mois verts · -{negativeMonths} mois rouges
          </p>
        </div>

        {selectedCadence === 'all' && (
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#07090C] border border-[#222A36] font-mono text-[11px]">
            {(['Standard', 'Rapid', 'Blitz'] as TimeControlCategory[]).map((tc) => (
              <button
                key={tc}
                type="button"
                onClick={() => setCadence(tc)}
                className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                  activeCadence === tc
                    ? tc === 'Standard'
                      ? 'bg-emerald-500 text-[#05120D]'
                      : tc === 'Rapid'
                      ? 'bg-[#E5A93C] text-[#07090C]'
                      : 'bg-sky-400 text-[#051018]'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                {tc === 'Standard' ? 'Classique' : tc === 'Rapid' ? 'Rapide' : 'Blitz'}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="p-4 space-y-3">
        {bars.length === 0 ? (
          <div className="h-44 flex items-center justify-center text-xs text-[#64748B] border border-dashed border-[#222A36] rounded-lg">
            Aucune donnée mensuelle disponible.
          </div>
        ) : (
          <>
            {activeBar && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums bg-[#0D1015] border border-[#222A36] rounded-lg px-3 py-2">
                <span className="text-[#F1F5F9] font-semibold">
                  {formatPeriodLabel(activeBar.period)}
                </span>
                <div className="flex items-center gap-3">
                  <span className="text-[#94A3B8]">
                    Elo <strong className="text-[#F1F5F9]">{activeBar.elo}</strong>
                  </span>
                  <span className="text-[#334155]">·</span>
                  <span className="text-[#94A3B8]">
                    {activeBar.gamesCount} partie{activeBar.gamesCount > 1 ? 's' : ''}
                  </span>
                  <span className="text-[#334155]">·</span>
                  <span
                    className={`font-bold ${
                      activeBar.delta > 0
                        ? 'text-emerald-400'
                        : activeBar.delta < 0
                        ? 'text-rose-400'
                        : 'text-[#94A3B8]'
                    }`}
                  >
                    {activeBar.delta > 0 ? `+${activeBar.delta}` : activeBar.delta} pts
                  </span>
                </div>
              </div>
            )}

            <div className="overflow-x-auto bg-[#0D1015] border border-[#222A36] rounded-lg p-2">
              <svg
                viewBox={`0 0 ${width} ${height}`}
                className="w-full h-auto min-w-[440px] select-none"
                onMouseLeave={() => setHoveredIdx(null)}
              >
                {/* Lignes de référence +max / 0 / -max */}
                <line
                  x1={padL}
                  y1={padT}
                  x2={width - padR}
                  y2={padT}
                  stroke="#1E2532"
                  strokeDasharray="3 4"
                />
                <text
                  x={padL - 8}
                  y={padT + 4}
                  textAnchor="end"
                  className="fill-[#64748B] font-mono text-[10px]"
                >
                  +{Math.round(maxAbs)}
                </text>

                <line
                  x1={padL}
                  y1={zeroY}
                  x2={width - padR}
                  y2={zeroY}
                  stroke="#334155"
                  strokeWidth="1.2"
                />
                <text
                  x={padL - 8}
                  y={zeroY + 4}
                  textAnchor="end"
                  className="fill-[#94A3B8] font-mono text-[10px] font-bold"
                >
                  0
                </text>

                <line
                  x1={padL}
                  y1={padT + plotH}
                  x2={width - padR}
                  y2={padT + plotH}
                  stroke="#1E2532"
                  strokeDasharray="3 4"
                />
                <text
                  x={padL - 8}
                  y={padT + plotH + 4}
                  textAnchor="end"
                  className="fill-[#64748B] font-mono text-[10px]"
                >
                  -{Math.round(maxAbs)}
                </text>

                {bars.map((b, i) => {
                  const slotW = plotW / Math.max(1, bars.length);
                  const barW = Math.min(30, Math.max(10, slotW * 0.58));
                  const cx = padL + slotW * i + slotW / 2;
                  const magH = Math.max(b.delta === 0 ? 2 : 4, (Math.abs(b.delta) / maxAbs) * (halfH - 8));
                  const barY = b.delta >= 0 ? zeroY - magH : zeroY;
                  const isHovered = hoveredIdx === i;
                  const fill =
                    b.delta > 0
                      ? isHovered
                        ? '#34D399'
                        : '#10B981'
                      : b.delta < 0
                      ? isHovered
                        ? '#FB7185'
                        : '#EF4444'
                      : '#334155';

                  return (
                    <g
                      key={b.period}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredIdx(i)}
                      onClick={() => onSelectPeriod && onSelectPeriod(b.period)}
                    >
                      <rect
                        x={cx - barW / 2}
                        y={barY}
                        width={barW}
                        height={magH}
                        rx={3}
                        fill={fill}
                      />
                      {b.delta !== 0 && (bars.length <= 12 || isHovered) && (
                        <text
                          x={cx}
                          y={b.delta >= 0 ? barY - 5 : barY + magH + 11}
                          textAnchor="middle"
                          className={`font-mono text-[10px] font-bold ${
                            b.delta >= 0 ? 'fill-emerald-300' : 'fill-rose-300'
                          }`}
                        >
                          {b.delta > 0 ? `+${b.delta}` : b.delta}
                        </text>
                      )}
                      {(bars.length <= 10 || i % 2 === 0 || i === bars.length - 1 || isHovered) && (
                        <text
                          x={cx}
                          y={height - 10}
                          textAnchor="middle"
                          className={`font-mono text-[10px] ${
                            isHovered ? 'fill-[#E5A93C] font-bold' : 'fill-[#64748B]'
                          }`}
                        >
                          {b.period.slice(2)}
                        </text>
                      )}
                      <rect
                        x={padL + slotW * i}
                        y={padT}
                        width={slotW}
                        height={plotH}
                        fill="transparent"
                      />
                    </g>
                  );
                })}
              </svg>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
 * 2. PERFORMANCE PAR TRANCHE ELO DES ADVERSAIRES
 * ============================================================================ */
export const OpponentBracketChart: React.FC<{ games: FideGame[] }> = ({ games }) => {
  const brackets = useMemo(() => computeOpponentRatingBrackets(games), [games]);
  const ratedCount = brackets.reduce((acc, b) => acc + b.games, 0);

  return (
    <div className="ind-panel rounded-xl overflow-hidden flex flex-col">
      <div className="px-4 py-3 ind-panel-header flex items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-sm font-bold text-[#F1F5F9] flex items-center gap-2">
            <Target className="w-4 h-4 text-[#E5A93C]" />
            <span>Performance par tranche Elo adverse</span>
          </h3>
          <p className="text-[11px] text-[#94A3B8] mt-0.5 font-mono tabular-nums">
            {ratedCount} partie{ratedCount > 1 ? 's' : ''} contre adversaires classés
          </p>
        </div>
      </div>

      <div className="p-4 space-y-3">
        {ratedCount === 0 ? (
          <div className="h-44 flex items-center justify-center text-xs text-[#64748B] border border-dashed border-[#222A36] rounded-lg">
            Enregistrez des parties contre des adversaires classés pour afficher cette matrice.
          </div>
        ) : (
          <div className="space-y-2.5">
            {brackets.map((b) => {
              const total = Math.max(1, b.games);
              const wPct = (b.wins / total) * 100;
              const dPct = (b.draws / total) * 100;
              const lPct = (b.losses / total) * 100;

              return (
                <div
                  key={b.key}
                  className="p-2.5 rounded-lg bg-[#0D1015] border border-[#222A36] space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
                    <div className="flex items-center gap-2.5">
                      <span className="font-bold text-[#F1F5F9] w-20">{b.label}</span>
                      <span className="text-[#94A3B8]">
                        {b.games} p. · {b.wins}V / {b.draws}N / {b.losses}D
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-[#CBD5E1]">
                        Score <strong className="text-[#F1F5F9]">{b.scorePct}%</strong>
                      </span>
                      <span className="text-[#334155]">·</span>
                      <span className="text-[#E5A93C]">
                        Perf <strong>{b.performance || '—'}</strong>
                      </span>
                      <span className="text-[#334155]">·</span>
                      <span
                        className={`font-bold ${
                          b.netElo >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {b.netElo >= 0 ? `+${b.netElo}` : b.netElo}
                      </span>
                    </div>
                  </div>

                  <div className="h-2 rounded-sm bg-[#181D27] overflow-hidden flex">
                    {b.games > 0 ? (
                      <>
                        {b.wins > 0 && (
                          <div
                            style={{ width: `${wPct}%` }}
                            className="bg-emerald-500 h-full"
                          />
                        )}
                        {b.draws > 0 && (
                          <div
                            style={{ width: `${dPct}%` }}
                            className="bg-[#E5A93C] h-full"
                          />
                        )}
                        {b.losses > 0 && (
                          <div
                            style={{ width: `${lPct}%` }}
                            className="bg-rose-500 h-full"
                          />
                        )}
                      </>
                    ) : (
                      <div className="w-full h-full bg-[#181D27]" />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
 * 3. RÉPARTITION RÉSULTATS (DONUT V/N/D), BLANCS VS NOIRS & TERMINAISONS
 * ============================================================================ */
export const ResultAndTerminationCharts: React.FC<{ games: FideGame[] }> = ({
  games,
}) => {
  const stats = useMemo(() => {
    const total = games.length;
    const wins = games.filter((g) => g.playerScore === 1).length;
    const draws = games.filter((g) => g.playerScore === 0.5).length;
    const losses = games.filter((g) => g.playerScore === 0).length;

    const whiteGames = games.filter((g) => g.playerColor === 'White');
    const blackGames = games.filter((g) => g.playerColor === 'Black');

    const wScore = whiteGames.reduce((acc, g) => acc + g.playerScore, 0);
    const bScore = blackGames.reduce((acc, g) => acc + g.playerScore, 0);

    const wNet =
      Math.round(whiteGames.reduce((acc, g) => acc + g.eloChange, 0) * 10) / 10;
    const bNet =
      Math.round(blackGames.reduce((acc, g) => acc + g.eloChange, 0) * 10) / 10;

    const withMoves = games.filter((g) => (g.movesCount || 0) > 0);
    const avgMoves =
      withMoves.length > 0
        ? Math.round(
            withMoves.reduce((acc, g) => acc + g.movesCount, 0) / withMoves.length
          )
        : 0;
    const maxMoves =
      withMoves.length > 0 ? Math.max(...withMoves.map((g) => g.movesCount)) : 0;

    return {
      total,
      wins,
      draws,
      losses,
      winPct: total > 0 ? Math.round((wins / total) * 100) : 0,
      drawPct: total > 0 ? Math.round((draws / total) * 100) : 0,
      lossPct: total > 0 ? Math.round((losses / total) * 100) : 0,
      scorePct:
        total > 0
          ? Math.round(((wins + draws * 0.5) / total) * 100)
          : 0,
      whiteCount: whiteGames.length,
      whitePct:
        whiteGames.length > 0 ? Math.round((wScore / whiteGames.length) * 100) : 0,
      wNet,
      blackCount: blackGames.length,
      blackPct:
        blackGames.length > 0 ? Math.round((bScore / blackGames.length) * 100) : 0,
      bNet,
      avgMoves,
      maxMoves,
      terminations: computeTerminationBreakdown(games),
    };
  }, [games]);

  // SVG Donut Geometry
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const winLen = stats.total > 0 ? (stats.wins / stats.total) * circumference : 0;
  const drawLen = stats.total > 0 ? (stats.draws / stats.total) * circumference : 0;
  const lossLen = stats.total > 0 ? (stats.losses / stats.total) * circumference : 0;

  return (
    <div className="ind-panel rounded-xl overflow-hidden flex flex-col">
      <div className="px-4 py-3 ind-panel-header flex items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-sm font-bold text-[#F1F5F9] flex items-center gap-2">
            <Layers className="w-4 h-4 text-sky-400" />
            <span>Issue des parties, couleurs &amp; terminaisons</span>
          </h3>
          <p className="text-[11px] text-[#94A3B8] mt-0.5 font-mono tabular-nums">
            Longueur moy. : {stats.avgMoves || '—'} coups · Max : {stats.maxMoves || '—'} coups
          </p>
        </div>
      </div>

      <div className="p-4 grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
        {/* Donut V/N/D */}
        <div className="md:col-span-5 flex items-center gap-4 p-3 rounded-lg bg-[#0D1015] border border-[#222A36]">
          <div className="relative w-28 h-28 shrink-0">
            <svg viewBox="0 0 128 128" className="w-full h-full -rotate-90">
              <circle
                cx="64"
                cy="64"
                r={radius}
                fill="none"
                stroke="#1E2532"
                strokeWidth="14"
              />
              {stats.wins > 0 && (
                <circle
                  cx="64"
                  cy="64"
                  r={radius}
                  fill="none"
                  stroke="#10B981"
                  strokeWidth="14"
                  strokeDasharray={`${winLen} ${circumference}`}
                  strokeDashoffset={0}
                />
              )}
              {stats.draws > 0 && (
                <circle
                  cx="64"
                  cy="64"
                  r={radius}
                  fill="none"
                  stroke="#E5A93C"
                  strokeWidth="14"
                  strokeDasharray={`${drawLen} ${circumference}`}
                  strokeDashoffset={-winLen}
                />
              )}
              {stats.losses > 0 && (
                <circle
                  cx="64"
                  cy="64"
                  r={radius}
                  fill="none"
                  stroke="#EF4444"
                  strokeWidth="14"
                  strokeDasharray={`${lossLen} ${circumference}`}
                  strokeDashoffset={-(winLen + drawLen)}
                />
              )}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center font-mono tabular-nums">
              <span className="text-lg font-bold text-[#F1F5F9]">
                {stats.scorePct}%
              </span>
              <span className="text-[10px] text-[#94A3B8]">Score</span>
            </div>
          </div>

          <div className="space-y-1.5 text-xs font-mono tabular-nums flex-1">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-emerald-400">
                <span className="w-2 h-2 rounded-xs bg-emerald-500" />
                Victoires
              </span>
              <strong className="text-[#F1F5F9]">
                {stats.wins} ({stats.winPct}%)
              </strong>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[#E5A93C]">
                <span className="w-2 h-2 rounded-xs bg-[#E5A93C]" />
                Nulles
              </span>
              <strong className="text-[#F1F5F9]">
                {stats.draws} ({stats.drawPct}%)
              </strong>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-rose-400">
                <span className="w-2 h-2 rounded-xs bg-rose-500" />
                Défaites
              </span>
              <strong className="text-[#F1F5F9]">
                {stats.losses} ({stats.lossPct}%)
              </strong>
            </div>
          </div>
        </div>

        {/* Blancs vs Noirs + Terminaisons */}
        <div className="md:col-span-7 space-y-3">
          {/* Blancs vs Noirs */}
          <div className="grid grid-cols-2 gap-2.5 text-xs font-mono tabular-nums">
            <div className="p-2.5 rounded-lg bg-[#0D1015] border border-[#222A36] space-y-1">
              <div className="flex items-center justify-between text-[#CBD5E1]">
                <span className="font-sans font-semibold flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#F1F5F9] border border-[#475569]" />
                  Blancs ({stats.whiteCount})
                </span>
                <span className="font-bold text-[#F1F5F9]">{stats.whitePct}%</span>
              </div>
              <div className="h-1.5 rounded-sm bg-[#181D27] overflow-hidden">
                <div
                  style={{ width: `${stats.whitePct}%` }}
                  className="h-full bg-[#F1F5F9]"
                />
              </div>
              <div
                className={`text-[11px] font-bold ${
                  stats.wNet >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {stats.wNet >= 0 ? `+${stats.wNet}` : stats.wNet} pts Elo
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-[#0D1015] border border-[#222A36] space-y-1">
              <div className="flex items-center justify-between text-[#CBD5E1]">
                <span className="font-sans font-semibold flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#1E293B] border border-[#64748B]" />
                  Noirs ({stats.blackCount})
                </span>
                <span className="font-bold text-[#E5A93C]">{stats.blackPct}%</span>
              </div>
              <div className="h-1.5 rounded-sm bg-[#181D27] overflow-hidden">
                <div
                  style={{ width: `${stats.blackPct}%` }}
                  className="h-full bg-[#E5A93C]"
                />
              </div>
              <div
                className={`text-[11px] font-bold ${
                  stats.bNet >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {stats.bNet >= 0 ? `+${stats.bNet}` : stats.bNet} pts Elo
              </div>
            </div>
          </div>

          {/* Motifs de fin */}
          <div className="p-2.5 rounded-lg bg-[#0D1015] border border-[#222A36] space-y-1.5">
            {stats.terminations.length === 0 ? (
              <div className="text-xs text-[#64748B] text-center py-2">
                Aucune terminaison enregistrée.
              </div>
            ) : (
              stats.terminations.slice(0, 5).map((t) => (
                <div key={t.termination} className="space-y-0.5 text-[11px] font-mono tabular-nums">
                  <div className="flex items-center justify-between text-[#CBD5E1]">
                    <span className="font-sans font-medium text-[#F1F5F9]">
                      {t.labelFr}
                    </span>
                    <span>
                      {t.total} ({t.pct}%) ·{' '}
                      <span className="text-emerald-400">{t.wins}V</span>{' '}
                      <span className="text-[#E5A93C]">{t.draws}N</span>{' '}
                      <span className="text-rose-400">{t.losses}D</span>
                    </span>
                  </div>
                  <div className="h-1.5 rounded-sm bg-[#181D27] overflow-hidden flex">
                    <div
                      style={{ width: `${t.pct}%` }}
                      className="h-full bg-sky-400/80"
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 4. ENDURANCE PAR RONDE DE TOURNOI (R1 -> R9+)
 * ============================================================================ */
export const RoundEnduranceChart: React.FC<{ games: FideGame[] }> = ({ games }) => {
  const rounds = useMemo(() => computeRoundEndurance(games), [games]);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const width = 580;
  const height = 205;
  const padL = 42;
  const padR = 18;
  const padT = 22;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const activeRound =
    hoveredIdx !== null && rounds[hoveredIdx]
      ? rounds[hoveredIdx]
      : rounds[rounds.length - 1];

  return (
    <div className="ind-panel rounded-xl overflow-hidden flex flex-col">
      <div className="px-4 py-3 ind-panel-header flex items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-sm font-bold text-[#F1F5F9] flex items-center gap-2">
            <Activity className="w-4 h-4 text-emerald-400" />
            <span>Endurance par ronde (R1 → R9+)</span>
          </h3>
          <p className="text-[11px] text-[#94A3B8] mt-0.5 font-mono tabular-nums">
            Score % et variation Elo par numéro de ronde en tournoi
          </p>
        </div>
      </div>

      <div className="p-4 space-y-3">
        {rounds.length === 0 ? (
          <div className="h-44 flex items-center justify-center text-xs text-[#64748B] border border-dashed border-[#222A36] rounded-lg">
            Aucune ronde enregistrée pour le moment.
          </div>
        ) : (
          <>
            {activeRound && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums bg-[#0D1015] border border-[#222A36] rounded-lg px-3 py-2">
                <span className="font-bold text-[#F1F5F9]">
                  Ronde {activeRound.label}
                </span>
                <div className="flex items-center gap-3">
                  <span className="text-[#94A3B8]">
                    {activeRound.games} partie{activeRound.games > 1 ? 's' : ''}
                  </span>
                  <span className="text-[#334155]">·</span>
                  <span className="text-[#E5A93C] font-bold">
                    {activeRound.scorePct}% score
                  </span>
                  <span className="text-[#334155]">·</span>
                  <span
                    className={`font-bold ${
                      activeRound.netElo >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {activeRound.netElo >= 0
                      ? `+${activeRound.netElo}`
                      : activeRound.netElo}{' '}
                    pts
                  </span>
                </div>
              </div>
            )}

            <div className="overflow-x-auto bg-[#0D1015] border border-[#222A36] rounded-lg p-2">
              <svg
                viewBox={`0 0 ${width} ${height}`}
                className="w-full h-auto min-w-[400px] select-none"
                onMouseLeave={() => setHoveredIdx(null)}
              >
                {[0, 25, 50, 75, 100].map((pct) => {
                  const y = padT + plotH - (pct / 100) * plotH;
                  return (
                    <g key={pct}>
                      <line
                        x1={padL}
                        y1={y}
                        x2={width - padR}
                        y2={y}
                        stroke={pct === 50 ? '#334155' : '#1E2532'}
                        strokeDasharray={pct === 50 ? '4 3' : '2 4'}
                      />
                      <text
                        x={padL - 8}
                        y={y + 4}
                        textAnchor="end"
                        className="fill-[#64748B] font-mono text-[10px]"
                      >
                        {pct}%
                      </text>
                    </g>
                  );
                })}

                {/* Ligne de tendance Score % */}
                {rounds.length > 1 && (
                  <polyline
                    fill="none"
                    stroke="#E5A93C"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={rounds
                      .map((r, i) => {
                        const slotW = plotW / rounds.length;
                        const cx = padL + slotW * i + slotW / 2;
                        const cy = padT + plotH - (r.scorePct / 100) * plotH;
                        return `${cx.toFixed(1)},${cy.toFixed(1)}`;
                      })
                      .join(' ')}
                  />
                )}

                {rounds.map((r, i) => {
                  const slotW = plotW / Math.max(1, rounds.length);
                  const barW = Math.min(34, Math.max(14, slotW * 0.52));
                  const cx = padL + slotW * i + slotW / 2;
                  const barH = Math.max(3, (r.scorePct / 100) * plotH);
                  const barY = padT + plotH - barH;
                  const isHovered = hoveredIdx === i;

                  return (
                    <g
                      key={r.roundNum}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredIdx(i)}
                    >
                      <rect
                        x={cx - barW / 2}
                        y={barY}
                        width={barW}
                        height={barH}
                        rx={3}
                        fill={
                          r.scorePct >= 50
                            ? isHovered
                              ? 'rgba(16, 185, 129, 0.55)'
                              : 'rgba(16, 185, 129, 0.28)'
                            : isHovered
                            ? 'rgba(239, 68, 68, 0.5)'
                            : 'rgba(239, 68, 68, 0.26)'
                        }
                        stroke={r.scorePct >= 50 ? '#10B981' : '#EF4444'}
                        strokeWidth={isHovered ? 1.5 : 1}
                      />
                      <circle
                        cx={cx}
                        cy={barY}
                        r={isHovered ? 5 : 3.5}
                        className="fill-[#E5A93C] stroke-[#0D1015] stroke-2"
                      />
                      <text
                        x={cx}
                        y={height - 10}
                        textAnchor="middle"
                        className={`font-mono text-[10px] ${
                          isHovered ? 'fill-[#E5A93C] font-bold' : 'fill-[#94A3B8]'
                        }`}
                      >
                        {r.label}
                      </text>
                      <rect
                        x={padL + slotW * i}
                        y={padT}
                        width={slotW}
                        height={plotH}
                        fill="transparent"
                      />
                    </g>
                  );
                })}
              </svg>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
 * 5. MATRICE DES FAMILLES ECO (A, B, C, D, E)
 * ============================================================================ */
export const EcoFamilyMatrixChart: React.FC<{ games: FideGame[] }> = ({
  games,
}) => {
  const families = useMemo(() => computeEcoFamilyBreakdown(games), [games]);
  const maxGames = Math.max(1, ...families.map((f) => f.games));

  return (
    <div className="ind-panel rounded-xl overflow-hidden flex flex-col">
      <div className="px-4 py-3 ind-panel-header flex items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-sm font-bold text-[#F1F5F9] flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#E5A93C]" />
            <span>Répertoire par grande famille ECO (A → E)</span>
          </h3>
          <p className="text-[11px] text-[#94A3B8] mt-0.5 font-mono tabular-nums">
            Volume, taux de score, coups moyens et gain Elo net par secteur théorique
          </p>
        </div>
        <Award className="w-4 h-4 text-[#64748B] shrink-0" />
      </div>

      <div className="p-4 space-y-2.5">
        {games.length === 0 ? (
          <div className="h-44 flex items-center justify-center text-xs text-[#64748B] border border-dashed border-[#222A36] rounded-lg">
            Aucune partie enregistrée pour analyser les familles ECO.
          </div>
        ) : (
          families.map((f) => {
            const widthPct = Math.round((f.games / maxGames) * 100);
            return (
              <div
                key={f.family}
                className="p-2.5 rounded-lg bg-[#0D1015] border border-[#222A36] space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono font-bold text-[#E5A93C] w-6 shrink-0">
                      [{f.family}]
                    </span>
                    <span className="font-semibold text-[#F1F5F9] truncate">
                      {f.label}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 font-mono tabular-nums text-[11px] shrink-0">
                    <span className="text-[#94A3B8]">
                      <strong className="text-[#F1F5F9]">{f.games}</strong> p.
                    </span>
                    <span className="text-[#334155]">·</span>
                    <span className="text-[#CBD5E1]">
                      Score <strong className="text-[#F1F5F9]">{f.scorePct}%</strong>
                    </span>
                    {f.avgMoves > 0 && (
                      <>
                        <span className="text-[#334155]">·</span>
                        <span className="text-[#94A3B8]">{f.avgMoves} coups</span>
                      </>
                    )}
                    <span className="text-[#334155]">·</span>
                    <span
                      className={`font-bold ${
                        f.netElo >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {f.netElo >= 0 ? `+${f.netElo}` : f.netElo}
                    </span>
                  </div>
                </div>

                <div className="h-1.5 rounded-sm bg-[#181D27] overflow-hidden">
                  <div
                    style={{ width: `${f.games > 0 ? Math.max(4, widthPct) : 0}%` }}
                    className={`h-full ${
                      f.scorePct >= 55
                        ? 'bg-emerald-500'
                        : f.scorePct >= 45
                        ? 'bg-[#E5A93C]'
                        : 'bg-rose-500'
                    }`}
                  />
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
