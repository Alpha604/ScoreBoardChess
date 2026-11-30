import React, { useMemo, useRef, useState } from 'react';
import {
  Calculator,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Edit3,
  Eye,
  FileText,
  Flame,
  Plus,
  RotateCcw,
  ShieldCheck,
  Table2,
  Target,
  Trash2,
  TrendingUp,
  Trophy,
  UserCheck,
  X,
} from 'lucide-react';
import {
  FideGame,
  MonthlyRatingRecord,
  PlayerColor,
  PlayerProfile,
  TimeControlCategory,
  Tournament,
  TwoFactorAuthConfig,
} from '../types/fide';
import {
  calculateFideEloChange,
  calculateFideExpectedScore,
  calculateFidePerformanceRating,
  computeGameStreaks,
  estimateTargetEloProgress,
  formatPeriodLabel,
  getFidePublicationPeriodFromDate,
  getHighestRatedWin,
} from '../utils/fideMath';
import { formatPlayerNameDisplay } from '../utils/fideValidation';
import { exportGamesToCsv, exportGamesToPgnBundle } from '../utils/pgnParser';
import { EloEvolutionChart } from './EloEvolutionChart';
import { FederationFlag } from './FederationFlag';
import { IconButton } from './IconButton';
import {
  EcoFamilyMatrixChart,
  MonthlyDeltaBarChart,
  OpponentBracketChart,
  ResultAndTerminationCharts,
  RoundEnduranceChart,
} from './StatisticsCharts';
import { TwoFactorChallengeModal } from './TwoFactorChallengeModal';

function formatFideMatrixPeriod(period: string): string {
  const [year, month] = period.split('-');
  const shortMonths = [
    'Jan',
    'Fév',
    'Mar',
    'Avr',
    'Mai',
    'Juin',
    'Juil',
    'Août',
    'Sep',
    'Oct',
    'Nov',
    'Déc',
  ];
  const mIdx = parseInt(month, 10) - 1;
  if (year && mIdx >= 0 && mIdx < 12) {
    return `${year}-${shortMonths[mIdx]}`;
  }
  return period;
}

function isCadencePlayed(
  rec: MonthlyRatingRecord,
  cadence: TimeControlCategory
): boolean {
  if (cadence === 'Standard') {
    return typeof rec.standardPlayed === 'boolean'
      ? rec.standardPlayed
      : rec.standardGamesCount > 0 || rec.standardDelta !== 0;
  }
  if (cadence === 'Rapid') {
    return typeof rec.rapidPlayed === 'boolean'
      ? rec.rapidPlayed
      : (rec.rapidGamesCount ?? 0) > 0 || (rec.rapidDelta ?? 0) !== 0;
  }
  return typeof rec.blitzPlayed === 'boolean'
    ? rec.blitzPlayed
    : (rec.blitzGamesCount ?? 0) > 0 || (rec.blitzDelta ?? 0) !== 0;
}

function getCadenceDelta(
  rec: MonthlyRatingRecord,
  cadence: TimeControlCategory
): number {
  if (cadence === 'Standard') return Math.round((rec.standardDelta || 0) * 10) / 10;
  if (cadence === 'Rapid') return Math.round((rec.rapidDelta || 0) * 10) / 10;
  return Math.round((rec.blitzDelta || 0) * 10) / 10;
}

function getCadenceGamesCount(
  rec: MonthlyRatingRecord,
  cadence: TimeControlCategory
): number {
  if (cadence === 'Standard') return rec.standardGamesCount || 0;
  if (cadence === 'Rapid') return rec.rapidGamesCount || 0;
  return rec.blitzGamesCount || 0;
}

interface MonthlyDraft {
  id: string;
  period: string;
  standardElo: string;
  rapidElo: string;
  blitzElo: string;
  standardPlayed: boolean;
  standardDelta: string;
  standardGamesCount: string;
  rapidPlayed: boolean;
  rapidDelta: string;
  rapidGamesCount: string;
  blitzPlayed: boolean;
  blitzDelta: string;
  blitzGamesCount: string;
  fideRankNational: number;
  notes: string;
}

function recordToDraft(r: MonthlyRatingRecord): MonthlyDraft {
  return {
    id: r.id,
    period: r.period,
    standardElo: String(r.standardElo),
    rapidElo: String(r.rapidElo),
    blitzElo: String(r.blitzElo),
    standardPlayed: isCadencePlayed(r, 'Standard'),
    standardDelta: String(r.standardDelta ?? 0),
    standardGamesCount: String(r.standardGamesCount ?? 0),
    rapidPlayed: isCadencePlayed(r, 'Rapid'),
    rapidDelta: String(r.rapidDelta ?? 0),
    rapidGamesCount: String(r.rapidGamesCount ?? 0),
    blitzPlayed: isCadencePlayed(r, 'Blitz'),
    blitzDelta: String(r.blitzDelta ?? 0),
    blitzGamesCount: String(r.blitzGamesCount ?? 0),
    fideRankNational: r.fideRankNational || 0,
    notes: r.notes || '',
  };
}

function draftToRecordInput(
  d: MonthlyDraft
): Omit<MonthlyRatingRecord, 'id' | 'ownerId'> {
  const parseNum = (s: string, fallback = 0) => {
    const n = parseFloat(String(s).replace(',', '.').replace('+', ''));
    return Number.isFinite(n) ? n : fallback;
  };
  return {
    period: d.period,
    standardElo: Math.round(parseNum(d.standardElo, 1500)),
    rapidElo: Math.round(parseNum(d.rapidElo, 1500)),
    blitzElo: Math.round(parseNum(d.blitzElo, 1500)),
    standardPlayed: d.standardPlayed,
    standardDelta: d.standardPlayed
      ? Math.round(parseNum(d.standardDelta, 0) * 10) / 10
      : 0,
    standardGamesCount: d.standardPlayed
      ? Math.max(0, Math.round(parseNum(d.standardGamesCount, 0)))
      : 0,
    rapidPlayed: d.rapidPlayed,
    rapidDelta: d.rapidPlayed
      ? Math.round(parseNum(d.rapidDelta, 0) * 10) / 10
      : 0,
    rapidGamesCount: d.rapidPlayed
      ? Math.max(0, Math.round(parseNum(d.rapidGamesCount, 0)))
      : 0,
    blitzPlayed: d.blitzPlayed,
    blitzDelta: d.blitzPlayed
      ? Math.round(parseNum(d.blitzDelta, 0) * 10) / 10
      : 0,
    blitzGamesCount: d.blitzPlayed
      ? Math.max(0, Math.round(parseNum(d.blitzGamesCount, 0)))
      : 0,
    fideRankNational: d.fideRankNational || 0,
    notes: d.notes || '',
  };
}

interface MonthlyCadenceCell {
  cadence: TimeControlCategory;
  hasActivity: boolean;
  delta: number;
  isManualRecord: boolean;
  games: FideGame[];
  manualTournaments: Tournament[];
  recordFallback?: {
    gamesCount: number;
    delta: number;
    notes: string;
  };
}

interface PendingMonthlySaveAction {
  mode: 'add' | 'single' | 'bulk';
  title: string;
  subtitle: string;
  itemLabel: string;
  details: { label: string; value: string }[];
  updates: Array<{
    input: Omit<MonthlyRatingRecord, 'id' | 'ownerId'>;
    existingId?: string;
  }>;
}

interface StatisticsSectionProps {
  records: MonthlyRatingRecord[];
  games: FideGame[];
  tournaments?: Tournament[];
  profile: PlayerProfile;
  onSaveRatingRecord: (
    input: Omit<MonthlyRatingRecord, 'id' | 'ownerId'>,
    existingId?: string
  ) => Promise<void>;
  onSaveRatingRecordsBulk: (
    updates: Array<{
      input: Omit<MonthlyRatingRecord, 'id' | 'ownerId'>;
      existingId?: string;
    }>
  ) => Promise<void>;
  onDeleteRatingRecord: (id: string) => Promise<void>;
  onOpenProfileModal: () => void;
  twoFactorAuth?: TwoFactorAuthConfig;
  onUpdateTwoFactorAuth: (
    next: TwoFactorAuthConfig | undefined
  ) => Promise<void>;
}

