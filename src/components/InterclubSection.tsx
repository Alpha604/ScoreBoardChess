import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Award,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Edit3,
  Filter,
  Home,
  Lock,
  MapPin,
  Plane,
  Plus,
  Search,
  Shield,
  Sparkles,
  Swords,
  Trash2,
  TrendingUp,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  FideGame,
  GameResult,
  InterclubBoard,
  InterclubBoardResult,
  InterclubMatch,
  InterclubMatchStatus,
  InterclubScoringRule,
  OpponentPlayer,
  PlayerColor,
  PlayerProfile,
  TimeControlCategory,
} from '../types/fide';
import {
  computeInterclubMatchSummary,
  formatPlayerNameLastFirst,
  FREE_GAME_TOURNAMENT_ID,
  FREE_GAME_TOURNAMENT_NAME,
  getInterclubBoardPointsFromResult,
  getOpponentEloForCadence,
  sanitizeInterclubBoard,
  sanitizeInterclubMatchPayload,
} from '../utils/fideValidation';
import { IconButton } from './IconButton';
import { TwoFactorChallengeModal } from './TwoFactorChallengeModal';

interface InterclubSectionProps {
  matches: InterclubMatch[];
  games: FideGame[];
  opponents: OpponentPlayer[];
  profile: PlayerProfile;
  onSaveMatch: (
    input: Omit<InterclubMatch, 'id' | 'ownerId'>,
    existingId?: string
  ) => Promise<void>;
  onDeleteMatch: (id: string) => Promise<void>;
  onSaveGame: (
    input: Omit<FideGame, 'id' | 'ownerId'>,
    existingId?: string
  ) => Promise<void>;
  twoFactorAuth?: PlayerProfile['twoFactorAuth'];
  accountName?: string;
  onUpdateTwoFactorAuth: (
    next: PlayerProfile['twoFactorAuth']
  ) => Promise<void>;
}

const DIVISION_PRESETS = [
  'Top 16',
  'Nationale 1',
  'Nationale 2',
  'Nationale 3',
  'Nationale 4',
  'Régionale 1',
  'Régionale 2',
  'Départementale 1',
  'Coupe de France',
  'Coupe Loubatière',
  'Critérium',
];

const BOARD_RESULT_OPTIONS: Array<{
  value: InterclubBoardResult;
  label: string;
  shortLabel: string;
}> = [
  { value: '1-0', label: 'Gain équipe (1-0)', shortLabel: '1-0' },
  { value: '1/2-1/2', label: 'Nul (½-½)', shortLabel: '½' },
  { value: '0-1', label: 'Perte équipe (0-1)', shortLabel: '0-1' },
  { value: '1F-0', label: 'Gain forfait (+:-)', shortLabel: '1F-0' },
  { value: '0-1F', label: 'Perte forfait (-:+)', shortLabel: '0-1F' },
  { value: '*', label: 'En attente (*)', shortLabel: '*' },
];

function getDefaultSeasonForDate(dateIso: string): string {
  const year = Number(dateIso.slice(0, 4)) || new Date().getFullYear();
  const month = Number(dateIso.slice(5, 7)) || 9;
  return month >= 9 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
}

function getProfileEloForCadence(
  profile: PlayerProfile,
  tc: TimeControlCategory
): number {
  if (tc === 'Rapid') return profile.rapidElo || profile.standardElo || 1500;
  if (tc === 'Blitz') return profile.blitzElo || profile.standardElo || 1500;
  return profile.standardElo || 1500;
}

function buildInitialBoards(
  count: number,
  board1Color: PlayerColor = 'White'
): InterclubBoard[] {
  const boards: InterclubBoard[] = [];
  for (let i = 0; i < count; i++) {
    const isSameAsFirst = i % 2 === 0;
    const myColor: PlayerColor = isSameAsFirst
      ? board1Color
      : board1Color === 'White'
      ? 'Black'
      : 'White';
    boards.push(
      sanitizeInterclubBoard(
        {
          boardNumber: i + 1,
          myColor,
          myPlayerName: `Échiquier ${i + 1}`,
          myPlayerElo: 0,
          isMe: false,
          opponentName: 'Adversaire',
          opponentElo: 0,
          result: '*',
          ecoCode: '',
          notes: '',
        },
        i
      )
    );
  }
  return boards;
}

function getMatchOutcome(m: InterclubMatch): 'win' | 'draw' | 'loss' | 'upcoming' {
  if (m.status === 'upcoming') return 'upcoming';
  if (m.myScore > m.opponentScore) return 'win';
  if (m.myScore < m.opponentScore) return 'loss';
  return 'draw';
}

function convertBoardResultToChessGameResult(
  boardResult: InterclubBoardResult,
  myColor: PlayerColor
): GameResult | null {
  if (boardResult === '*') return null;
  if (boardResult === '1/2-1/2') return '1/2-1/2';
  const iWon = boardResult === '1-0' || boardResult === '1F-0';
  if (myColor === 'White') {
    return iWon ? '1-0' : '0-1';
  }
  return iWon ? '0-1' : '1-0';
}

export const InterclubSection: React.FC<InterclubSectionProps> = ({
  matches,
  games,
  opponents,
  profile,
  onSaveMatch,
  onDeleteMatch,
  onSaveGame,
  twoFactorAuth,
  accountName,
  onUpdateTwoFactorAuth,
}) => {
  // Filtres
  const [seasonFilter, setSeasonFilter] = useState<string>('ALL');
  const [divisionFilter, setDivisionFilter] = useState<string>('ALL');
  const [venueFilter, setVenueFilter] = useState<'ALL' | 'HOME' | 'AWAY'>('ALL');
  const [outcomeFilter, setOutcomeFilter] = useState<
    'ALL' | 'win' | 'draw' | 'loss' | 'upcoming'
  >('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Rencontre dépliée dans la liste
  const [expandedMatchIds, setExpandedMatchIds] = useState<Record<string, boolean>>(
    () => {
      const sorted = [...matches].sort((a, b) =>
        b.datePlayed.localeCompare(a.datePlayed)
      );
      return sorted[0] ? { [sorted[0].id]: true } : {};
    }
  );

  // Modale de création / édition
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingMatchId, setEditingMatchId] = useState<string | undefined>(
    undefined
  );
  const [draft, setDraft] = useState<Omit<InterclubMatch, 'id' | 'ownerId'>>(
    () => {
      const today = new Date().toISOString().slice(0, 10);
      return {
        season: getDefaultSeasonForDate(today),
        competition: 'Interclubs Nationale',
        division: 'Nationale 3',
        round: 1,
        datePlayed: today,
        location: 'Salle du Club',
        isHome: true,
        myClubName: profile.club || 'Mon Club',
        myTeamName: `${profile.club || 'Mon Club'} 1`,
        opponentClubName: '',
        opponentTeamName: '',
        timeControl: 'Standard',
        boardCount: 8,
        scoringRule: 'ffe_3_2_1',
        myScore: 0,
        opponentScore: 0,
        matchPoints: 0,
        manualScoreOverride: false,
        status: 'completed',
        boards: buildInitialBoards(8, 'White'),
        notes: '',
      };
    }
  );
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

  // Suppression protégée A2F
  const [matchPendingDelete, setMatchPendingDelete] =
    useState<InterclubMatch | null>(null);

  const showNotice = (msg: string) => {
    setNoticeMessage(msg);
    window.setTimeout(() => setNoticeMessage(null), 4500);
  };

  // Listes de filtres dynamiques
  const availableSeasons = useMemo(() => {
    const set = new Set<string>(matches.map((m) => m.season).filter(Boolean));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [matches]);

  const availableDivisions = useMemo(() => {
    const set = new Set<string>(matches.map((m) => m.division).filter(Boolean));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [matches]);

  const filteredMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return matches
      .filter((m) => {
        if (seasonFilter !== 'ALL' && m.season !== seasonFilter) return false;
        if (divisionFilter !== 'ALL' && m.division !== divisionFilter)
          return false;
        if (venueFilter === 'HOME' && !m.isHome) return false;
        if (venueFilter === 'AWAY' && m.isHome) return false;
        if (outcomeFilter !== 'ALL' && getMatchOutcome(m) !== outcomeFilter)
          return false;
        if (q) {
          const hay = [
            m.competition,
            m.division,
            m.season,
            m.location,
            m.myClubName,
            m.myTeamName,
            m.opponentClubName,
            m.opponentTeamName,
            ...m.boards.map((b) => `${b.myPlayerName} ${b.opponentName}`),
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const d = b.datePlayed.localeCompare(a.datePlayed);
        return d !== 0 ? d : b.round - a.round;
      });
  }, [
    matches,
    seasonFilter,
    divisionFilter,
    venueFilter,
    outcomeFilter,
    searchQuery,
  ]);

  // Télémétrie complète sur les matchs filtrés
  const telemetry = useMemo(() => {
    const playedMatches = filteredMatches.filter(
      (m) => m.status !== 'upcoming'
    );
    let wins = 0;
    let draws = 0;
    let losses = 0;
    let totalFfePoints = 0;
    let totalMyBoardPts = 0;
    let totalOppBoardPts = 0;
    let myEloSum = 0;
    let myEloCount = 0;
    let oppEloSum = 0;
    let oppEloCount = 0;

    let myPersonalGames = 0;
    let myPersonalWins = 0;
    let myPersonalDraws = 0;
    let myPersonalLosses = 0;
    let myPersonalScore = 0;
    let myPersonalEloDelta = 0;

    const homeStats = { matches: 0, wins: 0, draws: 0, losses: 0, myPts: 0, oppPts: 0 };
    const awayStats = { matches: 0, wins: 0, draws: 0, losses: 0, myPts: 0, oppPts: 0 };

    const boardMap = new Map<
      number,
      {
        boardNumber: number;
        played: number;
        wins: number;
        draws: number;
        losses: number;
        points: number;
        oppEloSum: number;
        oppEloCount: number;
      }
    >();

    for (const m of playedMatches) {
      const outcome = getMatchOutcome(m);
      if (outcome === 'win') wins++;
      else if (outcome === 'draw') draws++;
      else if (outcome === 'loss') losses++;

      totalFfePoints += m.matchPoints;
      totalMyBoardPts += m.myScore;
      totalOppBoardPts += m.opponentScore;

      const bucket = m.isHome ? homeStats : awayStats;
      bucket.matches++;
      if (outcome === 'win') bucket.wins++;
      else if (outcome === 'draw') bucket.draws++;
      else if (outcome === 'loss') bucket.losses++;
      bucket.myPts += m.myScore;
      bucket.oppPts += m.opponentScore;

      for (const b of m.boards) {
        if (b.myPlayerElo > 0) {
          myEloSum += b.myPlayerElo;
          myEloCount++;
        }
        if (b.opponentElo > 0) {
          oppEloSum += b.opponentElo;
          oppEloCount++;
        }

        if (b.result !== '*') {
          const entry = boardMap.get(b.boardNumber) || {
            boardNumber: b.boardNumber,
            played: 0,
            wins: 0,
            draws: 0,
            losses: 0,
            points: 0,
            oppEloSum: 0,
            oppEloCount: 0,
          };
          entry.played++;
          if (b.myBoardPoints === 1) entry.wins++;
          else if (b.myBoardPoints === 0.5) entry.draws++;
          else entry.losses++;
          entry.points += b.myBoardPoints;
          if (b.opponentElo > 0) {
            entry.oppEloSum += b.opponentElo;
            entry.oppEloCount++;
          }
          boardMap.set(b.boardNumber, entry);

          if (b.isMe) {
            myPersonalGames++;
            if (b.myBoardPoints === 1) myPersonalWins++;
            else if (b.myBoardPoints === 0.5) myPersonalDraws++;
            else myPersonalLosses++;
            myPersonalScore += b.myBoardPoints;
            if (typeof b.eloDelta === 'number' && Number.isFinite(b.eloDelta)) {
              myPersonalEloDelta += b.eloDelta;
            }
          }
        }
      }
    }

    const boardBreakdown = Array.from(boardMap.values()).sort(
      (a, b) => a.boardNumber - b.boardNumber
    );
    const boardDiff = Math.round((totalMyBoardPts - totalOppBoardPts) * 10) / 10;
    const myAvgElo = myEloCount > 0 ? Math.round(myEloSum / myEloCount) : 0;
    const oppAvgElo = oppEloCount > 0 ? Math.round(oppEloSum / oppEloCount) : 0;

    return {
      totalCount: filteredMatches.length,
      playedCount: playedMatches.length,
      wins,
      draws,
      losses,
      winRate:
        playedMatches.length > 0
          ? Math.round((wins / playedMatches.length) * 100)
          : 0,
      totalFfePoints,
      totalMyBoardPts: Math.round(totalMyBoardPts * 10) / 10,
      totalOppBoardPts: Math.round(totalOppBoardPts * 10) / 10,
      boardDiff,
      myAvgElo,
      oppAvgElo,
      eloGap: myAvgElo > 0 && oppAvgElo > 0 ? myAvgElo - oppAvgElo : 0,
      myPersonalGames,
      myPersonalWins,
      myPersonalDraws,
      myPersonalLosses,
      myPersonalScore: Math.round(myPersonalScore * 10) / 10,
      myPersonalPct:
        myPersonalGames > 0
          ? Math.round((myPersonalScore / myPersonalGames) * 100)
          : 0,
      myPersonalEloDelta: Math.round(myPersonalEloDelta * 10) / 10,
      homeStats,
      awayStats,
      boardBreakdown,
      chronologicalPlayed: [...playedMatches].sort((a, b) => {
        const d = a.datePlayed.localeCompare(b.datePlayed);
        return d !== 0 ? d : a.round - b.round;
      }),
    };
  }, [filteredMatches]);

  // Helpers d'ouverture modale
  const openCreateModal = () => {
    const today = new Date().toISOString().slice(0, 10);
    const latestMatch = [...matches].sort((a, b) =>
      b.datePlayed.localeCompare(a.datePlayed)
    )[0];
    const baseCount = latestMatch?.boardCount || 8;
    const myClub = latestMatch?.myClubName || profile.club || 'Mon Club';
    const myTeam = latestMatch?.myTeamName || `${myClub} 1`;

    setEditingMatchId(undefined);
    setFormError(null);
    setDraft({
      season: latestMatch?.season || getDefaultSeasonForDate(today),
      competition: latestMatch?.competition || 'Interclubs Nationale',
      division: latestMatch?.division || 'Nationale 3',
      round: latestMatch ? Math.min(30, latestMatch.round + 1) : 1,
      datePlayed: today,
      location: profile.club || 'Salle du Club',
      isHome: true,
      myClubName: myClub,
      myTeamName: myTeam,
      opponentClubName: '',
      opponentTeamName: '',
      timeControl: latestMatch?.timeControl || 'Standard',
      boardCount: baseCount,
      scoringRule: latestMatch?.scoringRule || 'ffe_3_2_1',
      myScore: 0,
      opponentScore: 0,
      matchPoints: 0,
      manualScoreOverride: false,
      status: 'completed',
      boards: buildInitialBoards(baseCount, 'White').map((b, idx) => {
        const prevBoard = latestMatch?.boards[idx];
        return prevBoard
          ? {
              ...b,
              myPlayerName: prevBoard.myPlayerName,
              myPlayerElo: prevBoard.myPlayerElo,
              isMe: prevBoard.isMe,
            }
          : b;
      }),
      notes: '',
    });
    setIsModalOpen(true);
  };

  const openEditModal = (match: InterclubMatch) => {
    setEditingMatchId(match.id);
    setFormError(null);
    setDraft({
      season: match.season,
      competition: match.competition,
      division: match.division,
      round: match.round,
      datePlayed: match.datePlayed,
      location: match.location,
      isHome: match.isHome,
      myClubName: match.myClubName,
      myTeamName: match.myTeamName,
      opponentClubName: match.opponentClubName,
      opponentTeamName: match.opponentTeamName,
      timeControl: match.timeControl,
      boardCount: match.boardCount,
      scoringRule: match.scoringRule,
      myScore: match.myScore,
      opponentScore: match.opponentScore,
      matchPoints: match.matchPoints,
      manualScoreOverride: match.manualScoreOverride,
      status: match.status,
      boards: match.boards.map((b) => ({ ...b })),
      notes: match.notes,
    });
    setIsModalOpen(true);
  };

  const openDuplicateNextRoundModal = (match: InterclubMatch) => {
    const firstColorFlipped: PlayerColor =
      match.boards[0]?.myColor === 'White' ? 'Black' : 'White';
    const nextRoundDate = new Date().toISOString().slice(0, 10);

    setEditingMatchId(undefined);
    setFormError(null);
    setDraft({
      season: match.season,
      competition: match.competition,
      division: match.division,
      round: Math.min(30, match.round + 1),
      datePlayed: nextRoundDate,
      location: !match.isHome ? profile.club || 'À domicile' : 'Extérieur',
      isHome: !match.isHome,
      myClubName: match.myClubName,
      myTeamName: match.myTeamName,
      opponentClubName: '',
      opponentTeamName: '',
      timeControl: match.timeControl,
      boardCount: match.boardCount,
      scoringRule: match.scoringRule,
      myScore: 0,
      opponentScore: 0,
      matchPoints: 0,
      manualScoreOverride: false,
      status: 'completed',
      boards: match.boards.map((b, idx) => {
        const myColor: PlayerColor =
          idx % 2 === 0
            ? firstColorFlipped
            : firstColorFlipped === 'White'
            ? 'Black'
            : 'White';
        return {
          ...b,
          boardNumber: idx + 1,
          myColor,
          opponentName: 'Adversaire',
          opponentElo: 0,
          result: '*',
          myBoardPoints: 0,
          opponentBoardPoints: 0,
          eloDelta: undefined,
          ecoCode: '',
          notes: '',
        };
      }),
      notes: '',
    });
    setIsModalOpen(true);
  };

  // Recalcul dynamique du score équipe dans le brouillon
  const updateDraftBoards = (
    updater: (boards: InterclubBoard[]) => InterclubBoard[],
    overrideScoringRule?: InterclubScoringRule,
    overrideStatus?: InterclubMatchStatus
  ) => {
    setDraft((prev) => {
      const nextBoards = updater(prev.boards);
      const scoring = overrideScoringRule || prev.scoringRule;
      const status = overrideStatus || prev.status;
      const computed = computeInterclubMatchSummary(nextBoards, scoring, status);
      return {
        ...prev,
        boardCount: nextBoards.length,
        boards: nextBoards,
        ...(prev.manualScoreOverride
          ? {}
          : {
              myScore: computed.myScore,
              opponentScore: computed.opponentScore,
              matchPoints: computed.matchPoints,
            }),
      };
    });
  };

  const handleChangeBoardCount = (newCountRaw: number) => {
    const newCount = Math.max(1, Math.min(16, Math.round(newCountRaw || 8)));
    updateDraftBoards((prevBoards) => {
      const firstColor = prevBoards[0]?.myColor || 'White';
      const next: InterclubBoard[] = [];
      for (let i = 0; i < newCount; i++) {
        if (prevBoards[i]) {
          next.push({ ...prevBoards[i], boardNumber: i + 1 });
        } else {
          const isSameAsFirst = i % 2 === 0;
          const myColor: PlayerColor = isSameAsFirst
            ? firstColor
            : firstColor === 'White'
            ? 'Black'
            : 'White';
          next.push(
            sanitizeInterclubBoard(
              {
                boardNumber: i + 1,
                myColor,
                myPlayerName: `Échiquier ${i + 1}`,
                myPlayerElo: 0,
                isMe: false,
                opponentName: 'Adversaire',
                opponentElo: 0,
                result: '*',
                ecoCode: '',
                notes: '',
              },
              i
            )
          );
        }
      }
      return next;
    });
  };

  const handleAlternateColors = (board1Color: PlayerColor) => {
    updateDraftBoards((prevBoards) =>
      prevBoards.map((b, idx) => ({
        ...b,
        myColor:
          idx % 2 === 0
            ? board1Color
            : board1Color === 'White'
            ? 'Black'
            : 'White',
      }))
    );
  };

  const handleToggleIsMeOnBoard = (idx: number) => {
    updateDraftBoards((prevBoards) =>
      prevBoards.map((b, i) => {
        if (i !== idx) return b;
        const nextIsMe = !b.isMe;
        if (nextIsMe) {
          const myCadenceElo = getProfileEloForCadence(
            profile,
            draft.timeControl
          );
          return {
            ...b,
            isMe: true,
            myPlayerName: profile.displayName || b.myPlayerName,
            myPlayerElo: myCadenceElo > 0 ? myCadenceElo : b.myPlayerElo,
          };
        }
        return { ...b, isMe: false };
      })
    );
  };

  const handleBoardResultChange = (
    idx: number,
    nextResult: InterclubBoardResult
  ) => {
    const pts = getInterclubBoardPointsFromResult(nextResult);
    updateDraftBoards((prevBoards) =>
      prevBoards.map((b, i) =>
        i === idx
          ? {
              ...b,
              result: nextResult,
              myBoardPoints: pts.myBoardPoints,
              opponentBoardPoints: pts.opponentBoardPoints,
            }
          : b
      )
    );
  };

  const handleOpponentNameInput = (idx: number, val: string) => {
    const matched = opponents.find(
      (o) =>
        formatPlayerNameLastFirst(o.name).toLowerCase() ===
          val.trim().toLowerCase() ||
        o.name.trim().toLowerCase() === val.trim().toLowerCase()
    );
    updateDraftBoards((prevBoards) =>
      prevBoards.map((b, i) => {
        if (i !== idx) return b;
        const nextOppElo = matched
          ? getOpponentEloForCadence(matched, draft.timeControl)
          : b.opponentElo;
        return {
          ...b,
          opponentName: val,
          opponentElo: nextOppElo > 0 ? nextOppElo : b.opponentElo,
        };
      })
    );
  };

  // Mise à jour rapide directe d'un résultat d'échiquier sans ouvrir toute la modale
  const handleQuickInlineBoardResult = async (
    match: InterclubMatch,
    boardIndex: number,
    nextResult: InterclubBoardResult
  ) => {
    if (match.status === 'archived') return;
    const pts = getInterclubBoardPointsFromResult(nextResult);
    const nextBoards = match.boards.map((b, idx) =>
      idx === boardIndex
        ? {
            ...b,
            result: nextResult,
            myBoardPoints: pts.myBoardPoints,
            opponentBoardPoints: pts.opponentBoardPoints,
          }
        : b
    );
    const nextStatus: InterclubMatchStatus =
      match.status === 'upcoming' && nextResult !== '*'
        ? 'completed'
        : match.status;
    const computed = computeInterclubMatchSummary(
      nextBoards,
      match.scoringRule,
      nextStatus
    );

    await onSaveMatch(
      {
        ...match,
        status: nextStatus,
        boards: nextBoards,
        ...(match.manualScoreOverride
          ? {}
          : {
              myScore: computed.myScore,
              opponentScore: computed.opponentScore,
              matchPoints: computed.matchPoints,
            }),
      },
      match.id
    );
    showNotice(
      `Échiquier #${boardIndex + 1} mis à jour (${nextResult}) pour R${match.round}.`
    );
  };

  // Envoyer la partie personnelle (`isMe`) vers la liste des parties FIDE
  const isBoardAlreadyInFideGames = (
    match: InterclubMatch,
    board: InterclubBoard
  ): boolean => {
    const oppLower = formatPlayerNameLastFirst(board.opponentName).toLowerCase();
    return games.some(
      (g) =>
        g.datePlayed === match.datePlayed &&
        formatPlayerNameLastFirst(g.opponentName).toLowerCase() === oppLower
    );
  };

  const handleLogMyBoardToFideGames = async (
    match: InterclubMatch,
    board: InterclubBoard
  ) => {
    const chessResult = convertBoardResultToChessGameResult(
      board.result,
      board.myColor
    );
    if (!chessResult) {
      showNotice(
        'Saisissez d’abord un résultat (1-0, ½-½ ou 0-1) avant de l’ajouter aux parties FIDE.'
      );
      return;
    }

    const matchedOpp = opponents.find(
      (o) =>
        formatPlayerNameLastFirst(o.name).toLowerCase() ===
        formatPlayerNameLastFirst(board.opponentName).toLowerCase()
    );

    const playerElo =
      board.myPlayerElo > 0
        ? board.myPlayerElo
        : getProfileEloForCadence(profile, match.timeControl);

    await onSaveGame({
      tournamentId: FREE_GAME_TOURNAMENT_ID,
      tournamentName: `${match.competition} · ${match.division} (${FREE_GAME_TOURNAMENT_NAME})`,
      round: match.round,
      datePlayed: match.datePlayed,
      timeControl: match.timeControl,
      playerColor: board.myColor,
      playerElo,
      opponentId: matchedOpp?.id,
      opponentName: board.opponentName,
      opponentFideId: matchedOpp?.fideId || '',
      opponentFfeId: matchedOpp?.ffeId || '',
      opponentTitle: matchedOpp?.title || 'None',
      opponentElo: board.opponentElo,
      opponentEloUnknown: board.opponentElo <= 0,
      opponentFederation: matchedOpp?.federation || 'FRA',
      result: chessResult,
      playerScore: board.myBoardPoints,
      eloChange: typeof board.eloDelta === 'number' ? board.eloDelta : 0,
      kFactorUsed: profile.kFactor || 20,
      ecoCode: board.ecoCode || '',
      openingName: '',
      movesCount: 0,
      termination:
        board.result === '1F-0' || board.result === '0-1F'
          ? 'Time Forfeit'
          : board.result === '1/2-1/2'
          ? 'Agreement'
          : 'Resignation',
      pgn: '',
      chessComUrl: '',
      keyMomentNote:
        board.notes ||
        `Interclub ${match.division} R${match.round} · Échiquier #${board.boardNumber} (${match.myTeamName} vs ${match.opponentTeamName})`,
    });

    showNotice(
      `Votre partie échiquier #${board.boardNumber} contre ${formatPlayerNameLastFirst(
        board.opponentName
      )} a été enregistrée dans vos Parties classées FIDE.`
    );
  };

  const handleSubmitModal = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!draft.opponentClubName.trim() && !draft.opponentTeamName.trim()) {
      setFormError('Indiquez au moins le nom du club ou de l’équipe adverse.');
      return;
    }

    const oppClub =
      draft.opponentClubName.trim() || draft.opponentTeamName.trim();
    const oppTeam =
      draft.opponentTeamName.trim() || draft.opponentClubName.trim();

    const sanitized = sanitizeInterclubMatchPayload(profile.uid, {
      ...draft,
      opponentClubName: oppClub,
      opponentTeamName: oppTeam,
    });

    setIsSaving(true);
    try {
      await onSaveMatch(sanitized, editingMatchId);
      setIsModalOpen(false);
      showNotice(
        editingMatchId
          ? `Rencontre R${sanitized.round} vs ${sanitized.opponentTeamName} mise à jour.`
          : `Rencontre R${sanitized.round} vs ${sanitized.opponentTeamName} ajoutée.`
      );
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Impossible d’enregistrer cette rencontre Interclub.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleExportCsv = () => {
    const header = [
      'Saison',
      'Competition',
      'Division',
      'Ronde',
      'Date',
      'Lieu',
      'Dom/Ext',
      'Mon Equipe',
      'Equipe Adverse',
      'Score Equipe',
      'Score Adverse',
      'Pts FFE',
      'Echiquier',
      'Couleur',
      'Mon Joueur',
      'Mon Elo',
      'Adversaire',
      'Elo Adv',
      'Resultat',
      'ECO',
    ].join(';');

    const rows: string[] = [];
    for (const m of filteredMatches) {
      for (const b of m.boards) {
        rows.push(
          [
            m.season,
            `"${m.competition.replace(/"/g, '""')}"`,
            `"${m.division.replace(/"/g, '""')}"`,
            m.round,
            m.datePlayed,
            `"${m.location.replace(/"/g, '""')}"`,
            m.isHome ? 'Domicile' : 'Exterieur',
            `"${m.myTeamName.replace(/"/g, '""')}"`,
            `"${m.opponentTeamName.replace(/"/g, '""')}"`,
            m.myScore,
            m.opponentScore,
            m.matchPoints,
            b.boardNumber,
            b.myColor === 'White' ? 'Blancs' : 'Noirs',
            `"${b.myPlayerName.replace(/"/g, '""')}"`,
            b.myPlayerElo || '',
            `"${b.opponentName.replace(/"/g, '""')}"`,
            b.opponentElo || '',
            b.result,
            b.ecoCode || '',
          ].join(';')
        );
      }
    }

    const csvContent = `\uFEFF${header}\n${rows.join('\n')}`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `interclubs_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showNotice('Feuilles de matchs Interclubs exportées en .CSV.');
  };

  return (
    <div className="space-y-6">
      {/* En-tête de section */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#222A36] pb-4">
        <div>
          <h1 className="font-display text-2xl sm:text-[26px] font-bold uppercase tracking-tight text-[#F1F5F9] flex items-center gap-2.5">
            <Shield className="w-6 h-6 text-[#E5A93C] shrink-0" />
            <span>Interclubs &amp; Matchs par Équipe</span>
          </h1>
          <p className="text-xs text-[#94A3B8] mt-1">
            Feuilles de match échiquier par échiquier, calcul automatique des scores FFE (3/2/1), statistiques par table et synchronisation Cloud Firestore.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <IconButton
            variant="surface"
            size="md"
            label="Exporter les feuilles de match (.CSV)"
            disabled={filteredMatches.length === 0}
            onClick={handleExportCsv}
          >
            <Download className="w-4 h-4" />
          </IconButton>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#05120D] text-xs font-bold shadow-[0_1px_14px_rgba(16,185,129,0.28)] transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Nouvelle rencontre</span>
          </button>
        </div>
      </div>

      {noticeMessage && (
        <div className="p-3.5 bg-[#181D27] border border-emerald-500/40 rounded-xl flex items-center justify-between gap-3 text-xs font-semibold text-emerald-300">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{noticeMessage}</span>
          </div>
          <IconButton
            variant="ghost"
            size="xs"
            label="Fermer"
            onClick={() => setNoticeMessage(null)}
          >
            <X className="w-3.5 h-3.5" />
          </IconButton>
        </div>
      )}

      {/* Bandeau KPI Télémétrie Saison (6 cellules séparées par hairlines) */}
      <div className="ind-panel overflow-hidden">
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 divide-y md:divide-y-0 md:divide-x divide-[#222A36]">
          <div className="p-4">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#64748B]">
              Rencontres
            </div>
            <div className="font-mono text-2xl font-bold text-[#F1F5F9] tabular-nums mt-1">
              {telemetry.playedCount}
              {telemetry.totalCount > telemetry.playedCount && (
                <span className="text-xs font-normal text-[#94A3B8] ml-1.5">
                  / {telemetry.totalCount}
                </span>
              )}
            </div>
            <div className="text-[11px] text-[#94A3B8] mt-1">
              {telemetry.totalCount - telemetry.playedCount > 0
                ? `${telemetry.totalCount - telemetry.playedCount} à venir`
                : 'Toutes disputées'}
            </div>
          </div>

          <div className="p-4">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#64748B]">
              Bilan Équipe
            </div>
            <div className="font-mono text-xl font-bold tabular-nums mt-1 flex items-center gap-1.5">
              <span className="text-emerald-400">{telemetry.wins}V</span>
              <span className="text-[#475569]">·</span>
              <span className="text-[#E5A93C]">{telemetry.draws}N</span>
              <span className="text-[#475569]">·</span>
              <span className="text-rose-400">{telemetry.losses}D</span>
            </div>
            <div className="text-[11px] text-[#94A3B8] mt-1 font-mono tabular-nums">
              {telemetry.winRate}% de victoires
            </div>
          </div>

          <div className="p-4">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#64748B]">
              Points Match FFE
            </div>
            <div className="font-mono text-2xl font-bold text-[#E5A93C] tabular-nums mt-1">
              {telemetry.totalFfePoints}
              <span className="text-xs font-normal text-[#94A3B8] ml-1">pts</span>
            </div>
            <div className="text-[11px] text-[#94A3B8] mt-1 font-mono tabular-nums">
              Moy.{' '}
              {telemetry.playedCount > 0
                ? (telemetry.totalFfePoints / telemetry.playedCount).toFixed(2)
                : '0.00'}{' '}
              / match
            </div>
          </div>

          <div className="p-4">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#64748B]">
              Diff. Échiquiers
            </div>
            <div
              className={`font-mono text-2xl font-bold tabular-nums mt-1 ${
                telemetry.boardDiff > 0
                  ? 'text-emerald-400'
                  : telemetry.boardDiff < 0
                  ? 'text-rose-400'
                  : 'text-[#F1F5F9]'
              }`}
            >
              {telemetry.boardDiff > 0
                ? `+${telemetry.boardDiff}`
                : telemetry.boardDiff}
            </div>
            <div className="text-[11px] text-[#94A3B8] mt-1 font-mono tabular-nums">
              {telemetry.totalMyBoardPts} – {telemetry.totalOppBoardPts} pts tables
            </div>
          </div>

          <div className="p-4">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#64748B]">
              Elo Moy. Tables
            </div>
            <div className="font-mono text-xl font-bold text-[#F1F5F9] tabular-nums mt-1">
              {telemetry.myAvgElo || '—'}
              <span className="text-xs font-normal text-[#64748B] mx-1">vs</span>
              <span className="text-sky-400">{telemetry.oppAvgElo || '—'}</span>
            </div>
            <div className="text-[11px] font-mono tabular-nums mt-1 text-[#94A3B8]">
              Écart{' '}
              <span
                className={
                  telemetry.eloGap >= 0 ? 'text-emerald-400' : 'text-[#E5A93C]'
                }
              >
                {telemetry.eloGap >= 0
                  ? `+${telemetry.eloGap}`
                  : telemetry.eloGap}
              </span>
            </div>
          </div>

          <div className="p-4">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#64748B] flex items-center gap-1">
              <UserCheck className="w-3 h-3 text-emerald-400" />
              <span>Mon Score Perso</span>
            </div>
            <div className="font-mono text-2xl font-bold text-emerald-400 tabular-nums mt-1">
              {telemetry.myPersonalScore}/{telemetry.myPersonalGames}
              <span className="text-xs text-[#94A3B8] ml-1.5">
                ({telemetry.myPersonalPct}%)
              </span>
            </div>
            <div className="text-[11px] font-mono text-[#94A3B8] tabular-nums mt-1">
              +{telemetry.myPersonalWins} ={telemetry.myPersonalDraws} -
              {telemetry.myPersonalLosses}
              {telemetry.myPersonalEloDelta !== 0 && (
                <span
                  className={`ml-1.5 font-bold ${
                    telemetry.myPersonalEloDelta >= 0
                      ? 'text-emerald-400'
                      : 'text-rose-400'
                  }`}
                >
                  {telemetry.myPersonalEloDelta >= 0
                    ? `+${telemetry.myPersonalEloDelta}`
                    : telemetry.myPersonalEloDelta}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Barre de filtres */}
      <div className="ind-panel p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="inline-flex items-center gap-1.5 text-[#94A3B8] font-mono mr-1">
            <Filter className="w-3.5 h-3.5 text-[#E5A93C]" />
            <span>Filtres</span>
          </div>

          <select
            value={seasonFilter}
            onChange={(e) => setSeasonFilter(e.target.value)}
            aria-label="Filtrer par saison"
            className="ind-input px-3 py-1.5 rounded-lg text-xs font-mono"
          >
            <option value="ALL">Toutes saisons</option>
            {availableSeasons.map((s) => (
              <option key={s} value={s}>
                Saison {s}
              </option>
            ))}
          </select>

          <select
            value={divisionFilter}
            onChange={(e) => setDivisionFilter(e.target.value)}
            aria-label="Filtrer par division"
            className="ind-input px-3 py-1.5 rounded-lg text-xs"
          >
            <option value="ALL">Toutes divisions</option>
            {availableDivisions.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <div className="inline-flex rounded-lg bg-[#0D1015] border border-[#222A36] p-0.5">
            {(
              [
                { id: 'ALL', label: 'Tous' },
                { id: 'HOME', label: 'Domicile' },
                { id: 'AWAY', label: 'Extérieur' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setVenueFilter(opt.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  venueFilter === opt.id
                    ? 'bg-[#1E2532] text-[#F1F5F9]'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <select
            value={outcomeFilter}
            onChange={(e) =>
              setOutcomeFilter(
                e.target.value as 'ALL' | 'win' | 'draw' | 'loss' | 'upcoming'
              )
            }
            aria-label="Filtrer par résultat"
            className="ind-input px-3 py-1.5 rounded-lg text-xs"
          >
            <option value="ALL">Toutes issues</option>
            <option value="win">Victoires uniquement</option>
            <option value="draw">Matchs nuls</option>
            <option value="loss">Défaites</option>
            <option value="upcoming">À venir</option>
          </select>
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Club adverse, joueur, ville..."
            className="ind-input w-full pl-8 pr-8 py-1.5 rounded-lg text-xs"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Effacer la recherche"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#F1F5F9] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Télémétrie Graphique : Rendement par échiquier & Domicile vs Extérieur */}
      {filteredMatches.length > 0 && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Performance par numéro d'échiquier */}
          <div className="xl:col-span-7 ind-panel overflow-hidden">
            <div className="px-5 py-3.5 ind-panel-header flex items-center justify-between">
              <h2 className="font-display text-xs sm:text-sm font-bold uppercase tracking-wider text-[#F1F5F9] flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-400" />
                <span>Rendement par numéro d&apos;échiquier</span>
              </h2>
              <span className="text-[11px] font-mono text-[#94A3B8]">
                {telemetry.boardBreakdown.length} table(s) active(s)
              </span>
            </div>

            {telemetry.boardBreakdown.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#64748B]">
                Complétez au moins une rencontre pour analyser les performances par échiquier.
              </div>
            ) : (
              <div className="p-4 sm:p-5 space-y-2.5">
                {telemetry.boardBreakdown.map((row) => {
                  const pct =
                    row.played > 0
                      ? Math.round((row.points / row.played) * 100)
                      : 0;
                  const wPct = row.played > 0 ? (row.wins / row.played) * 100 : 0;
                  const dPct =
                    row.played > 0 ? (row.draws / row.played) * 100 : 0;
                  const lPct =
                    row.played > 0 ? (row.losses / row.played) * 100 : 0;
                  const avgOpp =
                    row.oppEloCount > 0
                      ? Math.round(row.oppEloSum / row.oppEloCount)
                      : 0;

                  return (
                    <div
                      key={row.boardNumber}
                      className="grid grid-cols-12 items-center gap-3 text-xs"
                    >
                      <div className="col-span-3 sm:col-span-2 font-mono font-bold text-[#F1F5F9] flex items-center gap-1.5">
                        <span className="w-6 h-6 rounded-md bg-[#181D27] border border-[#263040] inline-flex items-center justify-center text-[11px] text-[#E5A93C]">
                          #{row.boardNumber}
                        </span>
                        <span className="hidden sm:inline text-[#94A3B8] font-normal text-[11px]">
                          {avgOpp > 0 ? `${avgOpp}` : ''}
                        </span>
                      </div>

                      <div className="col-span-6 sm:col-span-7">
                        <div className="h-2.5 rounded-md bg-[#0D1015] border border-[#222A36] overflow-hidden flex">
                          {wPct > 0 && (
                            <div
                              style={{ width: `${wPct}%` }}
                              className="bg-emerald-500 h-full"
                              title={`${row.wins} victoire(s)`}
                            />
                          )}
                          {dPct > 0 && (
                            <div
                              style={{ width: `${dPct}%` }}
                              className="bg-[#E5A93C] h-full"
                              title={`${row.draws} nulle(s)`}
                            />
                          )}
                          {lPct > 0 && (
                            <div
                              style={{ width: `${lPct}%` }}
                              className="bg-rose-500 h-full"
                              title={`${row.losses} défaite(s)`}
                            />
                          )}
                        </div>
                      </div>

                      <div className="col-span-3 text-right font-mono tabular-nums">
                        <span className="font-bold text-[#F1F5F9]">
                          {row.points}/{row.played}
                        </span>
                        <span
                          className={`ml-1.5 text-[11px] ${
                            pct >= 60
                              ? 'text-emerald-400'
                              : pct >= 45
                              ? 'text-[#E5A93C]'
                              : 'text-rose-400'
                          }`}
                        >
                          {pct}%
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Domicile vs Extérieur & Séquence des rondes */}
          <div className="xl:col-span-5 ind-panel overflow-hidden flex flex-col justify-between">
            <div>
              <div className="px-5 py-3.5 ind-panel-header flex items-center justify-between">
                <h2 className="font-display text-xs sm:text-sm font-bold uppercase tracking-wider text-[#F1F5F9] flex items-center gap-2">
                  <ArrowLeftRight className="w-4 h-4 text-sky-400" />
                  <span>Domicile vs Extérieur</span>
                </h2>
                <span className="text-[11px] font-mono text-[#94A3B8]">
                  Dynamique saison
                </span>
              </div>

              <div className="grid grid-cols-2 divide-x divide-[#222A36] border-b border-[#222A36]">
                <div className="p-4 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                    <Home className="w-3.5 h-3.5" />
                    <span>À domicile ({telemetry.homeStats.matches})</span>
                  </div>
                  <div className="font-mono text-lg font-bold text-[#F1F5F9] tabular-nums">
                    +{telemetry.homeStats.wins} ={telemetry.homeStats.draws} -
                    {telemetry.homeStats.losses}
                  </div>
                  <div className="text-[11px] font-mono text-[#94A3B8] tabular-nums">
                    Tables : {telemetry.homeStats.myPts} –{' '}
                    {telemetry.homeStats.oppPts}
                  </div>
                </div>

                <div className="p-4 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-400">
                    <Plane className="w-3.5 h-3.5" />
                    <span>À l&apos;extérieur ({telemetry.awayStats.matches})</span>
                  </div>
                  <div className="font-mono text-lg font-bold text-[#F1F5F9] tabular-nums">
                    +{telemetry.awayStats.wins} ={telemetry.awayStats.draws} -
                    {telemetry.awayStats.losses}
                  </div>
                  <div className="text-[11px] font-mono text-[#94A3B8] tabular-nums">
                    Tables : {telemetry.awayStats.myPts} –{' '}
                    {telemetry.awayStats.oppPts}
                  </div>
                </div>
              </div>
            </div>

            {/* Série chronologique des rondes */}
            <div className="p-4 space-y-2.5">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[#64748B]">
                Série des rencontres jouées
              </div>
              {telemetry.chronologicalPlayed.length === 0 ? (
                <div className="text-xs text-[#64748B]">
                  Aucune rencontre terminée dans la sélection.
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {telemetry.chronologicalPlayed.map((m) => {
                    const out = getMatchOutcome(m);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          setExpandedMatchIds((prev) => ({
                            ...prev,
                            [m.id]: true,
                          }))
                        }
                        className={`px-2.5 py-1.5 rounded-lg border text-left font-mono text-[11px] tabular-nums transition-colors cursor-pointer ${
                          out === 'win'
                            ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300'
                            : out === 'draw'
                            ? 'bg-[#E5A93C]/12 border-[#E5A93C]/35 text-[#F5CC7B]'
                            : 'bg-rose-500/12 border-rose-500/35 text-rose-300'
                        }`}
                      >
                        <div className="font-bold">
                          R{m.round} · {m.myScore}-{m.opponentScore}
                        </div>
                        <div className="text-[10px] opacity-80 truncate max-w-[110px]">
                          {m.opponentClubName}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Liste des rencontres Interclub */}
      {filteredMatches.length === 0 ? (
        <div className="ind-panel p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-[#181D27] border border-[#263040] flex items-center justify-center mx-auto">
            <Users className="w-6 h-6 text-[#E5A93C]" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h3 className="font-display text-base font-bold text-[#F1F5F9]">
              {matches.length === 0
                ? 'Aucune rencontre Interclub enregistrée'
                : 'Aucune rencontre ne correspond aux filtres'}
            </h3>
            <p className="text-xs text-[#94A3B8]">
              {matches.length === 0
                ? 'Saisissez vos matchs par équipe (Nationale, Régionale, Coupe...) avec la feuille de match échiquier par échiquier.'
                : 'Modifiez vos filtres de saison, division ou recherche pour afficher vos rencontres.'}
            </p>
          </div>
          {matches.length === 0 && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#05120D] text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Créer ma première rencontre</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {filteredMatches.map((m) => {
            const isExpanded = Boolean(expandedMatchIds[m.id]);
            const outcome = getMatchOutcome(m);
            const isArchived = m.status === 'archived';
            const computed = computeInterclubMatchSummary(
              m.boards,
              m.scoringRule,
              m.status
            );
            const myPersonalBoard = m.boards.find((b) => b.isMe);

            const outcomeLabel =
              outcome === 'win'
                ? 'VICTOIRE'
                : outcome === 'draw'
                ? 'MATCH NUL'
                : outcome === 'loss'
                ? 'DÉFAITE'
                : 'À VENIR';

            const outcomeTone =
              outcome === 'win'
                ? 'text-emerald-400 border-emerald-500/35 bg-emerald-500/10'
                : outcome === 'draw'
                ? 'text-[#E5A93C] border-[#E5A93C]/35 bg-[#E5A93C]/10'
                : outcome === 'loss'
                ? 'text-rose-400 border-rose-500/35 bg-rose-500/10'
                : 'text-sky-400 border-sky-500/35 bg-sky-500/10';

            return (
              <div key={m.id} className="ind-panel overflow-hidden">
                {/* En-tête de la carte Rencontre */}
                <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                      <span className="px-2 py-0.5 rounded-md bg-[#181D27] border border-[#263040] font-bold text-[#E5A93C]">
                        R{m.round}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md border font-bold ${outcomeTone}`}
                      >
                        {outcomeLabel}
                      </span>
                      {isArchived && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#181D27] border border-[#263040] text-[#94A3B8]">
                          <Lock className="w-3 h-3" />
                          <span>Archivé</span>
                        </span>
                      )}
                      <span className="text-[#CBD5E1] font-semibold">
                        {m.division}
                      </span>
                      <span className="text-[#3A4558]">·</span>
                      <span className="text-[#94A3B8]">{m.season}</span>
                      <span className="text-[#3A4558]">·</span>
                      <span className="inline-flex items-center gap-1 text-[#94A3B8]">
                        <Calendar className="w-3 h-3" />
                        {m.datePlayed}
                      </span>
                      <span className="text-[#3A4558]">·</span>
                      <span className="inline-flex items-center gap-1 text-[#94A3B8]">
                        {m.isHome ? (
                          <Home className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Plane className="w-3 h-3 text-sky-400" />
                        )}
                        {m.isHome ? 'Domicile' : 'Extérieur'} ({m.location})
                      </span>
                    </div>

                    {/* Affichage face-à-face des équipes */}
                    <div className="flex flex-wrap items-center gap-3 pt-0.5">
                      <div className="min-w-0">
                        <div className="font-display text-base sm:text-lg font-bold text-[#F1F5F9] truncate">
                          {m.myTeamName}
                        </div>
                        <div className="text-[11px] font-mono text-[#94A3B8] tabular-nums">
                          {m.myClubName} · Moy. {computed.myAvgElo || '—'}
                        </div>
                      </div>

                      <div className="px-3.5 py-1.5 rounded-lg bg-[#0D1015] border border-[#263040] font-mono text-lg sm:text-xl font-bold tabular-nums flex items-center gap-2 shrink-0">
                        <span
                          className={
                            outcome === 'win'
                              ? 'text-emerald-400'
                              : outcome === 'loss'
                              ? 'text-rose-400'
                              : 'text-[#F1F5F9]'
                          }
                        >
                          {m.myScore}
                        </span>
                        <span className="text-[#475569] text-sm">-</span>
                        <span className="text-[#CBD5E1]">
                          {m.opponentScore}
                        </span>
                        {m.status !== 'upcoming' && (
                          <span className="ml-1.5 pl-2 border-l border-[#222A36] text-xs text-[#E5A93C]">
                            {m.matchPoints} pt{m.matchPoints > 1 ? 's' : ''}
                          </span>
                        )}
                      </div>

                      <div className="min-w-0">
                        <div className="font-display text-base sm:text-lg font-bold text-[#CBD5E1] truncate">
                          {m.opponentTeamName}
                        </div>
                        <div className="text-[11px] font-mono text-[#94A3B8] tabular-nums">
                          {m.opponentClubName} · Moy. {computed.oppAvgElo || '—'}
                        </div>
                      </div>
                    </div>

                    {/* Encart rapide pour l'échiquier personnel de l'utilisateur */}
                    {myPersonalBoard && (
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#CBD5E1] pt-1">
                        <span className="inline-flex items-center gap-1 text-emerald-400 font-bold">
                          <UserCheck className="w-3.5 h-3.5" />
                          Mon échiquier #{myPersonalBoard.boardNumber}
                        </span>
                        <span className="text-[#3A4558]">·</span>
                        <span>
                          {myPersonalBoard.myColor === 'White'
                            ? 'Blancs'
                            : 'Noirs'}
                        </span>
                        <span className="text-[#3A4558]">·</span>
                        <span>
                          vs{' '}
                          <strong className="text-[#F1F5F9]">
                            {formatPlayerNameLastFirst(
                              myPersonalBoard.opponentName
                            )}
                          </strong>
                          {myPersonalBoard.opponentElo > 0
                            ? ` (${myPersonalBoard.opponentElo})`
                            : ''}
                        </span>
                        <span className="text-[#3A4558]">·</span>
                        <span
                          className={`font-bold ${
                            myPersonalBoard.myBoardPoints === 1
                              ? 'text-emerald-400'
                              : myPersonalBoard.myBoardPoints === 0.5
                              ? 'text-[#E5A93C]'
                              : myPersonalBoard.result === '*'
                              ? 'text-[#94A3B8]'
                              : 'text-rose-400'
                          }`}
                        >
                          {myPersonalBoard.result}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Boutons d'action */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedMatchIds((prev) => ({
                          ...prev,
                          [m.id]: !prev[m.id],
                        }))
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#181D27] hover:bg-[#1E2532] border border-[#263040] text-xs font-semibold text-[#F1F5F9] cursor-pointer"
                    >
                      <span>
                        {isExpanded
                          ? 'Masquer la feuille'
                          : `Feuille (${m.boards.length})`}
                      </span>
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>

                    <IconButton
                      variant="surface"
                      size="md"
                      label="Préparer la ronde suivante à partir de cette équipe"
                      onClick={() => openDuplicateNextRoundModal(m)}
                    >
                      <Copy className="w-4 h-4" />
                    </IconButton>

                    {!isArchived && (
                      <IconButton
                        variant="surface"
                        size="md"
                        label="Modifier la rencontre et les compositions"
                        onClick={() => openEditModal(m)}
                      >
                        <Edit3 className="w-4 h-4" />
                      </IconButton>
                    )}

                    <IconButton
                      variant="danger"
                      size="md"
                      label="Supprimer cette rencontre (A2F)"
                      onClick={() => setMatchPendingDelete(m)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </IconButton>
                  </div>
                </div>

                {/* Feuille de Match Dépliée */}
                {isExpanded && (
                  <div className="border-t border-[#222A36] bg-[#0D1015]">
                    <div className="px-4 sm:px-5 py-2.5 bg-[#151A24] border-b border-[#222A36] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#94A3B8]">
                      <div>
                        {m.competition} · Cadence{' '}
                        <span className="text-[#F1F5F9]">
                          {m.timeControl === 'Standard'
                            ? 'Classique'
                            : m.timeControl === 'Rapid'
                            ? 'Rapide'
                            : 'Blitz'}
                        </span>{' '}
                        · Barème{' '}
                        <span className="text-[#E5A93C]">
                          {m.scoringRule === 'ffe_3_2_1'
                            ? 'FFE 3 / 2 / 1'
                            : '2 / 1 / 0'}
                        </span>
                        {m.manualScoreOverride && (
                          <span className="ml-2 text-[#E5A93C]">
                            (Score ajusté manuellement)
                          </span>
                        )}
                      </div>
                      <div>{m.boards.length} échiquiers</div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-[#222A36] text-[10px] font-mono uppercase tracking-wider text-[#64748B]">
                            <th className="py-2.5 pl-4 pr-2 w-12">Éch.</th>
                            <th className="py-2.5 px-2 w-14">Coul.</th>
                            <th className="py-2.5 px-2">Joueur Équipe</th>
                            <th className="py-2.5 px-2 text-right w-16">Elo</th>
                            <th className="py-2.5 px-3 text-center">Score</th>
                            <th className="py-2.5 px-2">Adversaire</th>
                            <th className="py-2.5 px-2 text-right w-16">Elo</th>
                            <th className="py-2.5 px-2 w-16">ECO</th>
                            <th className="py-2.5 pl-2 pr-4 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#1C222D]">
                          {m.boards.map((b, bIdx) => {
                            const alreadyLogged =
                              b.isMe && isBoardAlreadyInFideGames(m, b);
                            return (
                              <tr
                                key={`${m.id}_b_${b.boardNumber}`}
                                className={`transition-colors ${
                                  b.isMe
                                    ? 'bg-emerald-500/[0.06] hover:bg-emerald-500/[0.1]'
                                    : 'hover:bg-[#141922]'
                                }`}
                              >
                                <td className="py-2.5 pl-4 pr-2 font-mono font-bold text-[#94A3B8]">
                                  #{b.boardNumber}
                                </td>

                                <td className="py-2.5 px-2">
                                  <span
                                    className={`inline-flex items-center justify-center w-6 h-6 rounded-md border font-mono text-[10px] font-bold ${
                                      b.myColor === 'White'
                                        ? 'bg-[#F1F5F9] text-[#07090C] border-white/60'
                                        : 'bg-[#07090C] text-[#CBD5E1] border-[#36445A]'
                                    }`}
                                    title={
                                      b.myColor === 'White'
                                        ? 'Mon équipe a les Blancs'
                                        : 'Mon équipe a les Noirs'
                                    }
                                  >
                                    {b.myColor === 'White' ? 'B' : 'N'}
                                  </span>
                                </td>

                                <td className="py-2.5 px-2 font-semibold text-[#F1F5F9]">
                                  <div className="flex items-center gap-1.5">
                                    {b.isMe && (
                                      <span
                                        title="Votre partie"
                                        className="inline-flex shrink-0"
                                      >
                                        <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
                                      </span>
                                    )}
                                    <span className="truncate max-w-[180px]">
                                      {formatPlayerNameLastFirst(b.myPlayerName)}
                                    </span>
                                  </div>
                                </td>

                                <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#CBD5E1]">
                                  {b.myPlayerElo > 0 ? b.myPlayerElo : '—'}
                                </td>

                                {/* Sélecteur de score rapide en ligne */}
                                <td className="py-2 px-3">
                                  {isArchived ? (
                                    <div className="text-center font-mono font-bold text-[#F1F5F9]">
                                      {b.result}
                                    </div>
                                  ) : (
                                    <div className="inline-flex items-center justify-center w-full gap-1">
                                      {(
                                        [
                                          { res: '1-0', lbl: '1-0' },
                                          { res: '1/2-1/2', lbl: '½' },
                                          { res: '0-1', lbl: '0-1' },
                                          { res: '*', lbl: '*' },
                                        ] as const
                                      ).map((btn) => {
                                        const active = b.result === btn.res;
                                        return (
                                          <button
                                            key={btn.res}
                                            type="button"
                                            onClick={() =>
                                              handleQuickInlineBoardResult(
                                                m,
                                                bIdx,
                                                btn.res
                                              )
                                            }
                                            className={`px-2 py-1 rounded-md font-mono text-[11px] font-bold border transition-colors cursor-pointer ${
                                              active
                                                ? btn.res === '1-0'
                                                  ? 'bg-emerald-500 text-[#05120D] border-emerald-400'
                                                  : btn.res === '1/2-1/2'
                                                  ? 'bg-[#E5A93C] text-[#110C04] border-[#F5CC7B]'
                                                  : btn.res === '0-1'
                                                  ? 'bg-rose-500 text-white border-rose-400'
                                                  : 'bg-[#263040] text-[#F1F5F9] border-[#3A4558]'
                                                : 'bg-[#12161E] text-[#94A3B8] border-[#222A36] hover:text-[#F1F5F9]'
                                            }`}
                                          >
                                            {btn.lbl}
                                          </button>
                                        );
                                      })}
                                      {(b.result === '1F-0' ||
                                        b.result === '0-1F') && (
                                        <span className="px-1.5 py-0.5 rounded bg-[#181D27] border border-[#36445A] font-mono text-[10px] font-bold text-[#E5A93C]">
                                          {b.result}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </td>

                                <td className="py-2.5 px-2 text-[#CBD5E1]">
                                  <span className="truncate block max-w-[180px]">
                                    {formatPlayerNameLastFirst(b.opponentName)}
                                  </span>
                                </td>

                                <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#94A3B8]">
                                  {b.opponentElo > 0 ? b.opponentElo : '—'}
                                </td>

                                <td className="py-2.5 px-2 font-mono text-[#E5A93C]">
                                  {b.ecoCode || '—'}
                                </td>

                                <td className="py-2.5 pl-2 pr-4 text-right">
                                  {b.isMe && b.result !== '*' ? (
                                    alreadyLogged ? (
                                      <span className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-400">
                                        <Check className="w-3.5 h-3.5" />
                                        <span>Dans FIDE</span>
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleLogMyBoardToFideGames(m, b)
                                        }
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-[11px] font-semibold text-emerald-300 cursor-pointer"
                                        title="Copier cette partie dans votre journal officiel des Parties classées FIDE"
                                      >
                                        <Swords className="w-3 h-3" />
                                        <span>+ Partie FIDE</span>
                                      </button>
                                    )
                                  ) : b.notes ? (
                                    <span
                                      className="text-[11px] text-[#64748B] truncate inline-block max-w-[140px]"
                                      title={b.notes}
                                    >
                                      {b.notes}
                                    </span>
                                  ) : (
                                    <span className="text-[#3A4558]">—</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {m.notes && (
                      <div className="px-4 sm:px-5 py-3 border-t border-[#222A36] text-xs text-[#94A3B8] flex items-start gap-2">
                        <Award className="w-3.5 h-3.5 text-[#E5A93C] shrink-0 mt-0.5" />
                        <span>{m.notes}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* MODALE SAISIE / ÉDITION RENCONTRE INTERCLUB */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
          onClick={() => !isSaving && setIsModalOpen(false)}
        >
          <div
            className="w-full max-w-5xl bg-[#12161E] border border-[#263040] rounded-xl shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header modale */}
            <div className="px-5 py-4 ind-panel-header flex items-center justify-between gap-3 shrink-0">
              <div>
                <h2 className="font-display text-base sm:text-lg font-bold uppercase tracking-tight text-[#F1F5F9]">
                  {editingMatchId
                    ? 'Modifier la rencontre Interclub'
                    : 'Nouvelle rencontre Interclub'}
                </h2>
                <p className="text-xs text-[#94A3B8]">
                  Convention des résultats par table : 1-0 = point pour votre équipe · 0-1 = point pour l&apos;équipe adverse.
                </p>
              </div>
              <IconButton
                variant="ghost"
                size="sm"
                label="Fermer"
                disabled={isSaving}
                onClick={() => setIsModalOpen(false)}
              >
                <X className="w-4 h-4" />
              </IconButton>
            </div>

            <form
              onSubmit={handleSubmitModal}
              className="overflow-y-auto flex-1 p-5 space-y-5 text-xs"
            >
              {formError && (
                <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-200 font-semibold">
                  {formError}
                </div>
              )}

              {/* Métadonnées de la rencontre */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold text-[#CBD5E1] mb-1">
                    Compétition
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={draft.competition}
                    onChange={(e) =>
                      setDraft({ ...draft, competition: e.target.value })
                    }
                    placeholder="Interclubs Nationale"
                    className="ind-input w-full px-3 py-2 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[#CBD5E1] mb-1">
                    Division / Groupe
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={40}
                    list="interclub-divisions-list"
                    value={draft.division}
                    onChange={(e) =>
                      setDraft({ ...draft, division: e.target.value })
                    }
                    placeholder="Nationale 3"
                    className="ind-input w-full px-3 py-2 rounded-lg"
                  />
                  <datalist id="interclub-divisions-list">
                    {DIVISION_PRESETS.map((d) => (
                      <option key={d} value={d} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block font-semibold text-[#CBD5E1] mb-1">
                    Saison
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={20}
                    value={draft.season}
                    onChange={(e) =>
                      setDraft({ ...draft, season: e.target.value })
                    }
                    placeholder="2025-2026"
                    className="ind-input w-full px-3 py-2 rounded-lg font-mono"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-semibold text-[#CBD5E1] mb-1">
                      Ronde
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      required
                      value={draft.round}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          round: Number(e.target.value) || 1,
                        })
                      }
                      className="ind-input w-full px-3 py-2 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#CBD5E1] mb-1">
                      Date
                    </label>
                    <input
                      type="date"
                      required
                      value={draft.datePlayed}
                      onChange={(e) =>
                        setDraft({ ...draft, datePlayed: e.target.value })
                      }
                      className="ind-input w-full px-2.5 py-2 rounded-lg font-mono"
                    />
                  </div>
                </div>
              </div>

              {/* Équipes & Lieu */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 bg-[#0D1015] border border-[#222A36] rounded-xl">
                <div className="space-y-3">
                  <div className="text-[11px] font-mono font-bold uppercase text-emerald-400">
                    Mon Équipe
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[#94A3B8] mb-1">
                        Nom du club
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={draft.myClubName}
                        onChange={(e) =>
                          setDraft({ ...draft, myClubName: e.target.value })
                        }
                        className="ind-input w-full px-3 py-2 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[#94A3B8] mb-1">
                        Nom de l&apos;équipe
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={draft.myTeamName}
                        onChange={(e) =>
                          setDraft({ ...draft, myTeamName: e.target.value })
                        }
                        className="ind-input w-full px-3 py-2 rounded-lg"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="text-[11px] font-mono font-bold uppercase text-sky-400">
                    Équipe Adverse
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[#94A3B8] mb-1">
                        Club adverse
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={draft.opponentClubName}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            opponentClubName: e.target.value,
                            opponentTeamName:
                              draft.opponentTeamName || `${e.target.value} 1`,
                          })
                        }
                        placeholder="Ex: Mulhouse Philidor"
                        className="ind-input w-full px-3 py-2 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[#94A3B8] mb-1">
                        Équipe adverse
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={draft.opponentTeamName}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            opponentTeamName: e.target.value,
                          })
                        }
                        placeholder="Ex: Mulhouse 2"
                        className="ind-input w-full px-3 py-2 rounded-lg"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Paramètres techniques : Dom/Ext, Lieu, Cadence, Barème, Statut, Nombre d'échiquiers */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div>
                  <label className="block font-semibold text-[#CBD5E1] mb-1">
                    Réception / Déplacement
                  </label>
                  <div className="grid grid-cols-2 gap-1 bg-[#0D1015] border border-[#222A36] p-1 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setDraft({ ...draft, isHome: true })}
                      className={`py-1.5 rounded-md font-semibold cursor-pointer ${
                        draft.isHome
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : 'text-[#94A3B8]'
                      }`}
                    >
                      Domicile
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraft({ ...draft, isHome: false })}
                      className={`py-1.5 rounded-md font-semibold cursor-pointer ${
                        !draft.isHome
                          ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                          : 'text-[#94A3B8]'
                      }`}
                    >
                      Extérieur
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-[#CBD5E1] mb-1">
                    Ville / Salle
                  </label>
                  <div className="relative">
                    <MapPin className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      maxLength={100}
                      value={draft.location}
                      onChange={(e) =>
                        setDraft({ ...draft, location: e.target.value })
                      }
                      className="ind-input w-full pl-8 pr-2.5 py-2 rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-[#CBD5E1] mb-1">
                    Cadence
                  </label>
                  <select
                    value={draft.timeControl}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        timeControl: e.target.value as TimeControlCategory,
                      })
                    }
                    className="ind-input w-full px-3 py-2 rounded-lg"
                  >
                    <option value="Standard">Classique (Standard)</option>
                    <option value="Rapid">Rapide</option>
                    <option value="Blitz">Blitz</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-[#CBD5E1] mb-1">
                    Barème Points Match
                  </label>
                  <select
                    value={draft.scoringRule}
                    onChange={(e) => {
                      const nextRule = e.target.value as InterclubScoringRule;
                      setDraft((prev) => {
                        const computed = computeInterclubMatchSummary(
                          prev.boards,
                          nextRule,
                          prev.status
                        );
                        return {
                          ...prev,
                          scoringRule: nextRule,
                          ...(prev.manualScoreOverride
                            ? {}
                            : {
                                myScore: computed.myScore,
                                opponentScore: computed.opponentScore,
                                matchPoints: computed.matchPoints,
                              }),
                        };
                      });
                    }}
                    className="ind-input w-full px-3 py-2 rounded-lg"
                  >
                    <option value="ffe_3_2_1">FFE (V=3 · N=2 · D=1)</option>
                    <option value="match_2_1_0">Classique (V=2 · N=1 · D=0)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-[#CBD5E1] mb-1">
                    Statut
                  </label>
                  <select
                    value={draft.status}
                    onChange={(e) => {
                      const nextStatus = e.target.value as InterclubMatchStatus;
                      setDraft((prev) => {
                        const computed = computeInterclubMatchSummary(
                          prev.boards,
                          prev.scoringRule,
                          nextStatus
                        );
                        return {
                          ...prev,
                          status: nextStatus,
                          ...(prev.manualScoreOverride
                            ? {}
                            : {
                                myScore: computed.myScore,
                                opponentScore: computed.opponentScore,
                                matchPoints: computed.matchPoints,
                              }),
                        };
                      });
                    }}
                    className="ind-input w-full px-3 py-2 rounded-lg"
                  >
                    <option value="completed">Terminé</option>
                    <option value="upcoming">À venir</option>
                    <option value="archived">Archivé (verrouillé)</option>
                  </select>
                </div>
              </div>

              {/* Barre de contrôle des échiquiers + Score Calculé */}
              <div className="p-4 bg-[#0D1015] border border-[#263040] rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-[#F1F5F9]">
                    Échiquiers :
                  </span>
                  {[4, 6, 8].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => handleChangeBoardCount(preset)}
                      className={`px-2.5 py-1 rounded-md font-mono font-bold border cursor-pointer ${
                        draft.boards.length === preset
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                          : 'bg-[#12161E] text-[#94A3B8] border-[#222A36]'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                  <input
                    type="number"
                    min={1}
                    max={16}
                    value={draft.boards.length}
                    onChange={(e) =>
                      handleChangeBoardCount(Number(e.target.value))
                    }
                    className="ind-input w-16 px-2 py-1 rounded-md font-mono text-center"
                    aria-label="Nombre personnalisé d'échiquiers"
                  />

                  <span className="text-[#3A4558] mx-1">|</span>

                  <button
                    type="button"
                    onClick={() => handleAlternateColors('White')}
                    className="px-2.5 py-1 rounded-md bg-[#181D27] border border-[#263040] text-[#CBD5E1] hover:text-white font-mono cursor-pointer"
                  >
                    #1 Blancs (B/N/B...)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAlternateColors('Black')}
                    className="px-2.5 py-1 rounded-md bg-[#181D27] border border-[#263040] text-[#CBD5E1] hover:text-white font-mono cursor-pointer"
                  >
                    #1 Noirs (N/B/N...)
                  </button>
                </div>

                {/* Résumé Score Live */}
                <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
                  <div className="px-3 py-1.5 rounded-lg bg-[#12161E] border border-[#263040] text-sm font-bold">
                    <span className="text-emerald-400">{draft.myScore}</span>
                    <span className="text-[#64748B] mx-1.5">-</span>
                    <span className="text-[#CBD5E1]">{draft.opponentScore}</span>
                    <span className="ml-2 pl-2 border-l border-[#222A36] text-[#E5A93C]">
                      {draft.matchPoints} pt{draft.matchPoints > 1 ? 's' : ''} FFE
                    </span>
                  </div>

                  <label className="inline-flex items-center gap-1.5 text-[11px] font-sans text-[#94A3B8] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.manualScoreOverride}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setDraft((prev) => {
                          if (checked) {
                            return { ...prev, manualScoreOverride: true };
                          }
                          const comp = computeInterclubMatchSummary(
                            prev.boards,
                            prev.scoringRule,
                            prev.status
                          );
                          return {
                            ...prev,
                            manualScoreOverride: false,
                            myScore: comp.myScore,
                            opponentScore: comp.opponentScore,
                            matchPoints: comp.matchPoints,
                          };
                        });
                      }}
                      className="rounded border-[#36445A] bg-[#07090C]"
                    />
                    <span>Score manuel</span>
                  </label>
                </div>
              </div>

              {draft.manualScoreOverride && (
                <div className="grid grid-cols-3 gap-3 p-3.5 bg-[#E5A93C]/10 border border-[#E5A93C]/35 rounded-xl">
                  <div>
                    <label className="block text-[#F5CC7B] font-semibold mb-1">
                      Score Mon Équipe
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      max={16}
                      value={draft.myScore}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          myScore: Number(e.target.value) || 0,
                        })
                      }
                      className="ind-input w-full px-3 py-1.5 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[#F5CC7B] font-semibold mb-1">
                      Score Équipe Adverse
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      max={16}
                      value={draft.opponentScore}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          opponentScore: Number(e.target.value) || 0,
                        })
                      }
                      className="ind-input w-full px-3 py-1.5 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[#F5CC7B] font-semibold mb-1">
                      Points Match FFE
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      value={draft.matchPoints}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          matchPoints: Number(e.target.value) || 0,
                        })
                      }
                      className="ind-input w-full px-3 py-1.5 rounded-lg font-mono"
                    />
                  </div>
                </div>
              )}

              {/* Datalist des adversaires connus */}
              <datalist id="interclub-opponents-list">
                {opponents.map((o) => (
                  <option
                    key={o.id}
                    value={formatPlayerNameLastFirst(o.name)}
                  />
                ))}
              </datalist>

              {/* Éditeur Échiquier par Échiquier */}
              <div className="space-y-2">
                {draft.boards.map((b, idx) => (
                  <div
                    key={b.boardNumber}
                    className={`p-3 rounded-xl border grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-center ${
                      b.isMe
                        ? 'bg-emerald-500/[0.06] border-emerald-500/35'
                        : 'bg-[#0D1015] border-[#222A36]'
                    }`}
                  >
                    {/* # Echiquier + Couleur + C'est moi */}
                    <div className="lg:col-span-2 flex items-center gap-1.5">
                      <span className="w-7 h-7 rounded-md bg-[#181D27] border border-[#263040] font-mono font-bold text-[#E5A93C] inline-flex items-center justify-center shrink-0">
                        #{b.boardNumber}
                      </span>

                      <button
                        type="button"
                        onClick={() =>
                          updateDraftBoards((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? {
                                    ...row,
                                    myColor:
                                      row.myColor === 'White' ? 'Black' : 'White',
                                  }
                                : row
                            )
                          )
                        }
                        title="Inverser Blancs / Noirs"
                        className={`w-7 h-7 rounded-md border font-mono font-bold text-[11px] shrink-0 cursor-pointer ${
                          b.myColor === 'White'
                            ? 'bg-[#F1F5F9] text-[#07090C] border-white/60'
                            : 'bg-[#07090C] text-[#CBD5E1] border-[#36445A]'
                        }`}
                      >
                        {b.myColor === 'White' ? 'B' : 'N'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleToggleIsMeOnBoard(idx)}
                        title="Marquer cet échiquier comme étant ma propre partie"
                        className={`px-2 h-7 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                          b.isMe
                            ? 'bg-emerald-500 text-[#05120D] border-emerald-400 font-bold'
                            : 'bg-[#181D27] text-[#94A3B8] border-[#263040] hover:text-white'
                        }`}
                      >
                        <UserCheck className="w-3 h-3" />
                        <span>Moi</span>
                      </button>
                    </div>

                    {/* Joueur équipe + Elo */}
                    <div className="lg:col-span-3 grid grid-cols-3 gap-1.5">
                      <input
                        type="text"
                        maxLength={80}
                        value={b.myPlayerName}
                        onChange={(e) =>
                          updateDraftBoards((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? { ...row, myPlayerName: e.target.value }
                                : row
                            )
                          )
                        }
                        placeholder={`Joueur ${b.boardNumber}`}
                        className="ind-input col-span-2 px-2.5 py-1.5 rounded-lg"
                      />
                      <input
                        type="number"
                        min={0}
                        max={3500}
                        value={b.myPlayerElo || ''}
                        onChange={(e) =>
                          updateDraftBoards((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? {
                                    ...row,
                                    myPlayerElo: Number(e.target.value) || 0,
                                  }
                                : row
                            )
                          )
                        }
                        placeholder="Elo"
                        className="ind-input px-2 py-1.5 rounded-lg font-mono text-right"
                      />
                    </div>

                    {/* Sélecteur résultat équipe */}
                    <div className="lg:col-span-3 flex flex-wrap items-center justify-center gap-1">
                      {BOARD_RESULT_OPTIONS.map((opt) => {
                        const active = b.result === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            title={opt.label}
                            onClick={() =>
                              handleBoardResultChange(idx, opt.value)
                            }
                            className={`px-2 py-1 rounded-md font-mono text-[11px] font-bold border cursor-pointer ${
                              active
                                ? opt.value === '1-0' || opt.value === '1F-0'
                                  ? 'bg-emerald-500 text-[#05120D] border-emerald-400'
                                  : opt.value === '1/2-1/2'
                                  ? 'bg-[#E5A93C] text-[#110C04] border-[#F5CC7B]'
                                  : opt.value === '0-1' || opt.value === '0-1F'
                                  ? 'bg-rose-500 text-white border-rose-400'
                                  : 'bg-[#263040] text-white border-[#3A4558]'
                                : 'bg-[#12161E] text-[#94A3B8] border-[#222A36] hover:text-white'
                            }`}
                          >
                            {opt.shortLabel}
                          </button>
                        );
                      })}
                    </div>

                    {/* Adversaire + Elo */}
                    <div className="lg:col-span-3 grid grid-cols-3 gap-1.5">
                      <input
                        type="text"
                        maxLength={80}
                        list="interclub-opponents-list"
                        value={b.opponentName}
                        onChange={(e) =>
                          handleOpponentNameInput(idx, e.target.value)
                        }
                        placeholder="Adversaire"
                        className="ind-input col-span-2 px-2.5 py-1.5 rounded-lg"
                      />
                      <input
                        type="number"
                        min={0}
                        max={3500}
                        value={b.opponentElo || ''}
                        onChange={(e) =>
                          updateDraftBoards((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? {
                                    ...row,
                                    opponentElo: Number(e.target.value) || 0,
                                  }
                                : row
                            )
                          )
                        }
                        placeholder="Elo"
                        className="ind-input px-2 py-1.5 rounded-lg font-mono text-right"
                      />
                    </div>

                    {/* ECO (+ Elo delta si Moi) */}
                    <div className="lg:col-span-1 flex items-center gap-1">
                      <input
                        type="text"
                        maxLength={6}
                        value={b.ecoCode}
                        onChange={(e) =>
                          updateDraftBoards((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? {
                                    ...row,
                                    ecoCode: e.target.value.toUpperCase(),
                                  }
                                : row
                            )
                          )
                        }
                        placeholder="ECO"
                        className="ind-input w-full px-2 py-1.5 rounded-lg font-mono uppercase text-center"
                      />
                    </div>

                    {b.isMe && (
                      <div className="lg:col-span-12 pt-1.5 border-t border-emerald-500/20 flex flex-wrap items-center gap-3 text-[11px]">
                        <span className="inline-flex items-center gap-1 font-mono text-emerald-400">
                          <Sparkles className="w-3 h-3" />
                          Suivi personnel :
                        </span>
                        <div className="flex items-center gap-1.5">
                          <label className="text-[#94A3B8]">
                            Variation Elo :
                          </label>
                          <input
                            type="number"
                            step="0.1"
                            min={-150}
                            max={150}
                            value={b.eloDelta ?? ''}
                            onChange={(e) =>
                              updateDraftBoards((prev) =>
                                prev.map((row, i) =>
                                  i === idx
                                    ? {
                                        ...row,
                                        eloDelta:
                                          e.target.value === ''
                                            ? undefined
                                            : Number(e.target.value),
                                      }
                                    : row
                                )
                              )
                            }
                            placeholder="+6.4"
                            className="ind-input w-20 px-2 py-1 rounded-md font-mono"
                          />
                        </div>
                        <input
                          type="text"
                          maxLength={300}
                          value={b.notes}
                          onChange={(e) =>
                            updateDraftBoards((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, notes: e.target.value } : row
                              )
                            )
                          }
                          placeholder="Note sur votre partie (variante, zeitnot, moment clé...)"
                          className="ind-input flex-1 min-w-[200px] px-2.5 py-1 rounded-md"
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Notes globales de la rencontre */}
              <div>
                <label className="block font-semibold text-[#CBD5E1] mb-1">
                  Notes de rencontre / Classement poule
                </label>
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={draft.notes}
                  onChange={(e) =>
                    setDraft({ ...draft, notes: e.target.value })
                  }
                  placeholder="Ex: Match décisif pour le maintien, forfait de dernière minute échiquier 8..."
                  className="ind-input w-full px-3 py-2 rounded-lg resize-none"
                />
              </div>

              {draft.status === 'archived' && (
                <div className="p-3 rounded-lg bg-[#E5A93C]/10 border border-[#E5A93C]/35 text-[#F5CC7B] flex items-center gap-2">
                  <Lock className="w-4 h-4 shrink-0" />
                  <span>
                    Attention : une rencontre passée en statut « Archivé » est verrouillée en écriture sur Firestore.
                  </span>
                </div>
              )}

              {/* Footer modale */}
              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#222A36]">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-[#181D27] border border-[#263040] text-[#CBD5E1] font-semibold cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#05120D] font-bold cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-4 h-4" />
                  <span>
                    {isSaving
                      ? 'Enregistrement...'
                      : editingMatchId
                      ? 'Enregistrer les modifications'
                      : 'Enregistrer la rencontre'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modale A2F de suppression */}
      <TwoFactorChallengeModal
        isOpen={Boolean(matchPendingDelete)}
        variant="danger"
        badgeLabel="Suppression Interclub · Protection A2F"
        title="Supprimer cette rencontre Interclub ?"
        subtitle="Une copie de secours sera placée dans la Corbeille Locale avant suppression sur Firebase."
        itemLabel={
          matchPendingDelete
            ? `R${matchPendingDelete.round} · ${matchPendingDelete.myTeamName} ${matchPendingDelete.myScore}-${matchPendingDelete.opponentScore} ${matchPendingDelete.opponentTeamName}`
            : ''
        }
        details={
          matchPendingDelete
            ? [
                {
                  label: 'Compétition',
                  value: `${matchPendingDelete.division} (${matchPendingDelete.season})`,
                },
                {
                  label: 'Date',
                  value: matchPendingDelete.datePlayed,
                },
                {
                  label: 'Échiquiers',
                  value: `${matchPendingDelete.boards.length} tables enregistrées`,
                },
              ]
            : []
        }
        requireCheckbox
        checkboxLabel="Je confirme vouloir supprimer cette feuille de match Interclub."
        confirmLabel="Supprimer avec A2F"
        twoFactorAuth={twoFactorAuth}
        accountName={accountName || profile.displayName}
        onUpdateTwoFactorAuth={onUpdateTwoFactorAuth}
        onCancel={() => setMatchPendingDelete(null)}
        onVerifiedConfirm={async () => {
          if (!matchPendingDelete) return;
          const targetId = matchPendingDelete.id;
          setMatchPendingDelete(null);
          await onDeleteMatch(targetId);
          showNotice('Rencontre Interclub supprimée et placée en corbeille.');
        }}
      />
    </div>
  );
};