export const StatisticsSection: React.FC<StatisticsSectionProps> = ({
  records,
  games,
  tournaments = [],
  profile,
  onSaveRatingRecord,
  onSaveRatingRecordsBulk,
  onDeleteRatingRecord,
  onOpenProfileModal,
  twoFactorAuth,
  onUpdateTwoFactorAuth,
}) => {
  const editorSectionRef = useRef<HTMLDivElement | null>(null);

  // Éditeur en ligne (par ligne ou tout le tableau)
  const [isBulkEditMode, setIsBulkEditMode] = useState(false);
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [draftsById, setDraftsById] = useState<Record<string, MonthlyDraft>>({});

  // Modale d'ajout d'un nouveau mois
  const [isAddMonthOpen, setIsAddMonthOpen] = useState(false);
  const [newMonthDraft, setNewMonthDraft] = useState<MonthlyDraft>(() => ({
    id: '',
    period: new Date().toISOString().slice(0, 7),
    standardElo: String(profile.standardElo),
    rapidElo: String(profile.rapidElo),
    blitzElo: String(profile.blitzElo),
    standardPlayed: true,
    standardDelta: '0',
    standardGamesCount: '0',
    rapidPlayed: false,
    rapidDelta: '0',
    rapidGamesCount: '0',
    blitzPlayed: false,
    blitzDelta: '0',
    blitzGamesCount: '0',
    fideRankNational: 0,
    notes: '',
  }));

  // Actions protégées par A2F Microsoft Authenticator
  const [pendingMonthlySave, setPendingMonthlySave] =
    useState<PendingMonthlySaveAction | null>(null);
  const [recordToDelete, setRecordToDelete] =
    useState<MonthlyRatingRecord | null>(null);

  // Simulateur Elo interactif
  const [simPlayerElo, setSimPlayerElo] = useState(profile.standardElo);
  const [simOppElo, setSimOppElo] = useState(1750);
  const [simKFactor, setSimKFactor] = useState<10 | 20 | 40>(profile.kFactor);

  // Filtres globaux analytiques
  const [filterCadence, setFilterCadence] = useState<'ALL' | TimeControlCategory>('ALL');
  const [filterColor, setFilterColor] = useState<'ALL' | PlayerColor>('ALL');
  const [filterWindow, setFilterWindow] = useState<'ALL' | '12M' | '6M'>('ALL');

  // Matrice des variations mensuelles (style FIDE)
  const [showAllMonthlyPeriods, setShowAllMonthlyPeriods] = useState(false);
  const [selectedVariationCell, setSelectedVariationCell] = useState<{
    period: string;
    cadence: TimeControlCategory;
  } | null>(null);

  const sortedRatings = useMemo(
    () => [...records].sort((a, b) => b.period.localeCompare(a.period)),
    [records]
  );

  const cutoffDateStr = useMemo(() => {
    if (filterWindow === 'ALL') return '';
    const d = new Date();
    d.setMonth(d.getMonth() - (filterWindow === '6M' ? 6 : 12));
    return d.toISOString().slice(0, 10);
  }, [filterWindow]);

  const filteredGames = useMemo(() => {
    return games.filter((g) => {
      if (filterCadence !== 'ALL' && g.timeControl !== filterCadence) return false;
      if (filterColor !== 'ALL' && g.playerColor !== filterColor) return false;
      if (cutoffDateStr && g.datePlayed < cutoffDateStr) return false;
      return true;
    });
  }, [games, filterCadence, filterColor, cutoffDateStr]);

  const filteredRecords = useMemo(() => {
    if (filterWindow === 'ALL') return records;
    const cutoffYm = cutoffDateStr.slice(0, 7);
    return records.filter((r) => r.period >= cutoffYm);
  }, [records, filterWindow, cutoffDateStr]);

  const telemetryKpis = useMemo(() => {
    const allStdElos = [
      profile.standardElo,
      ...records.map((r) => r.standardElo).filter((n) => n > 0),
    ];
    const peakStdElo = allStdElos.length > 0 ? Math.max(...allStdElos) : profile.standardElo;

    const latestRec = sortedRatings[0];
    const currentStdElo = latestRec ? latestRec.standardElo : profile.standardElo;
    const globalPerf = calculateFidePerformanceRating(filteredGames);
    const streaks = computeGameStreaks(filteredGames);
    const { bestWin } = getHighestRatedWin(filteredGames);

    const ratedGames = filteredGames.filter(
      (g) => !g.opponentEloUnknown && g.opponentElo > 0
    );
    const avgOppElo =
      ratedGames.length > 0
        ? Math.round(
            ratedGames.reduce((acc, g) => acc + g.opponentElo, 0) / ratedGames.length
          )
        : 0;
    const totalMoves = filteredGames.reduce((acc, g) => acc + (g.movesCount || 0), 0);

    const targetEst = estimateTargetEloProgress(
      currentStdElo,
      profile.targetElo,
      profile.kFactor
    );

    return {
      peakStdElo,
      currentStdElo,
      globalPerf,
      streaks,
      bestWin,
      avgOppElo,
      totalMoves,
      targetEst,
    };
  }, [filteredGames, records, sortedRatings, profile]);

  // Statistiques par cadence
  const cadenceStats = useMemo(() => {
    const computeFor = (tc: 'Standard' | 'Rapid' | 'Blitz', currentElo: number) => {
      const list = games.filter((g) => g.timeControl === tc);
      const count = list.length;
      const wins = list.filter((g) => g.playerScore === 1).length;
      const draws = list.filter((g) => g.playerScore === 0.5).length;
      const losses = list.filter((g) => g.playerScore === 0).length;
      const score = list.reduce((acc, g) => acc + g.playerScore, 0);
      const winRate = count > 0 ? Math.round((wins / count) * 100) : 0;
      const drawRate = count > 0 ? Math.round((draws / count) * 100) : 0;
      const lossRate = count > 0 ? Math.max(0, 100 - winRate - drawRate) : 0;

      const manualTourneysForTc = tournaments.filter(
        (t) =>
          t.timeControl === tc &&
          t.manualEloDelta !== undefined &&
          t.manualEloDelta !== null &&
          !Number.isNaN(Number(t.manualEloDelta))
      );
      const manualIds = new Set(manualTourneysForTc.map((t) => t.id));
      const gamesNet = list
        .filter((g) => !manualIds.has(g.tournamentId))
        .reduce((acc, g) => acc + g.eloChange, 0);
      const manualNet = manualTourneysForTc.reduce(
        (acc, t) => acc + Number(t.manualEloDelta),
        0
      );
      const netElo = Math.round((gamesNet + manualNet) * 10) / 10;

      const perf = calculateFidePerformanceRating(list);
      const avgOpp =
        count > 0
          ? Math.round(list.reduce((acc, g) => acc + g.opponentElo, 0) / count)
          : 0;
      return {
        tc,
        currentElo,
        count,
        wins,
        draws,
        losses,
        score,
        winRate,
        drawRate,
        lossRate,
        netElo,
        perf,
        avgOpp,
      };
    };

    const latestRecord = sortedRatings[0];

    return [
      {
        label: 'Classique (Standard)',
        accentText: 'text-emerald-400',
        eloColor: 'text-emerald-400',
        ...computeFor(
          'Standard',
          latestRecord ? latestRecord.standardElo : profile.standardElo
        ),
      },
      {
        label: 'Rapide',
        accentText: 'text-[#E5A93C]',
        eloColor: 'text-[#E5A93C]',
        ...computeFor(
          'Rapid',
          latestRecord ? latestRecord.rapidElo : profile.rapidElo
        ),
      },
      {
        label: 'Blitz',
        accentText: 'text-sky-400',
        eloColor: 'text-sky-400',
        ...computeFor(
          'Blitz',
          latestRecord ? latestRecord.blitzElo : profile.blitzElo
        ),
      },
    ];
  }, [games, tournaments, sortedRatings, profile]);

  // Tableau des variations d'Elo par mois et par cadence :
  // Un tournoi ou une partie joué(e) au mois M compte pour la mise à jour FIDE du mois suivant (M+1).
  const monthlyVariations = useMemo(() => {
    const periodSet = new Set<string>();
    const isValidPeriod = (p: string | undefined): p is string =>
      Boolean(p && /^\d{4}-\d{2}$/.test(p));

    const tournamentFidePeriodMap = new Map<string, string>();
    tournaments.forEach((t) => {
      const fidePeriod = getFidePublicationPeriodFromDate(
        t.endDate || t.startDate
      );
      if (isValidPeriod(fidePeriod)) {
        tournamentFidePeriodMap.set(t.id, fidePeriod);
      }
    });

    const getGameFidePeriod = (g: FideGame): string => {
      if (g.tournamentId && tournamentFidePeriodMap.has(g.tournamentId)) {
        return tournamentFidePeriodMap.get(g.tournamentId)!;
      }
      return getFidePublicationPeriodFromDate(g.datePlayed);
    };

    games.forEach((g) => {
      const p = getGameFidePeriod(g);
      if (isValidPeriod(p)) periodSet.add(p);
    });
    tournaments.forEach((t) => {
      const p = getFidePublicationPeriodFromDate(t.endDate || t.startDate);
      if (isValidPeriod(p)) periodSet.add(p);
    });
    records.forEach((r) => {
      if (isValidPeriod(r.period)) periodSet.add(r.period);
    });

    const periods = Array.from(periodSet).sort((a, b) => b.localeCompare(a));
    const recordsByPeriod = new Map<string, MonthlyRatingRecord>();
    records.forEach((r) => {
      if (isValidPeriod(r.period)) {
        recordsByPeriod.set(r.period, r);
      }
    });

    const manualTournamentIds = new Set(
      tournaments
        .filter(
          (t) =>
            t.manualEloDelta !== undefined &&
            t.manualEloDelta !== null &&
            !Number.isNaN(Number(t.manualEloDelta))
        )
        .map((t) => t.id)
    );

    const buildCell = (
      period: string,
      cadence: TimeControlCategory
    ): MonthlyCadenceCell => {
      const periodGames = games
        .filter(
          (g) => getGameFidePeriod(g) === period && g.timeControl === cadence
        )
        .sort((a, b) => b.datePlayed.localeCompare(a.datePlayed));

      const manualTourneys = tournaments.filter(
        (t) =>
          t.timeControl === cadence &&
          getFidePublicationPeriodFromDate(t.endDate || t.startDate) ===
            period &&
          t.manualEloDelta !== undefined &&
          t.manualEloDelta !== null &&
          !Number.isNaN(Number(t.manualEloDelta))
      );

      const rec = recordsByPeriod.get(period);

      // Si un relevé mensuel existe et que la cadence est marquée comme jouée manuellement,
      // l'écart provient à 100% des valeurs saisies par l'utilisateur, tout en rattachant
      // les parties & tournois du mois précédent à cette mise à jour FIDE.
      if (rec && isCadencePlayed(rec, cadence)) {
        const delta = getCadenceDelta(rec, cadence);
        const gamesCount = getCadenceGamesCount(rec, cadence);

        return {
          cadence,
          hasActivity: true,
          delta,
          isManualRecord: true,
          games: periodGames,
          manualTournaments: manualTourneys,
          recordFallback: {
            gamesCount,
            delta,
            notes: rec.notes || '',
          },
        };
      }

      // Tournois / parties joués le mois précédent (comptant pour cette liste FIDE)
      if (periodGames.length > 0 || manualTourneys.length > 0) {
        const gamesDelta = periodGames
          .filter((g) => !manualTournamentIds.has(g.tournamentId))
          .reduce((acc, g) => acc + g.eloChange, 0);
        const manualDelta = manualTourneys.reduce(
          (acc, t) => acc + Number(t.manualEloDelta),
          0
        );
        const totalDelta = Math.round((gamesDelta + manualDelta) * 10) / 10;

        return {
          cadence,
          hasActivity: true,
          delta: totalDelta,
          isManualRecord: false,
          games: periodGames,
          manualTournaments: manualTourneys,
        };
      }

      return {
        cadence,
        hasActivity: false,
        delta: 0,
        isManualRecord: Boolean(rec),
        games: [],
        manualTournaments: [],
      };
    };

    return periods.map((period) => ({
      period,
      label: formatFideMatrixPeriod(period),
      record: recordsByPeriod.get(period),
      Standard: buildCell(period, 'Standard'),
      Rapid: buildCell(period, 'Rapid'),
      Blitz: buildCell(period, 'Blitz'),
    }));
  }, [games, tournaments, records]);

  const activeVariationDetail = useMemo(() => {
    if (!selectedVariationCell) return null;
    const row = monthlyVariations.find(
      (r) => r.period === selectedVariationCell.period
    );
    if (!row) return null;
    return {
      period: row.period,
      periodLabel: row.label,
      record: row.record,
      cell: row[selectedVariationCell.cadence],
    };
  }, [selectedVariationCell, monthlyVariations]);

  // Statistiques par couleur (Blancs vs Noirs)
  const colorStats = useMemo(() => {
    const computeColor = (col: 'White' | 'Black') => {
      const list = filteredGames.filter((g) => g.playerColor === col);
      const count = list.length;
      const wins = list.filter((g) => g.playerScore === 1).length;
      const draws = list.filter((g) => g.playerScore === 0.5).length;
      const losses = list.filter((g) => g.playerScore === 0).length;
      const score = list.reduce((acc, g) => acc + g.playerScore, 0);
      const winRate = count > 0 ? Math.round((wins / count) * 100) : 0;
      const drawRate = count > 0 ? Math.round((draws / count) * 100) : 0;
      const lossRate = count > 0 ? Math.max(0, 100 - winRate - drawRate) : 0;
      const perf = calculateFidePerformanceRating(list);
      const netElo =
        Math.round(list.reduce((acc, g) => acc + g.eloChange, 0) * 10) / 10;
      return {
        count,
        wins,
        draws,
        losses,
        score,
        winRate,
        drawRate,
        lossRate,
        perf,
        netElo,
      };
    };
    return {
      white: computeColor('White'),
      black: computeColor('Black'),
    };
  }, [filteredGames]);

  // Statistiques par Ouverture
  const openingStats = useMemo(() => {
    const map = new Map<
      string,
      {
        eco: string;
        name: string;
        count: number;
        score: number;
        wins: number;
        draws: number;
        losses: number;
        netElo: number;
      }
    >();
    filteredGames.forEach((g) => {
      if (!g.openingName) return;
      const key = `${g.ecoCode || ''}__${g.openingName}`;
      const existing = map.get(key) || {
        eco: g.ecoCode || '—',
        name: g.openingName,
        count: 0,
        score: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        netElo: 0,
      };
      existing.count += 1;
      existing.score += g.playerScore;
      if (g.playerScore === 1) existing.wins += 1;
      else if (g.playerScore === 0.5) existing.draws += 1;
      else existing.losses += 1;
      existing.netElo = Math.round((existing.netElo + g.eloChange) * 10) / 10;
      map.set(key, existing);
    });
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [filteredGames]);

  // Helpers pour l'éditeur pratique des données du mois
  const startRowEdit = (r: MonthlyRatingRecord) => {
    setIsBulkEditMode(false);
    setEditingRowId(r.id);
    setDraftsById({ [r.id]: recordToDraft(r) });
  };

  const cancelRowEdit = () => {
    setEditingRowId(null);
    setDraftsById({});
  };

  const toggleBulkEditMode = () => {
    if (isBulkEditMode) {
      setIsBulkEditMode(false);
      setDraftsById({});
      return;
    }
    const nextDrafts: Record<string, MonthlyDraft> = {};
    sortedRatings.forEach((r) => {
      nextDrafts[r.id] = recordToDraft(r);
    });
    setEditingRowId(null);
    setDraftsById(nextDrafts);
    setIsBulkEditMode(true);
  };

  const updateRowDraft = (id: string, patch: Partial<MonthlyDraft>) => {
    setDraftsById((prev) => {
      const existing = prev[id];
      if (!existing) return prev;
      return {
        ...prev,
        [id]: { ...existing, ...patch },
      };
    });
  };

  const changedBulkRecords = useMemo(() => {
    if (!isBulkEditMode) return [];
    return sortedRatings.filter((r) => {
      const draft = draftsById[r.id];
      if (!draft) return false;
      const orig = recordToDraft(r);
      return JSON.stringify(orig) !== JSON.stringify(draft);
    });
  }, [isBulkEditMode, sortedRatings, draftsById]);

  const openAddMonthModal = (prefillPeriod?: string) => {
    const latest = sortedRatings[0];
    setNewMonthDraft({
      id: '',
      period: prefillPeriod || new Date().toISOString().slice(0, 7),
      standardElo: String(latest?.standardElo ?? profile.standardElo),
      rapidElo: String(latest?.rapidElo ?? profile.rapidElo),
      blitzElo: String(latest?.blitzElo ?? profile.blitzElo),
      standardPlayed: true,
      standardDelta: '0',
      standardGamesCount: '0',
      rapidPlayed: false,
      rapidDelta: '0',
      rapidGamesCount: '0',
      blitzPlayed: false,
      blitzDelta: '0',
      blitzGamesCount: '0',
      fideRankNational: latest?.fideRankNational ?? 0,
      notes: '',
    });
    setIsAddMonthOpen(true);
  };

  const jumpToEditMonth = (periodTarget: string) => {
    const existing = sortedRatings.find((r) => r.period === periodTarget);
    if (existing) {
      startRowEdit(existing);
      editorSectionRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    } else {
      openAddMonthModal(periodTarget);
    }
  };

  const requestSaveSingleRowWith2fa = (r: MonthlyRatingRecord) => {
    const draft = draftsById[r.id];
    if (!draft) return;
    const input = draftToRecordInput(draft);
    const fmt = (played: boolean | undefined, val: number | undefined) =>
      !played ? 'Aucune' : (val ?? 0) >= 0 ? `+${val ?? 0}` : String(val ?? 0);

    setPendingMonthlySave({
      mode: 'single',
      title: `Enregistrer les modifications de ${formatPeriodLabel(input.period)} ?`,
      subtitle:
        'La modification des Elos et écarts mensuels est protégée par Microsoft Authenticator (A2F).',
      itemLabel: formatPeriodLabel(input.period),
      details: [
        {
          label: 'Classique',
          value: `${input.standardElo} (${fmt(input.standardPlayed, input.standardDelta)})`,
        },
        {
          label: 'Rapide',
          value: `${input.rapidElo} (${fmt(input.rapidPlayed, input.rapidDelta)})`,
        },
        {
          label: 'Blitz',
          value: `${input.blitzElo} (${fmt(input.blitzPlayed, input.blitzDelta)})`,
        },
      ],
      updates: [{ input, existingId: r.id }],
    });
  };

  const requestBulkSaveWith2fa = () => {
    if (changedBulkRecords.length === 0) return;
    const updates = changedBulkRecords.map((r) => ({
      input: draftToRecordInput(draftsById[r.id]),
      existingId: r.id,
    }));

    setPendingMonthlySave({
      mode: 'bulk',
      title: `Enregistrer ${updates.length} mois modifié${
        updates.length > 1 ? 's' : ''
      } ?`,
      subtitle:
        'Toutes vos modifications d’Elos et d’écarts mensuels vont être sauvegardées après validation A2F.',
      itemLabel: updates
        .map((u) => formatFideMatrixPeriod(u.input.period))
        .join(' · '),
      details: updates.slice(0, 4).map((u) => ({
        label: formatFideMatrixPeriod(u.input.period),
        value: `Std ${u.input.standardElo} (${
          u.input.standardPlayed
            ? (u.input.standardDelta >= 0 ? '+' : '') + u.input.standardDelta
            : '—'
        }) · Rap ${u.input.rapidElo} · Blz ${u.input.blitzElo}`,
      })),
      updates,
    });
  };

  const handleSubmitNewMonthModal = (e: React.FormEvent) => {
    e.preventDefault();
    const input = draftToRecordInput(newMonthDraft);
    const fmt = (played: boolean | undefined, val: number | undefined) =>
      !played ? 'Aucune' : (val ?? 0) >= 0 ? `+${val ?? 0}` : String(val ?? 0);

    setPendingMonthlySave({
      mode: 'add',
      title: `Ajouter les données du mois (${formatPeriodLabel(input.period)}) ?`,
      subtitle:
        'L’ajout d’une nouvelle période mensuelle nécessite votre code Microsoft Authenticator (A2F).',
      itemLabel: formatPeriodLabel(input.period),
      details: [
        {
          label: 'Classique',
          value: `${input.standardElo} (${fmt(input.standardPlayed, input.standardDelta)})`,
        },
        {
          label: 'Rapide',
          value: `${input.rapidElo} (${fmt(input.rapidPlayed, input.rapidDelta)})`,
        },
        {
          label: 'Blitz',
          value: `${input.blitzElo} (${fmt(input.blitzPlayed, input.blitzDelta)})`,
        },
      ],
      updates: [{ input }],
    });
  };

  const simWinDelta = calculateFideEloChange(simPlayerElo, simOppElo, 1, simKFactor);
  const simDrawDelta = calculateFideEloChange(simPlayerElo, simOppElo, 0.5, simKFactor);
  const simLossDelta = calculateFideEloChange(simPlayerElo, simOppElo, 0, simKFactor);
  const simExpected = Math.round(calculateFideExpectedScore(simPlayerElo, simOppElo) * 100);

  return (
    <div className="space-y-6">
      {/* En-tête + exports + filtres globaux analytiques */}
      <div className="ind-panel rounded-xl overflow-hidden">
        <div className="px-5 py-4 ind-panel-header flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#F1F5F9]">
              Télémétrie &amp; Évolution Elo
            </h1>
            <p className="text-xs text-[#94A3B8] mt-1">
              Courbe mensuelle FIDE, performance par tranche adverse, endurance par ronde, matrice ECO et éditeur protégé A2F.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={filteredGames.length === 0}
              onClick={() =>
                exportGamesToCsv(
                  filteredGames,
                  `fide-stats-${new Date().toISOString().slice(0, 10)}.csv`
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#181D27] hover:bg-[#1E2532] border border-[#263040] text-xs font-semibold text-[#CBD5E1] hover:text-[#F1F5F9] disabled:opacity-40 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              disabled={filteredGames.length === 0}
              onClick={() =>
                exportGamesToPgnBundle(
                  filteredGames,
                  profile.displayName,
                  `fide-games-${new Date().toISOString().slice(0, 10)}.pgn`
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#181D27] hover:bg-[#1E2532] border border-[#263040] text-xs font-semibold text-[#CBD5E1] hover:text-[#F1F5F9] disabled:opacity-40 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-[#E5A93C]" />
              <span>PGN</span>
            </button>
            <IconButton
              label={`Modifier mes Elos actuels & Objectif (${profile.targetElo})`}
              variant="surface"
              size="md"
              tooltipPos="bottom"
              onClick={onOpenProfileModal}
            >
              <UserCheck className="w-4 h-4 text-emerald-400" />
            </IconButton>
          </div>
        </div>

        {/* Barre de filtres interactifs */}
        <div className="px-5 py-3 bg-[#0D1015] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            {/* Cadence */}
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#07090C] border border-[#222A36] font-mono">
              {(['ALL', 'Standard', 'Rapid', 'Blitz'] as const).map((tc) => (
                <button
                  key={tc}
                  type="button"
                  onClick={() => setFilterCadence(tc)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                    filterCadence === tc
                      ? 'bg-[#E5A93C] text-[#07090C]'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  {tc === 'ALL'
                    ? 'Toutes'
                    : tc === 'Standard'
                    ? 'Classique'
                    : tc === 'Rapid'
                    ? 'Rapide'
                    : 'Blitz'}
                </button>
              ))}
            </div>

            {/* Couleur */}
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#07090C] border border-[#222A36] font-mono">
              {(['ALL', 'White', 'Black'] as const).map((col) => (
                <button
                  key={col}
                  type="button"
                  onClick={() => setFilterColor(col)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                    filterColor === col
                      ? 'bg-[#181D27] text-[#F1F5F9] border border-[#334155]'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  {col === 'ALL'
                    ? '2 Couleurs'
                    : col === 'White'
                    ? 'Blancs'
                    : 'Noirs'}
                </button>
              ))}
            </div>

            {/* Période */}
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#07090C] border border-[#222A36] font-mono">
              {(['ALL', '12M', '6M'] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setFilterWindow(w)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                    filterWindow === w
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  {w === 'ALL' ? 'Tout' : w}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 font-mono tabular-nums text-[11px] text-[#94A3B8]">
            <span>
              Échantillon : <strong className="text-[#F1F5F9]">{filteredGames.length}</strong> / {games.length} parties
            </span>
            {(filterCadence !== 'ALL' || filterColor !== 'ALL' || filterWindow !== 'ALL') && (
              <button
                type="button"
                onClick={() => {
                  setFilterCadence('ALL');
                  setFilterColor('ALL');
                  setFilterWindow('ALL');
                }}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#181D27] border border-[#263040] text-[#E5A93C] hover:text-white cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 0. Ruban Télémétrie 6 KPIs */}
      <div className="ind-panel rounded-xl overflow-hidden grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 divide-y xl:divide-y-0 divide-x divide-[#222A36] font-mono tabular-nums">
        <div className="p-4">
          <div className="font-sans text-[11px] font-medium text-[#94A3B8]">
            Pic Elo Classique
          </div>
          <div className="text-xl font-bold text-emerald-400 mt-1">
            {telemetryKpis.peakStdElo}
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">
            Actuel {telemetryKpis.currentStdElo}
          </div>
        </div>

        <div className="p-4">
          <div className="font-sans text-[11px] font-medium text-[#94A3B8]">
            Perf. sélection
          </div>
          <div className="text-xl font-bold text-[#E5A93C] mt-1">
            {telemetryKpis.globalPerf || '—'}
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">
            Sur {filteredGames.length} partie{filteredGames.length > 1 ? 's' : ''}
          </div>
        </div>

        <div className="p-4">
          <div className="font-sans text-[11px] font-medium text-[#94A3B8] flex items-center gap-1">
            <Flame className="w-3.5 h-3.5 text-[#E5A93C]" />
            <span>Séries</span>
          </div>
          <div className="text-xl font-bold text-[#F1F5F9] mt-1">
            {telemetryKpis.streaks.bestWinStreak}V max
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">
            Invaincu max : {telemetryKpis.streaks.bestUnbeatenStreak}
          </div>
        </div>

        <div className="p-4">
          <div className="font-sans text-[11px] font-medium text-[#94A3B8]">
            Plus gros scalp
          </div>
          <div className="text-xl font-bold text-sky-400 mt-1">
            {telemetryKpis.bestWin ? telemetryKpis.bestWin.opponentElo : '—'}
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5 truncate font-sans">
            {telemetryKpis.bestWin
              ? `${formatPlayerNameDisplay(
                  telemetryKpis.bestWin.opponentName,
                  telemetryKpis.bestWin.opponentNameUncertain
                )}`
              : 'Aucune victoire classée'}
          </div>
        </div>

        <div className="p-4">
          <div className="font-sans text-[11px] font-medium text-[#94A3B8]">
            Elo moyen affronté
          </div>
          <div className="text-xl font-bold text-[#F1F5F9] mt-1">
            {telemetryKpis.avgOppElo || '—'}
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">
            {telemetryKpis.totalMoves} coups joués
          </div>
        </div>

        <div className="p-4">
          <div className="font-sans text-[11px] font-medium text-[#94A3B8] flex items-center gap-1">
            <Target className="w-3.5 h-3.5 text-emerald-400" />
            <span>Objectif {profile.targetElo}</span>
          </div>
          <div
            className={`text-xl font-bold mt-1 ${
              telemetryKpis.targetEst.reached ? 'text-emerald-400' : 'text-[#E5A93C]'
            }`}
          >
            {telemetryKpis.targetEst.reached
              ? 'Atteint'
              : `-${telemetryKpis.targetEst.gap} pts`}
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">
            {telemetryKpis.targetEst.reached
              ? 'Palier franchi'
              : `~${telemetryKpis.targetEst.estimatedGamesAtEqualElo}p (K=${profile.kFactor})`}
          </div>
        </div>
      </div>

      {/* 1. Classement et bilan dans chacune des 3 cadences (sans cartes imbriquées) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {cadenceStats.map((c) => (
          <div
            key={c.tc}
            className="ind-panel rounded-xl overflow-hidden flex flex-col justify-between"
          >
            <div className="p-5 flex items-start justify-between">
              <div>
                <div className={`text-xs font-medium ${c.accentText}`}>
                  {c.label}
                </div>
                <div className={`text-3xl font-mono tabular-nums font-bold mt-1.5 ${c.eloColor}`}>
                  {c.currentElo}{' '}
                  <span className="text-xs font-normal text-[#64748B]">Elo</span>
                </div>
              </div>
              <div className="text-right font-mono tabular-nums">
                <div className="text-[11px] font-sans text-[#64748B]">Bilan parties</div>
                <div
                  className={`text-sm font-bold mt-1 ${
                    c.netElo >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {c.netElo >= 0 ? `+${c.netElo.toFixed(1)}` : c.netElo.toFixed(1)} pts
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 divide-x divide-[#222A36] border-y border-[#222A36] bg-[#0D1015] text-xs">
              <div className="py-3 px-4">
                <div className="text-[#64748B] text-[11px]">Parties</div>
                <div className="font-mono tabular-nums font-bold text-[#F1F5F9] mt-0.5">
                  {c.count}
                </div>
              </div>
              <div className="py-3 px-4">
                <div className="text-[#64748B] text-[11px]">Victoires</div>
                <div className="font-mono tabular-nums font-bold text-emerald-400 mt-0.5">
                  {c.winRate}%
                </div>
              </div>
              <div className="py-3 px-4">
                <div className="text-[#64748B] text-[11px]">Perf. FIDE</div>
                <div className="font-mono tabular-nums font-bold text-[#E5A93C] mt-0.5">
                  {c.perf || '—'}
                </div>
              </div>
            </div>

            <div className="p-4 space-y-2">
              <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                <span>
                  <span className="text-emerald-400 font-bold">{c.wins}V</span>
                  <span className="text-[#334155] mx-1.5">·</span>
                  <span className="text-[#E5A93C] font-bold">{c.draws}N</span>
                  <span className="text-[#334155] mx-1.5">·</span>
                  <span className="text-rose-400 font-bold">{c.losses}D</span>
                </span>
                <span className="text-[#94A3B8]">Moy. adv {c.avgOpp || '—'}</span>
              </div>
              <div className="w-full h-1.5 bg-[#181D27] rounded-sm overflow-hidden flex">
                <div
                  style={{ width: `${c.winRate}%` }}
                  className="bg-emerald-500 h-full"
                />
                <div
                  style={{ width: `${c.drawRate}%` }}
                  className="bg-[#E5A93C] h-full"
                />
                <div
                  style={{ width: `${c.lossRate}%` }}
                  className="bg-rose-500 h-full"
                />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* 2. Graphique d'évolution mensuelle de l'Elo */}
      <div className="ind-panel rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 ind-panel-header flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-[#F1F5F9] flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-400" />
              Courbe d’évolution mensuelle FIDE
            </h2>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              Publication mensuelle au 1er du mois en Classique, Rapide et Blitz.
            </p>
          </div>
          <div className="text-xs font-mono font-semibold text-[#E5A93C]">
            Objectif {profile.targetElo} Elo
          </div>
        </div>
        <div className="p-5">
          <EloEvolutionChart
            records={filteredRecords}
            targetElo={profile.targetElo}
          />
        </div>
      </div>

      {/* 2a. Grilles Multi-Graphiques (Deltas mensuels, Issue/Terminaisons, Tranches Elo, Endurance, ECO) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-6">
          <MonthlyDeltaBarChart
            records={filteredRecords}
            selectedCadence={filterCadence === 'ALL' ? 'all' : filterCadence}
            onSelectPeriod={(p) => jumpToEditMonth(p)}
          />
        </div>
        <div className="xl:col-span-6">
          <ResultAndTerminationCharts games={filteredGames} />
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-6">
          <OpponentBracketChart games={filteredGames} />
        </div>
        <div className="xl:col-span-6">
          <RoundEnduranceChart games={filteredGames} />
        </div>
      </div>

      <EcoFamilyMatrixChart games={filteredGames} />

      {/* 2b. Tableau des variations d'Elo par mois et par cadence */}
      <div className="bg-[#12161E] border border-[#222A36] rounded-xl overflow-hidden">
        <div className="px-5 py-4 ind-panel-header flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-[#F1F5F9] flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#E5A93C]" />
              Variations d’Elo par mois &amp; cadence
            </h2>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              Les tournois joués un mois comptent pour la liste FIDE du mois suivant (ex. sept. → oct.) — cliquez sur « Voir » ou « Modifier ».
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono text-[#64748B]">
              {monthlyVariations.length} période{monthlyVariations.length > 1 ? 's' : ''}
            </span>
          </div>
        </div>

        {monthlyVariations.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#64748B]">
            Aucune variation mensuelle enregistrée pour le moment.
          </div>
        ) : (
          <>
            {/* VUE MOBILE */}
            <div className="sm:hidden divide-y divide-[#222A36]">
              {(showAllMonthlyPeriods
                ? monthlyVariations
                : monthlyVariations.slice(0, 6)
              ).map((row) => (
                <div key={row.period} className="p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-sm text-[#F1F5F9]">
                      {row.label}
                    </span>
                    <button
                      type="button"
                      onClick={() => jumpToEditMonth(row.period)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#181D27] border border-[#263040] text-[11px] font-semibold text-[#CBD5E1] cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>{row.record ? 'Éditer' : 'Saisir'}</span>
                    </button>
                  </div>
                  <div className="grid grid-cols-3 divide-x divide-[#222A36] border border-[#222A36] rounded-xl overflow-hidden bg-[#0D1015]/60">
                    {(
                      [
                        {
                          cad: 'Standard' as TimeControlCategory,
                          label: 'Classique',
                          titleColor: 'text-emerald-400',
                        },
                        {
                          cad: 'Rapid' as TimeControlCategory,
                          label: 'Rapide',
                          titleColor: 'text-[#E5A93C]',
                        },
                        {
                          cad: 'Blitz' as TimeControlCategory,
                          label: 'Blitz',
                          titleColor: 'text-sky-400',
                        },
                      ]
                    ).map((item) => {
                      const cell = row[item.cad];
                      const isSelected =
                        selectedVariationCell?.period === row.period &&
                        selectedVariationCell?.cadence === item.cad;
                      return (
                        <button
                          key={item.cad}
                          type="button"
                          disabled={!cell.hasActivity && cell.games.length === 0}
                          onClick={() => {
                            if (!cell.hasActivity && cell.games.length === 0) return;
                            setSelectedVariationCell(
                              isSelected
                                ? null
                                : { period: row.period, cadence: item.cad }
                            );
                          }}
                          className={`p-2.5 text-left transition-colors ${
                            !cell.hasActivity && cell.games.length === 0
                              ? 'opacity-55 cursor-default'
                              : isSelected
                              ? 'bg-emerald-500/15 cursor-pointer'
                              : 'hover:bg-[#181D27] cursor-pointer'
                          }`}
                        >
                          <div className={`text-[11px] font-semibold ${item.titleColor}`}>
                            {item.label}
                          </div>
                          {!cell.hasActivity ? (
                            <div className="text-[11px] text-[#64748B] mt-1 font-mono">
                              —
                            </div>
                          ) : (
                            <div className="mt-1 flex items-center justify-between gap-1">
                              <span
                                className={`font-mono tabular-nums text-xs font-bold ${
                                  cell.delta > 0
                                    ? 'text-emerald-400'
                                    : cell.delta < 0
                                    ? 'text-rose-400'
                                    : 'text-[#94A3B8]'
                                }`}
                              >
                                {cell.delta > 0
                                  ? `▲+${cell.delta.toFixed(1)}`
                                  : cell.delta < 0
                                  ? `▼${cell.delta.toFixed(1)}`
                                  : '0.0'}
                              </span>
                              <Eye className="w-3 h-3 text-[#94A3B8] shrink-0" />
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {/* VUE DESKTOP */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#222A36] text-xs font-semibold">
                    <th className="py-3 px-5 bg-[#0D1015] text-[#94A3B8] w-36">
                      Période
                    </th>
                    <th className="py-3 px-5 bg-emerald-500/10 text-emerald-400 border-l border-[#222A36] text-center">
                      Classique
                    </th>
                    <th className="py-3 px-5 bg-[#E5A93C]/10 text-[#E5A93C] border-l border-[#222A36] text-center">
                      Rapide
                    </th>
                    <th className="py-3 px-5 bg-sky-500/10 text-sky-400 border-l border-[#222A36] text-center">
                      Blitz
                    </th>
                    <th className="py-3 px-4 bg-[#0D1015] text-[#64748B] border-l border-[#222A36] text-right w-24">
                      Éditer
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#222A36] text-xs">
                  {(showAllMonthlyPeriods
                    ? monthlyVariations
                    : monthlyVariations.slice(0, 6)
                  ).map((row) => (
                    <tr
                      key={row.period}
                      className="hover:bg-[#181D27]/70 transition-colors"
                    >
                      <td className="py-3 px-5 font-mono tabular-nums font-bold text-[#F1F5F9] whitespace-nowrap">
                        {row.label}
                      </td>
                      {(['Standard', 'Rapid', 'Blitz'] as TimeControlCategory[]).map(
                        (cad) => {
                          const cell = row[cad];
                          const isSelected =
                            selectedVariationCell?.period === row.period &&
                            selectedVariationCell?.cadence === cad;

                          return (
                            <td
                              key={cad}
                              className="py-3 px-5 border-l border-[#222A36]/70 whitespace-nowrap"
                            >
                              {!cell.hasActivity ? (
                                <span className="text-[#64748B]">
                                  Aucune partie
                                </span>
                              ) : (
                                <div className="flex items-center justify-between gap-3">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSelectedVariationCell(
                                        isSelected
                                          ? null
                                          : { period: row.period, cadence: cad }
                                      )
                                    }
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                                      isSelected
                                        ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-300'
                                        : 'bg-[#181D27] border-[#263040] text-[#F1F5F9] hover:border-[#3A475E]'
                                    }`}
                                  >
                                    <Eye className="w-3.5 h-3.5 opacity-80" />
                                    <span>Voir</span>
                                  </button>

                                  <span
                                    className={`font-mono tabular-nums font-bold inline-flex items-center gap-1 ${
                                      cell.delta > 0
                                        ? 'text-emerald-400'
                                        : cell.delta < 0
                                        ? 'text-rose-400'
                                        : 'text-[#94A3B8]'
                                    }`}
                                  >
                                    {cell.delta > 0 && (
                                      <>
                                        <span aria-hidden="true">▲</span>
                                        <span>+{cell.delta.toFixed(1)}</span>
                                      </>
                                    )}
                                    {cell.delta < 0 && (
                                      <>
                                        <span aria-hidden="true">▼</span>
                                        <span>{cell.delta.toFixed(1)}</span>
                                      </>
                                    )}
                                    {cell.delta === 0 && <span>0.0</span>}
                                  </span>
                                </div>
                              )}
                            </td>
                          );
                        }
                      )}
                      <td className="py-3 px-4 border-l border-[#222A36]/70 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => jumpToEditMonth(row.period)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#181D27] hover:bg-[#1D2431] border border-[#263040] text-[11px] font-semibold text-[#CBD5E1] cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>{row.record ? 'Modifier' : 'Saisir'}</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Détail du mois + cadence sélectionné */}
            {activeVariationDetail && (
              <div className="border-t border-[#222A36] bg-[#0D1015] p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono font-bold text-sm text-[#F1F5F9]">
                      {activeVariationDetail.periodLabel}
                    </span>
                    <span className="text-[#475569]">·</span>
                    <span
                      className={`text-xs font-semibold ${
                        activeVariationDetail.cell.cadence === 'Standard'
                          ? 'text-emerald-400'
                          : activeVariationDetail.cell.cadence === 'Rapid'
                          ? 'text-[#E5A93C]'
                          : 'text-sky-400'
                      }`}
                    >
                      {activeVariationDetail.cell.cadence === 'Standard'
                        ? 'Classique'
                        : activeVariationDetail.cell.cadence === 'Rapid'
                        ? 'Rapide'
                        : 'Blitz'}
                    </span>
                    <span className="text-[#475569]">·</span>
                    <span
                      className={`font-mono tabular-nums text-xs font-bold ${
                        activeVariationDetail.cell.delta > 0
                          ? 'text-emerald-400'
                          : activeVariationDetail.cell.delta < 0
                          ? 'text-rose-400'
                          : 'text-[#94A3B8]'
                      }`}
                    >
                      {activeVariationDetail.cell.delta > 0
                        ? `▲ +${activeVariationDetail.cell.delta.toFixed(1)} pts`
                        : activeVariationDetail.cell.delta < 0
                        ? `▼ ${activeVariationDetail.cell.delta.toFixed(1)} pts`
                        : '0.0 pt'}
                    </span>
                    {activeVariationDetail.cell.isManualRecord && (
                      <span className="px-2 py-0.5 rounded-md bg-[#181D27] border border-[#263040] text-[10px] font-mono text-[#94A3B8]">
                        Écart manuel
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => jumpToEditMonth(activeVariationDetail.period)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#181D27] hover:bg-[#1D2431] border border-[#263040] text-[11px] font-semibold text-[#F1F5F9] cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3 text-[#E5A93C]" />
                      <span>Modifier cet écart</span>
                    </button>
                    <IconButton
                      label="Fermer le détail mensuel"
                      variant="ghost"
                      size="xs"
                      onClick={() => setSelectedVariationCell(null)}
                    >
                      <X className="w-4 h-4" />
                    </IconButton>
                  </div>
                </div>

                {(activeVariationDetail.cell.games.length > 0 ||
                  activeVariationDetail.cell.manualTournaments.length > 0) && (
                  <div className="text-[11px] text-[#94A3B8] flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#E5A93C] shrink-0" />
                    <span>
                      Parties et tournois pris en compte pour la liste FIDE de{' '}
                      <strong className="text-[#F1F5F9]">
                        {formatPeriodLabel(activeVariationDetail.period)}
                      </strong>{' '}
                      (joués le mois précédent).
                    </span>
                  </div>
                )}

                {activeVariationDetail.cell.manualTournaments.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold text-[#94A3B8]">
                      Tournois avec bilan Elo saisi manuellement
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {activeVariationDetail.cell.manualTournaments.map((t) => {
                        const d = Number(t.manualEloDelta || 0);
                        return (
                          <div
                            key={t.id}
                            className="p-3 rounded-xl bg-[#12161E] border border-[#222A36] flex items-center justify-between gap-3 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-[#F1F5F9] flex items-center gap-1.5 truncate">
                                <Trophy className="w-3.5 h-3.5 text-[#E5A93C] shrink-0" />
                                <span className="truncate">{t.name}</span>
                              </div>
                              <div className="text-[11px] font-mono text-[#64748B] mt-0.5">
                                {t.startDate} → {t.endDate}
                                {t.manualPerformance
                                  ? ` · Perf ${t.manualPerformance}`
                                  : ''}
                              </div>
                            </div>
                            <span
                              className={`font-mono tabular-nums font-bold shrink-0 ${
                                d >= 0 ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {d >= 0 ? `+${d.toFixed(1)}` : d.toFixed(1)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {activeVariationDetail.cell.games.length > 0 ? (
                  <>
                    {/* Cartes détail mobile (< 640px) */}
                    <div className="sm:hidden space-y-2">
                      {activeVariationDetail.cell.games.map((g) => (
                        <div
                          key={g.id}
                          className="p-3 rounded-xl bg-[#12161E] border border-[#222A36] flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-[#F1F5F9] flex items-center gap-1.5">
                              <FederationFlag
                                code={g.opponentFederation || 'FRA'}
                                size="xs"
                              />
                              {g.opponentTitle !== 'None' && (
                                <span className="font-mono text-[10px] text-[#E5A93C]">
                                  {g.opponentTitle}
                                </span>
                              )}
                              <span className="truncate">
                                {formatPlayerNameDisplay(
                                  g.opponentName,
                                  g.opponentNameUncertain
                                )}
                              </span>
                            </div>
                            <div className="text-[11px] font-mono text-[#94A3B8] mt-0.5 truncate">
                              {g.datePlayed} · Elo{' '}
                              {g.opponentEloUnknown || !g.opponentElo
                                ? '?'
                                : g.opponentElo}{' '}
                              · {g.tournamentName}
                            </div>
                          </div>

                          <div className="text-right font-mono shrink-0">
                            <div
                              className={`font-bold ${
                                g.playerScore === 1
                                  ? 'text-emerald-400'
                                  : g.playerScore === 0
                                  ? 'text-rose-400'
                                  : 'text-[#E5A93C]'
                              }`}
                            >
                              {g.playerScore === 1
                                ? '1'
                                : g.playerScore === 0.5
                                ? '½'
                                : '0'}
                            </div>
                            <div
                              className={`text-[11px] font-bold ${
                                g.eloChange >= 0
                                  ? 'text-emerald-400'
                                  : 'text-rose-400'
                              }`}
                            >
                              {g.eloChange >= 0
                                ? `+${g.eloChange.toFixed(1)}`
                                : g.eloChange.toFixed(1)}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Tableau détail desktop (>= 640px) */}
                    <div className="hidden sm:block overflow-x-auto border border-[#222A36] rounded-xl bg-[#12161E]">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-[#222A36] bg-[#0D1015] text-xs font-medium text-[#94A3B8]">
                            <th className="py-2.5 px-4">Date</th>
                            <th className="py-2.5 px-4">Tournoi</th>
                            <th className="py-2.5 px-4">Adversaire</th>
                            <th className="py-2.5 px-4 text-right">Son Elo</th>
                            <th className="py-2.5 px-4 text-center">Score</th>
                            <th className="py-2.5 px-4 text-right">Variation</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#222A36] text-xs">
                          {activeVariationDetail.cell.games.map((g) => (
                            <tr key={g.id} className="hover:bg-[#181D27]">
                              <td className="py-2.5 px-4 font-mono text-[#94A3B8] whitespace-nowrap">
                                {g.datePlayed}
                              </td>
                              <td className="py-2.5 px-4 text-[#CBD5E1] truncate max-w-[200px]">
                                {g.tournamentName}
                              </td>
                              <td className="py-2.5 px-4 font-semibold text-[#F1F5F9]">
                                <span className="inline-flex items-center gap-2">
                                  <FederationFlag
                                    code={g.opponentFederation || 'FRA'}
                                    size="xs"
                                  />
                                  {g.opponentTitle !== 'None' && (
                                    <span className="font-mono text-[10px] text-[#E5A93C]">
                                      {g.opponentTitle}
                                    </span>
                                  )}
                                  <span>
                                    {formatPlayerNameDisplay(
                                      g.opponentName,
                                      g.opponentNameUncertain
                                    )}
                                  </span>
                                </span>
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#F1F5F9]">
                                {g.opponentEloUnknown || !g.opponentElo
                                  ? '?'
                                  : g.opponentElo}
                              </td>
                              <td className="py-2.5 px-4 text-center font-mono font-bold">
                                <span
                                  className={
                                    g.playerScore === 1
                                      ? 'text-emerald-400'
                                      : g.playerScore === 0
                                      ? 'text-rose-400'
                                      : 'text-[#E5A93C]'
                                  }
                                >
                                  {g.playerScore === 1
                                    ? '1'
                                    : g.playerScore === 0.5
                                    ? '½'
                                    : '0'}
                                </span>
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold">
                                <span
                                  className={
                                    g.eloChange >= 0
                                      ? 'text-emerald-400'
                                      : 'text-rose-400'
                                  }
                                >
                                  {g.eloChange >= 0
                                    ? `+${g.eloChange.toFixed(1)}`
                                    : g.eloChange.toFixed(1)}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : (
                  activeVariationDetail.cell.recordFallback && (
                    <div className="p-3.5 rounded-xl bg-[#12161E] border border-[#222A36] text-xs text-[#CBD5E1] flex flex-wrap items-center justify-between gap-2">
                      <span>
                        Issue du relevé mensuel FIDE
                        {activeVariationDetail.cell.recordFallback.gamesCount > 0
                          ? ` (${activeVariationDetail.cell.recordFallback.gamesCount} parties)`
                          : ''}
                        {activeVariationDetail.cell.recordFallback.notes
                          ? ` — ${activeVariationDetail.cell.recordFallback.notes}`
                          : ''}
                      </span>
                      <span
                        className={`font-mono font-bold ${
                          activeVariationDetail.cell.recordFallback.delta >= 0
                            ? 'text-emerald-400'
                            : 'text-rose-400'
                        }`}
                      >
                        {activeVariationDetail.cell.recordFallback.delta >= 0
                          ? `+${activeVariationDetail.cell.recordFallback.delta.toFixed(1)}`
                          : activeVariationDetail.cell.recordFallback.delta.toFixed(1)}{' '}
                        pts
                      </span>
                    </div>
                  )
                )}
              </div>
            )}

            {monthlyVariations.length > 6 && (
              <div className="px-5 py-3 border-t border-[#222A36] bg-[#0D1015]">
                <button
                  type="button"
                  onClick={() => setShowAllMonthlyPeriods((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#181D27] border border-[#263040] text-xs font-semibold text-[#CBD5E1] hover:text-[#F1F5F9] hover:border-[#E5A93C]/40 transition-colors cursor-pointer"
                >
                  {showAllMonthlyPeriods ? (
                    <>
                      <ChevronUp className="w-3.5 h-3.5" />
                      <span>Réduire les périodes</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3.5 h-3.5" />
                      <span>
                        Voir plus de périodes ({monthlyVariations.length - 6} de plus)
                      </span>
                    </>
                  )}
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* 3. Bilan Blancs vs Noirs + Simulateur FIDE */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 bg-[#12161E] border border-[#222A36] rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 ind-panel-header">
            <h3 className="font-display text-base font-semibold text-[#F1F5F9]">
              Performance par couleur
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[#222A36] flex-1">
            <div className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#F1F5F9]">
                  <span className="w-3.5 h-3.5 rounded-sm bg-[#DCD6C8] border border-[#94A3B8]" />
                  Avec les Blancs
                </span>
                <span className="text-xs font-mono text-[#94A3B8]">
                  {colorStats.white.count} p.
                </span>
              </div>
              <div className="text-2xl font-mono tabular-nums font-bold text-[#F1F5F9]">
                {colorStats.white.score} / {colorStats.white.count} pts
              </div>
              <div className="text-xs font-mono tabular-nums space-x-2">
                <span className="text-emerald-400 font-bold">
                  {colorStats.white.wins}V ({colorStats.white.winRate}%)
                </span>
                <span className="text-[#E5A93C] font-bold">{colorStats.white.draws}N</span>
                <span className="text-rose-400 font-bold">{colorStats.white.losses}D</span>
              </div>
              <div className="w-full h-1.5 bg-[#181D27] rounded-full overflow-hidden flex">
                <div
                  style={{ width: `${colorStats.white.winRate}%` }}
                  className="bg-emerald-500 h-full"
                />
                <div
                  style={{ width: `${colorStats.white.drawRate}%` }}
                  className="bg-[#E5A93C] h-full"
                />
                <div
                  style={{ width: `${colorStats.white.lossRate}%` }}
                  className="bg-rose-500 h-full"
                />
              </div>
              <div className="pt-2.5 border-t border-[#222A36] flex justify-between text-xs font-mono tabular-nums">
                <span className="text-[#94A3B8]">
                  Perf <strong className="text-[#E5A93C]">{colorStats.white.perf || '—'}</strong>
                </span>
                <span
                  className={`font-bold ${
                    colorStats.white.netElo >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {colorStats.white.netElo >= 0
                    ? `+${colorStats.white.netElo.toFixed(1)}`
                    : colorStats.white.netElo.toFixed(1)}{' '}
                  Elo
                </span>
              </div>
            </div>

            <div className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#F1F5F9]">
                  <span className="w-3.5 h-3.5 rounded-sm bg-[#07090C] border border-[#3B4657]" />
                  Avec les Noirs
                </span>
                <span className="text-xs font-mono text-[#94A3B8]">
                  {colorStats.black.count} p.
                </span>
              </div>
              <div className="text-2xl font-mono tabular-nums font-bold text-[#F1F5F9]">
                {colorStats.black.score} / {colorStats.black.count} pts
              </div>
              <div className="text-xs font-mono tabular-nums space-x-2">
                <span className="text-emerald-400 font-bold">
                  {colorStats.black.wins}V ({colorStats.black.winRate}%)
                </span>
                <span className="text-[#E5A93C] font-bold">{colorStats.black.draws}N</span>
                <span className="text-rose-400 font-bold">{colorStats.black.losses}D</span>
              </div>
              <div className="w-full h-1.5 bg-[#181D27] rounded-full overflow-hidden flex">
                <div
                  style={{ width: `${colorStats.black.winRate}%` }}
                  className="bg-emerald-500 h-full"
                />
                <div
                  style={{ width: `${colorStats.black.drawRate}%` }}
                  className="bg-[#E5A93C] h-full"
                />
                <div
                  style={{ width: `${colorStats.black.lossRate}%` }}
                  className="bg-rose-500 h-full"
                />
              </div>
              <div className="pt-2.5 border-t border-[#222A36] flex justify-between text-xs font-mono tabular-nums">
                <span className="text-[#94A3B8]">
                  Perf <strong className="text-[#E5A93C]">{colorStats.black.perf || '—'}</strong>
                </span>
                <span
                  className={`font-bold ${
                    colorStats.black.netElo >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {colorStats.black.netElo >= 0
                    ? `+${colorStats.black.netElo.toFixed(1)}`
                    : colorStats.black.netElo.toFixed(1)}{' '}
                  Elo
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Simulateur Elo Officiel FIDE */}
        <div className="lg:col-span-6 bg-[#12161E] border border-[#222A36] rounded-xl overflow-hidden flex flex-col justify-between">
          <div className="px-5 py-3.5 ind-panel-header flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-semibold text-[#F1F5F9] flex items-center gap-2">
              <Calculator className="w-4 h-4 text-[#E5A93C]" />
              Simulateur FIDE d’une ronde
            </h3>
            <span className="text-xs font-mono font-semibold text-[#E5A93C]">
              Espérance {simExpected}%
            </span>
          </div>

          <div className="p-5 grid grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-medium text-[#CBD5E1] mb-1.5">Mon Elo</label>
              <input
                type="number"
                value={simPlayerElo}
                onChange={(e) => setSimPlayerElo(Number(e.target.value))}
                className="w-full px-3 py-2 bg-[#07090C] border border-[#263040] rounded-xl font-mono font-bold text-[#F1F5F9] focus:outline-none focus:border-[#E5A93C]"
              />
            </div>
            <div>
              <label className="block font-medium text-[#CBD5E1] mb-1.5">Adversaire</label>
              <input
                type="number"
                value={simOppElo}
                onChange={(e) => setSimOppElo(Number(e.target.value))}
                className="w-full px-3 py-2 bg-[#07090C] border border-[#263040] rounded-xl font-mono font-bold text-[#F1F5F9] focus:outline-none focus:border-[#E5A93C]"
              />
            </div>
            <div>
              <label className="block font-medium text-[#CBD5E1] mb-1.5">Facteur K</label>
              <select
                value={simKFactor}
                onChange={(e) => setSimKFactor(Number(e.target.value) as 10 | 20 | 40)}
                className="w-full px-3 py-2 bg-[#07090C] border border-[#263040] rounded-xl font-mono font-bold text-[#F1F5F9] focus:outline-none focus:border-[#E5A93C]"
              >
                <option value={40}>K = 40</option>
                <option value={20}>K = 20</option>
                <option value={10}>K = 10</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 divide-x divide-[#222A36] border-t border-[#222A36] bg-[#0D1015]/60">
            <div className="py-3.5 px-4 text-center">
              <div className="text-[11px] font-medium text-[#94A3B8]">Victoire</div>
              <div className="text-lg font-mono tabular-nums font-bold text-emerald-400 mt-0.5">
                +{simWinDelta.toFixed(1)}
              </div>
            </div>
            <div className="py-3.5 px-4 text-center">
              <div className="text-[11px] font-medium text-[#94A3B8]">Nulle</div>
              <div className="text-lg font-mono tabular-nums font-bold text-[#E5A93C] mt-0.5">
                {simDrawDelta >= 0 ? `+${simDrawDelta.toFixed(1)}` : simDrawDelta.toFixed(1)}
              </div>
            </div>
            <div className="py-3.5 px-4 text-center">
              <div className="text-[11px] font-medium text-[#94A3B8]">Défaite</div>
              <div className="text-lg font-mono tabular-nums font-bold text-rose-400 mt-0.5">
                {simLossDelta.toFixed(1)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 4. Statistiques par Ouverture */}
      {openingStats.length > 0 && (
        <div className="bg-[#12161E] border border-[#222A36] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 ind-panel-header">
            <h3 className="font-display text-base font-semibold text-[#F1F5F9]">
              Ouvertures les plus jouées ({openingStats.length})
            </h3>
          </div>
          {/* Ouvertures mobile (< 768px) */}
          <div className="md:hidden divide-y divide-[#222A36] text-xs">
            {openingStats.map((op) => {
              const wPct = op.count > 0 ? Math.round((op.wins / op.count) * 100) : 0;
              const dPct = op.count > 0 ? Math.round((op.draws / op.count) * 100) : 0;
              const lPct = op.count > 0 ? Math.max(0, 100 - wPct - dPct) : 0;
              return (
                <div key={`${op.eco}_${op.name}`} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-mono font-bold text-[#E5A93C] mr-2">
                        {op.eco}
                      </span>
                      <span className="font-semibold text-[#F1F5F9]">
                        {op.name}
                      </span>
                    </div>
                    <span
                      className={`font-mono font-bold shrink-0 ${
                        op.netElo >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {op.netElo >= 0
                        ? `+${op.netElo.toFixed(1)}`
                        : op.netElo.toFixed(1)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 font-mono text-[11px]">
                    <span className="text-[#94A3B8]">{op.count} partie(s)</span>
                    <div>
                      <span className="text-emerald-400 font-bold">{op.wins}V</span>{' '}
                      ·{' '}
                      <span className="text-[#E5A93C] font-bold">{op.draws}N</span>{' '}
                      ·{' '}
                      <span className="text-rose-400 font-bold">{op.losses}D</span>
                    </div>
                  </div>
                  <div className="w-full h-1.5 bg-[#181D27] rounded-full overflow-hidden flex">
                    <div style={{ width: `${wPct}%` }} className="bg-emerald-500 h-full" />
                    <div style={{ width: `${dPct}%` }} className="bg-[#E5A93C] h-full" />
                    <div style={{ width: `${lPct}%` }} className="bg-rose-500 h-full" />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Ouvertures desktop (>= 768px) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#222A36] bg-[#0D1015] text-xs font-medium text-[#94A3B8]">
                  <th className="py-3 px-4">ECO</th>
                  <th className="py-3 px-4">Ouverture</th>
                  <th className="py-3 px-4 text-center">Parties</th>
                  <th className="py-3 px-4 text-center">Bilan (V / N / D)</th>
                  <th className="py-3 px-4 text-right">Elo Gagné</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#222A36] text-xs">
                {openingStats.map((op) => {
                  const wPct = op.count > 0 ? Math.round((op.wins / op.count) * 100) : 0;
                  const dPct = op.count > 0 ? Math.round((op.draws / op.count) * 100) : 0;
                  const lPct = op.count > 0 ? Math.max(0, 100 - wPct - dPct) : 0;
                  return (
                    <tr key={`${op.eco}_${op.name}`} className="hover:bg-[#181D27]">
                      <td className="py-3 px-4 font-mono font-bold text-[#E5A93C]">
                        {op.eco}
                      </td>
                      <td className="py-3 px-4 font-semibold text-[#F1F5F9]">{op.name}</td>
                      <td className="py-3 px-4 text-center font-mono tabular-nums font-bold text-[#F1F5F9]">
                        {op.count}
                      </td>
                      <td className="py-3 px-4 text-center font-mono tabular-nums">
                        <div>
                          <span className="text-emerald-400 font-bold">{op.wins}V</span> ·{' '}
                          <span className="text-[#E5A93C] font-bold">{op.draws}N</span> ·{' '}
                          <span className="text-rose-400 font-bold">{op.losses}D</span>
                        </div>
                        <div className="w-28 mx-auto h-1.5 bg-[#181D27] rounded-full overflow-hidden flex mt-1">
                          <div style={{ width: `${wPct}%` }} className="bg-emerald-500 h-full" />
                          <div style={{ width: `${dPct}%` }} className="bg-[#E5A93C] h-full" />
                          <div style={{ width: `${lPct}%` }} className="bg-rose-500 h-full" />
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold">
                        <span
                          className={
                            op.netElo >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }
                        >
                          {op.netElo >= 0 ? `+${op.netElo.toFixed(1)}` : op.netElo.toFixed(1)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 5. TABLEAU PRATIQUE D'ÉDITION DES DONNÉES DU MOIS & ÉCARTS MANUELS (Protégé par A2F) */}
      <div
        ref={editorSectionRef}
        className="bg-[#12161E] border border-[#222A36] rounded-xl overflow-hidden"
      >
        <div className="px-4 sm:px-5 py-4 ind-panel-header flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-[#F1F5F9] flex items-center gap-2">
              <Table2 className="w-4 h-4 text-emerald-400" />
              <span>
                Tableau d’édition des données du mois ({sortedRatings.length})
              </span>
            </h3>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              Modifiez directement vos Elos et vos écarts manuels (Classique,
              Rapide, Blitz). Chaque enregistrement est protégé par Microsoft
              Authenticator (A2F).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleBulkEditMode}
              disabled={sortedRatings.length === 0}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                isBulkEditMode
                  ? 'bg-[#E5A93C]/15 border-[#E5A93C]/40 text-[#E5A93C]'
                  : 'bg-[#181D27] hover:bg-[#1D2431] border-[#263040] text-[#F1F5F9]'
              }`}
            >
              {isBulkEditMode ? (
                <>
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Quitter mode tableau</span>
                </>
              ) : (
                <>
                  <Edit3 className="w-3.5 h-3.5 text-[#E5A93C]" />
                  <span>Tout modifier en tableau</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => openAddMonthModal()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#06130E] text-xs font-bold transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nouveau mois (A2F)</span>
            </button>
          </div>
        </div>

        {/* Barre d'action globale en mode édition tableau */}
        {isBulkEditMode && (
          <div className="px-4 sm:px-5 py-3 bg-[#181D27] border-b border-[#222A36] flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[#CBD5E1] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                Mode édition rapide activé :{' '}
                <strong className="font-mono text-emerald-400">
                  {changedBulkRecords.length}
                </strong>{' '}
                mois modifié{changedBulkRecords.length > 1 ? 's' : ''}.
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleBulkEditMode}
                className="px-3 py-1.5 rounded-lg bg-[#07090C] border border-[#263040] text-xs font-semibold text-[#CBD5E1] hover:text-white cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={changedBulkRecords.length === 0}
                onClick={requestBulkSaveWith2fa}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:bg-[#0D1015] disabled:text-[#64748B] disabled:border disabled:border-[#222A36] text-white text-xs font-bold transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>
                  Enregistrer ({changedBulkRecords.length}) avec A2F
                </span>
              </button>
            </div>
          </div>
        )}

        {sortedRatings.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#64748B]">
            Aucun mois enregistré. Cliquez sur « Nouveau mois (A2F) » pour
            démarrer votre tableau mensuel.
          </div>
        ) : (
          <>
            {/* VUE MOBILE : Cartes mensuelles avec édition en ligne (< 1024px) */}
            <div className="lg:hidden divide-y divide-[#222A36] text-xs">
              {sortedRatings.map((r) => {
                const isEditing = isBulkEditMode || editingRowId === r.id;
                const draft = draftsById[r.id];

                if (isEditing && draft) {
                  return (
                    <div
                      key={r.id}
                      className="p-4 space-y-3 bg-[#181D27]/90 ring-1 ring-inset ring-[#E5A93C]/35"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <input
                          type="month"
                          value={draft.period}
                          onChange={(e) =>
                            updateRowDraft(r.id, { period: e.target.value })
                          }
                          className="px-2.5 py-1.5 bg-[#07090C] border border-[#263040] rounded-lg font-mono font-bold text-[#F1F5F9] focus:outline-none focus:border-[#E5A93C]"
                        />
                        {!isBulkEditMode && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={cancelRowEdit}
                              className="px-2.5 py-1.5 rounded-lg bg-[#07090C] border border-[#263040] text-[#CBD5E1] font-semibold cursor-pointer"
                            >
                              Annuler
                            </button>
                            <button
                              type="button"
                              onClick={() => requestSaveSingleRowWith2fa(r)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" />
                              <span>A2F</span>
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {(
                          [
                            {
                              label: 'Classique',
                              color: 'text-emerald-400',
                              eloKey: 'standardElo' as const,
                              playedKey: 'standardPlayed' as const,
                              deltaKey: 'standardDelta' as const,
                              gamesKey: 'standardGamesCount' as const,
                            },
                            {
                              label: 'Rapide',
                              color: 'text-[#E5A93C]',
                              eloKey: 'rapidElo' as const,
                              playedKey: 'rapidPlayed' as const,
                              deltaKey: 'rapidDelta' as const,
                              gamesKey: 'rapidGamesCount' as const,
                            },
                            {
                              label: 'Blitz',
                              color: 'text-sky-400',
                              eloKey: 'blitzElo' as const,
                              playedKey: 'blitzPlayed' as const,
                              deltaKey: 'blitzDelta' as const,
                              gamesKey: 'blitzGamesCount' as const,
                            },
                          ]
                        ).map((cad) => {
                          const played = draft[cad.playedKey];
                          return (
                            <div
                              key={cad.label}
                              className="p-2.5 rounded-xl bg-[#0D1015] border border-[#222A36] space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className={`font-bold ${cad.color}`}>
                                  {cad.label}
                                </span>
                                <label className="inline-flex items-center gap-1.5 text-[11px] text-[#94A3B8] cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={played}
                                    onChange={(e) =>
                                      updateRowDraft(r.id, {
                                        [cad.playedKey]: e.target.checked,
                                      })
                                    }
                                    className="rounded border-[#263040] bg-[#07090C] text-[#E5A93C]"
                                  />
                                  <span>Joué</span>
                                </label>
                              </div>
                              <div className="grid grid-cols-3 gap-1.5 font-mono">
                                <div>
                                  <div className="text-[10px] font-sans text-[#64748B]">
                                    Elo
                                  </div>
                                  <input
                                    type="number"
                                    value={draft[cad.eloKey]}
                                    onChange={(e) =>
                                      updateRowDraft(r.id, {
                                        [cad.eloKey]: e.target.value,
                                      })
                                    }
                                    className="w-full px-2 py-1 bg-[#07090C] border border-[#263040] rounded-lg text-[#F1F5F9] font-bold focus:outline-none focus:border-[#E5A93C]"
                                  />
                                </div>
                                <div>
                                  <div className="text-[10px] font-sans text-[#64748B]">
                                    Écart
                                  </div>
                                  <input
                                    type="number"
                                    step="0.1"
                                    disabled={!played}
                                    value={played ? draft[cad.deltaKey] : '0'}
                                    onChange={(e) =>
                                      updateRowDraft(r.id, {
                                        [cad.deltaKey]: e.target.value,
                                      })
                                    }
                                    className="w-full px-2 py-1 bg-[#07090C] border border-[#263040] rounded-lg text-[#F1F5F9] font-bold disabled:opacity-40 focus:outline-none focus:border-[#E5A93C]"
                                  />
                                </div>
                                <div>
                                  <div className="text-[10px] font-sans text-[#64748B]">
                                    Parties
                                  </div>
                                  <input
                                    type="number"
                                    min={0}
                                    disabled={!played}
                                    value={played ? draft[cad.gamesKey] : '0'}
                                    onChange={(e) =>
                                      updateRowDraft(r.id, {
                                        [cad.gamesKey]: e.target.value,
                                      })
                                    }
                                    className="w-full px-2 py-1 bg-[#07090C] border border-[#263040] rounded-lg text-[#CBD5E1] disabled:opacity-40 focus:outline-none focus:border-[#E5A93C]"
                                  />
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <input
                        type="text"
                        value={draft.notes}
                        onChange={(e) =>
                          updateRowDraft(r.id, { notes: e.target.value })
                        }
                        placeholder="Note du mois..."
                        className="w-full px-3 py-2 bg-[#07090C] border border-[#263040] rounded-xl text-[#F1F5F9] placeholder:text-[#64748B] focus:outline-none focus:border-[#E5A93C]"
                      />
                    </div>
                  );
                }

                const stdPlayed = isCadencePlayed(r, 'Standard');
                const rapPlayed = isCadencePlayed(r, 'Rapid');
                const blzPlayed = isCadencePlayed(r, 'Blitz');
                const stdDelta = getCadenceDelta(r, 'Standard');
                const rapDelta = getCadenceDelta(r, 'Rapid');
                const blzDelta = getCadenceDelta(r, 'Blitz');

                return (
                  <div key={r.id} className="p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-sm text-[#F1F5F9]">
                        {formatPeriodLabel(r.period)}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <IconButton
                          label="Modifier ce mois (écarts & Elos)"
                          variant="ghost"
                          size="xs"
                          onClick={() => startRowEdit(r)}
                        >
                          <Edit3 className="w-3.5 h-3.5 text-[#E5A93C]" />
                        </IconButton>
                        <IconButton
                          label="Supprimer ce relevé (A2F)"
                          variant="danger"
                          size="xs"
                          onClick={() => setRecordToDelete(r)}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </IconButton>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 font-mono text-center">
                      <div className="py-1.5 px-2 rounded-lg bg-[#0D1015] border border-[#222A36]">
                        <div className="text-[10px] font-sans text-[#64748B]">
                          Classique
                        </div>
                        <div className="font-bold text-emerald-400 mt-0.5">
                          {r.standardElo}
                        </div>
                        <div
                          className={`text-[10px] font-bold mt-0.5 ${
                            !stdPlayed
                              ? 'text-[#64748B]'
                              : stdDelta > 0
                              ? 'text-emerald-300'
                              : stdDelta < 0
                              ? 'text-rose-400'
                              : 'text-[#94A3B8]'
                          }`}
                        >
                          {!stdPlayed
                            ? 'Aucune'
                            : stdDelta >= 0
                            ? `+${stdDelta}`
                            : stdDelta}
                        </div>
                      </div>
                      <div className="py-1.5 px-2 rounded-lg bg-[#0D1015] border border-[#222A36]">
                        <div className="text-[10px] font-sans text-[#64748B]">
                          Rapide
                        </div>
                        <div className="font-bold text-[#E5A93C] mt-0.5">
                          {r.rapidElo}
                        </div>
                        <div
                          className={`text-[10px] font-bold mt-0.5 ${
                            !rapPlayed
                              ? 'text-[#64748B]'
                              : rapDelta > 0
                              ? 'text-emerald-300'
                              : rapDelta < 0
                              ? 'text-rose-400'
                              : 'text-[#94A3B8]'
                          }`}
                        >
                          {!rapPlayed
                            ? 'Aucune'
                            : rapDelta >= 0
                            ? `+${rapDelta}`
                            : rapDelta}
                        </div>
                      </div>
                      <div className="py-1.5 px-2 rounded-lg bg-[#0D1015] border border-[#222A36]">
                        <div className="text-[10px] font-sans text-[#64748B]">
                          Blitz
                        </div>
                        <div className="font-bold text-sky-400 mt-0.5">
                          {r.blitzElo}
                        </div>
                        <div
                          className={`text-[10px] font-bold mt-0.5 ${
                            !blzPlayed
                              ? 'text-[#64748B]'
                              : blzDelta > 0
                              ? 'text-emerald-300'
                              : blzDelta < 0
                              ? 'text-rose-400'
                              : 'text-[#94A3B8]'
                          }`}
                        >
                          {!blzPlayed
                            ? 'Aucune'
                            : blzDelta >= 0
                            ? `+${blzDelta}`
                            : blzDelta}
                        </div>
                      </div>
                    </div>

                    {r.notes && (
                      <div className="text-[11px] text-[#94A3B8]">{r.notes}</div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* VUE DESKTOP : Grand tableau pratique type feuille de calcul (>= 1024px) */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#222A36] bg-[#0D1015] text-xs font-medium text-[#94A3B8]">
                    <th className="py-3 px-4">Mois</th>
                    <th className="py-3 px-3 text-emerald-400 border-l border-[#222A36]">
                      Classique (Elo · Écart)
                    </th>
                    <th className="py-3 px-3 text-[#E5A93C] border-l border-[#222A36]">
                      Rapide (Elo · Écart)
                    </th>
                    <th className="py-3 px-3 text-sky-400 border-l border-[#222A36]">
                      Blitz (Elo · Écart)
                    </th>
                    <th className="py-3 px-3 border-l border-[#222A36]">
                      Notes
                    </th>
                    <th className="py-3 px-4 text-right border-l border-[#222A36]">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#222A36] text-xs">
                  {sortedRatings.map((r) => {
                    const isEditing = isBulkEditMode || editingRowId === r.id;
                    const draft = draftsById[r.id];

                    if (isEditing && draft) {
                      return (
                        <tr
                          key={r.id}
                          className="bg-[#181D27]/90 ring-1 ring-inset ring-[#E5A93C]/35"
                        >
                          <td className="py-3 px-4 align-top">
                            <input
                              type="month"
                              value={draft.period}
                              onChange={(e) =>
                                updateRowDraft(r.id, { period: e.target.value })
                              }
                              className="w-36 px-2.5 py-1.5 bg-[#07090C] border border-[#263040] rounded-lg font-mono font-bold text-[#F1F5F9] focus:outline-none focus:border-[#E5A93C]"
                            />
                          </td>

                          {(
                            [
                              {
                                eloKey: 'standardElo' as const,
                                playedKey: 'standardPlayed' as const,
                                deltaKey: 'standardDelta' as const,
                                gamesKey: 'standardGamesCount' as const,
                                accent: 'focus:border-[#E5A93C]',
                              },
                              {
                                eloKey: 'rapidElo' as const,
                                playedKey: 'rapidPlayed' as const,
                                deltaKey: 'rapidDelta' as const,
                                gamesKey: 'rapidGamesCount' as const,
                                accent: 'focus:border-[#E5A93C]',
                              },
                              {
                                eloKey: 'blitzElo' as const,
                                playedKey: 'blitzPlayed' as const,
                                deltaKey: 'blitzDelta' as const,
                                gamesKey: 'blitzGamesCount' as const,
                                accent: 'focus:border-[#E5A93C]',
                              },
                            ]
                          ).map((cad, idx) => {
                            const played = draft[cad.playedKey];
                            return (
                              <td
                                key={idx}
                                className="py-2.5 px-3 border-l border-[#222A36] align-top"
                              >
                                <div className="space-y-1.5 min-w-[180px]">
                                  <div className="flex items-center gap-1.5 font-mono">
                                    <input
                                      type="number"
                                      title="Elo"
                                      value={draft[cad.eloKey]}
                                      onChange={(e) =>
                                        updateRowDraft(r.id, {
                                          [cad.eloKey]: e.target.value,
                                        })
                                      }
                                      className={`w-20 px-2 py-1 bg-[#07090C] border border-[#263040] rounded-lg font-bold text-[#F1F5F9] focus:outline-none ${cad.accent}`}
                                    />
                                    <input
                                      type="number"
                                      step="0.1"
                                      title="Écart (+/-)"
                                      disabled={!played}
                                      value={played ? draft[cad.deltaKey] : '0'}
                                      onChange={(e) =>
                                        updateRowDraft(r.id, {
                                          [cad.deltaKey]: e.target.value,
                                        })
                                      }
                                      placeholder="Écart"
                                      className={`w-20 px-2 py-1 bg-[#07090C] border border-[#263040] rounded-lg font-bold text-[#F1F5F9] disabled:opacity-40 focus:outline-none ${cad.accent}`}
                                    />
                                    <input
                                      type="number"
                                      min={0}
                                      title="Nombre de parties"
                                      disabled={!played}
                                      value={played ? draft[cad.gamesKey] : '0'}
                                      onChange={(e) =>
                                        updateRowDraft(r.id, {
                                          [cad.gamesKey]: e.target.value,
                                        })
                                      }
                                      placeholder="P."
                                      className="w-14 px-1.5 py-1 bg-[#07090C] border border-[#263040] rounded-lg text-[#CBD5E1] disabled:opacity-40 focus:outline-none focus:border-[#E5A93C]"
                                    />
                                  </div>
                                  <label className="inline-flex items-center gap-1.5 text-[11px] text-[#94A3B8] cursor-pointer select-none">
                                    <input
                                      type="checkbox"
                                      checked={played}
                                      onChange={(e) =>
                                        updateRowDraft(r.id, {
                                          [cad.playedKey]: e.target.checked,
                                        })
                                      }
                                      className="rounded border-[#263040] bg-[#07090C] text-[#E5A93C]"
                                    />
                                    <span>
                                      {played
                                        ? 'Écart actif (joué)'
                                        : 'Aucune partie'}
                                    </span>
                                  </label>
                                </div>
                              </td>
                            );
                          })}

                          <td className="py-2.5 px-3 border-l border-[#222A36] align-top">
                            <input
                              type="text"
                              value={draft.notes}
                              onChange={(e) =>
                                updateRowDraft(r.id, { notes: e.target.value })
                              }
                              placeholder="Note..."
                              className="w-full min-w-[150px] px-2.5 py-1.5 bg-[#07090C] border border-[#263040] rounded-lg text-[#F1F5F9] placeholder:text-[#64748B] focus:outline-none focus:border-[#E5A93C]"
                            />
                          </td>

                          <td className="py-2.5 px-4 border-l border-[#222A36] text-right whitespace-nowrap align-top">
                            {isBulkEditMode ? (
                              <IconButton
                                label="Supprimer ce mois (A2F)"
                                variant="danger"
                                size="xs"
                                onClick={() => setRecordToDelete(r)}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </IconButton>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                <IconButton
                                  label="Enregistrer ce mois (A2F)"
                                  variant="primary"
                                  size="xs"
                                  onClick={() => requestSaveSingleRowWith2fa(r)}
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </IconButton>
                                <IconButton
                                  label="Annuler la modification"
                                  variant="ghost"
                                  size="xs"
                                  onClick={cancelRowEdit}
                                >
                                  <X className="w-3.5 h-3.5" />
                                </IconButton>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    }

                    const stdPlayed = isCadencePlayed(r, 'Standard');
                    const rapPlayed = isCadencePlayed(r, 'Rapid');
                    const blzPlayed = isCadencePlayed(r, 'Blitz');
                    const stdDelta = getCadenceDelta(r, 'Standard');
                    const rapDelta = getCadenceDelta(r, 'Rapid');
                    const blzDelta = getCadenceDelta(r, 'Blitz');

                    return (
                      <tr key={r.id} className="hover:bg-[#181D27]">
                        <td className="py-3 px-4 font-semibold text-[#F1F5F9] whitespace-nowrap">
                          {formatPeriodLabel(r.period)}
                        </td>

                        <td className="py-3 px-3 border-l border-[#222A36]/70 font-mono tabular-nums whitespace-nowrap">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-emerald-400">
                              {r.standardElo}
                            </span>
                            {stdPlayed ? (
                              <span
                                className={`text-[11px] font-bold ${
                                  stdDelta > 0
                                    ? 'text-emerald-300'
                                    : stdDelta < 0
                                    ? 'text-rose-400'
                                    : 'text-[#94A3B8]'
                                }`}
                              >
                                {stdDelta >= 0 ? `+${stdDelta}` : stdDelta}
                                {r.standardGamesCount > 0
                                  ? ` (${r.standardGamesCount}p)`
                                  : ''}
                              </span>
                            ) : (
                              <span className="text-[11px] text-[#64748B]">
                                Aucune
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-3 border-l border-[#222A36]/70 font-mono tabular-nums whitespace-nowrap">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-[#E5A93C]">
                              {r.rapidElo}
                            </span>
                            {rapPlayed ? (
                              <span
                                className={`text-[11px] font-bold ${
                                  rapDelta > 0
                                    ? 'text-emerald-300'
                                    : rapDelta < 0
                                    ? 'text-rose-400'
                                    : 'text-[#94A3B8]'
                                }`}
                              >
                                {rapDelta >= 0 ? `+${rapDelta}` : rapDelta}
                                {(r.rapidGamesCount ?? 0) > 0
                                  ? ` (${r.rapidGamesCount}p)`
                                  : ''}
                              </span>
                            ) : (
                              <span className="text-[11px] text-[#64748B]">
                                Aucune
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-3 border-l border-[#222A36]/70 font-mono tabular-nums whitespace-nowrap">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-sky-400">
                              {r.blitzElo}
                            </span>
                            {blzPlayed ? (
                              <span
                                className={`text-[11px] font-bold ${
                                  blzDelta > 0
                                    ? 'text-emerald-300'
                                    : blzDelta < 0
                                    ? 'text-rose-400'
                                    : 'text-[#94A3B8]'
                                }`}
                              >
                                {blzDelta >= 0 ? `+${blzDelta}` : blzDelta}
                                {(r.blitzGamesCount ?? 0) > 0
                                  ? ` (${r.blitzGamesCount}p)`
                                  : ''}
                              </span>
                            ) : (
                              <span className="text-[11px] text-[#64748B]">
                                Aucune
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-3 border-l border-[#222A36]/70 text-[#94A3B8] max-w-[220px] truncate">
                          {r.notes || '—'}
                        </td>

                        <td className="py-3 px-4 border-l border-[#222A36]/70 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <IconButton
                              label="Modifier ce mois sur place"
                              variant="ghost"
                              size="xs"
                              onClick={() => startRowEdit(r)}
                            >
                              <Edit3 className="w-3.5 h-3.5 text-[#E5A93C]" />
                            </IconButton>
                            <IconButton
                              label="Supprimer ce relevé (A2F)"
                              variant="danger"
                              size="xs"
                              onClick={() => setRecordToDelete(r)}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </IconButton>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* MODALE : AJOUTER UN NOUVEAU MOIS */}
      {isAddMonthOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs p-0 sm:p-4 overflow-y-auto">
          <div className="liquid-glass-sheet bg-[#12161E]/95 rounded-t-3xl sm:rounded-xl max-w-2xl w-full p-4 sm:p-6 space-y-5 max-h-[92dvh] overflow-y-auto pb-safe">
            <div className="w-10 h-1 rounded-full bg-[#2B3343] mx-auto sm:hidden" />

            <div className="flex items-center justify-between border-b border-[#222A36] pb-3">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-[#F1F5F9] font-display">
                  Nouvelles données du mois (Protégé A2F)
                </h3>
                <p className="text-xs text-[#94A3B8]">
                  Définissez librement vos Elos et vos propres écarts pour
                  chaque cadence.
                </p>
              </div>
              <IconButton
                label="Fermer"
                variant="ghost"
                size="sm"
                onClick={() => setIsAddMonthOpen(false)}
              >
                <X className="w-4 h-4" />
              </IconButton>
            </div>

            <form
              onSubmit={handleSubmitNewMonthModal}
              className="space-y-4 text-xs"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#CBD5E1] mb-1.5">
                    Mois (YYYY-MM)
                  </label>
                  <input
                    type="month"
                    required
                    value={newMonthDraft.period}
                    onChange={(e) =>
                      setNewMonthDraft((prev) => ({
                        ...prev,
                        period: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2 bg-[#07090C] border border-[#263040] rounded-xl font-mono text-[#F1F5F9] focus:outline-none focus:border-[#E5A93C]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#CBD5E1] mb-1.5">
                    Note du mois
                  </label>
                  <input
                    type="text"
                    value={newMonthDraft.notes}
                    onChange={(e) =>
                      setNewMonthDraft((prev) => ({
                        ...prev,
                        notes: e.target.value,
                      }))
                    }
                    placeholder="Ex: Liste FIDE Novembre"
                    className="w-full px-3 py-2 bg-[#07090C] border border-[#263040] rounded-xl text-[#F1F5F9] placeholder:text-[#64748B] focus:outline-none focus:border-[#E5A93C]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {(
                  [
                    {
                      label: 'Classique',
                      color: 'text-emerald-400',
                      border: 'border-emerald-500/30',
                      eloKey: 'standardElo' as const,
                      playedKey: 'standardPlayed' as const,
                      deltaKey: 'standardDelta' as const,
                      gamesKey: 'standardGamesCount' as const,
                    },
                    {
                      label: 'Rapide',
                      color: 'text-[#E5A93C]',
                      border: 'border-[#E5A93C]/30',
                      eloKey: 'rapidElo' as const,
                      playedKey: 'rapidPlayed' as const,
                      deltaKey: 'rapidDelta' as const,
                      gamesKey: 'rapidGamesCount' as const,
                    },
                    {
                      label: 'Blitz',
                      color: 'text-sky-400',
                      border: 'border-sky-400/30',
                      eloKey: 'blitzElo' as const,
                      playedKey: 'blitzPlayed' as const,
                      deltaKey: 'blitzDelta' as const,
                      gamesKey: 'blitzGamesCount' as const,
                    },
                  ]
                ).map((cad) => {
                  const played = newMonthDraft[cad.playedKey];
                  return (
                    <div
                      key={cad.label}
                      className={`p-3.5 bg-[#0D1015] border ${cad.border} rounded-xl space-y-2.5`}
                    >
                      <div className="flex items-center justify-between">
                        <span className={`font-bold ${cad.color}`}>
                          {cad.label}
                        </span>
                        <label className="inline-flex items-center gap-1.5 text-[11px] text-[#CBD5E1] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={played}
                            onChange={(e) =>
                              setNewMonthDraft((prev) => ({
                                ...prev,
                                [cad.playedKey]: e.target.checked,
                              }))
                            }
                            className="rounded border-[#263040] bg-[#07090C] text-[#E5A93C]"
                          />
                          <span>Joué</span>
                        </label>
                      </div>

                      <div>
                        <label className="block text-[11px] text-[#94A3B8] mb-1">
                          Elo du mois
                        </label>
                        <input
                          type="number"
                          required
                          value={newMonthDraft[cad.eloKey]}
                          onChange={(e) =>
                            setNewMonthDraft((prev) => ({
                              ...prev,
                              [cad.eloKey]: e.target.value,
                            }))
                          }
                          className="w-full px-2.5 py-1.5 bg-[#07090C] border border-[#263040] rounded-lg font-mono font-bold text-[#F1F5F9] focus:outline-none focus:border-[#E5A93C]"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] text-[#94A3B8] mb-1">
                            Mon écart (+/-)
                          </label>
                          <input
                            type="number"
                            step="0.1"
                            disabled={!played}
                            value={played ? newMonthDraft[cad.deltaKey] : '0'}
                            onChange={(e) =>
                              setNewMonthDraft((prev) => ({
                                ...prev,
                                [cad.deltaKey]: e.target.value,
                              }))
                            }
                            className="w-full px-2.5 py-1.5 bg-[#07090C] border border-[#263040] rounded-lg font-mono font-bold text-[#F1F5F9] disabled:opacity-40 focus:outline-none focus:border-[#E5A93C]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[#94A3B8] mb-1">
                            Parties
                          </label>
                          <input
                            type="number"
                            min={0}
                            disabled={!played}
                            value={played ? newMonthDraft[cad.gamesKey] : '0'}
                            onChange={(e) =>
                              setNewMonthDraft((prev) => ({
                                ...prev,
                                [cad.gamesKey]: e.target.value,
                              }))
                            }
                            className="w-full px-2.5 py-1.5 bg-[#07090C] border border-[#263040] rounded-lg font-mono text-[#CBD5E1] disabled:opacity-40 focus:outline-none focus:border-[#E5A93C]"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#222A36]">
                <button
                  type="button"
                  onClick={() => setIsAddMonthOpen(false)}
                  className="px-4 py-2 rounded-xl bg-[#181D27] border border-[#263040] text-xs font-semibold text-[#CBD5E1] cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>Valider avec A2F</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODALE A2F POUR ENREGISTRER / MODIFIER DES DONNÉES DU MOIS */}
      <TwoFactorChallengeModal
        isOpen={Boolean(pendingMonthlySave)}
        variant="primary"
        badgeLabel="Données du mois · Microsoft Authenticator A2F"
        title={pendingMonthlySave?.title || ''}
        subtitle={pendingMonthlySave?.subtitle || ''}
        itemLabel={pendingMonthlySave?.itemLabel}
        details={pendingMonthlySave?.details || []}
        confirmLabel="Enregistrer (A2F)"
        twoFactorAuth={twoFactorAuth}
        accountName={profile.displayName}
        onUpdateTwoFactorAuth={onUpdateTwoFactorAuth}
        onCancel={() => setPendingMonthlySave(null)}
        onVerifiedConfirm={async () => {
          if (!pendingMonthlySave) return;
          if (pendingMonthlySave.updates.length === 1) {
            const single = pendingMonthlySave.updates[0];
            await onSaveRatingRecord(single.input, single.existingId);
          } else {
            await onSaveRatingRecordsBulk(pendingMonthlySave.updates);
          }
          if (pendingMonthlySave.mode === 'add') {
            setIsAddMonthOpen(false);
          } else if (pendingMonthlySave.mode === 'single') {
            setEditingRowId(null);
            setDraftsById({});
          } else if (pendingMonthlySave.mode === 'bulk') {
            setIsBulkEditMode(false);
            setDraftsById({});
          }
          setPendingMonthlySave(null);
        }}
      />

      {/* MODALE A2F POUR SUPPRIMER UN RELEVÉ MENSUEL */}
      <TwoFactorChallengeModal
        isOpen={Boolean(recordToDelete)}
        variant="danger"
        badgeLabel="Suppression protégée · Relevé mensuel FIDE"
        title="Supprimer ce relevé mensuel FIDE ?"
        subtitle="Vous êtes sur le point de supprimer définitivement ce mois de votre historique. Code Microsoft Authenticator obligatoire."
        itemLabel={recordToDelete ? formatPeriodLabel(recordToDelete.period) : ''}
        details={
          recordToDelete
            ? [
                {
                  label: 'Période',
                  value: formatPeriodLabel(recordToDelete.period),
                },
                {
                  label: 'Elos (Std / Rap / Blz)',
                  value: `${recordToDelete.standardElo} / ${recordToDelete.rapidElo} / ${recordToDelete.blitzElo}`,
                },
                {
                  label: 'Écarts',
                  value: `Std ${recordToDelete.standardDelta} · Rap ${
                    recordToDelete.rapidDelta ?? 0
                  } · Blz ${recordToDelete.blitzDelta ?? 0}`,
                },
              ]
            : []
        }
        requireCheckbox
        checkboxLabel="Je confirme vouloir supprimer définitivement les données de ce mois."
        confirmLabel="Supprimer ce mois (A2F)"
        twoFactorAuth={twoFactorAuth}
        accountName={profile.displayName}
        onUpdateTwoFactorAuth={onUpdateTwoFactorAuth}
        onCancel={() => setRecordToDelete(null)}
        onVerifiedConfirm={async () => {
          if (!recordToDelete) return;
          await onDeleteRatingRecord(recordToDelete.id);
          setRecordToDelete(null);
        }}
      />
    </div>
  );
};
