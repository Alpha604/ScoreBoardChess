import {
  FideGame,
  FideTitle,
  GameResult,
  GameTermination,
  InterclubBoard,
  InterclubBoardResult,
  InterclubMatch,
  InterclubMatchStatus,
  InterclubScoringRule,
  MonthlyRatingRecord,
  OpponentPlayer,
  PlayerColor,
  PlayerProfile,
  TimeControlCategory,
  Tournament,
  TournamentFormat,
  TournamentStatus,
} from '../types/fide';
import { getPlayerScoreFromResult } from './fideMath';

export const FREE_GAME_TOURNAMENT_ID = 'free_game';
export const FREE_GAME_TOURNAMENT_NAME = 'Partie libre (Hors tournoi)';

const VALID_TITLES: FideTitle[] = [
  'None',
  'CM',
  'FM',
  'IM',
  'GM',
  'WCM',
  'WFM',
  'WIM',
  'WGM',
];
const VALID_K: (10 | 20 | 40)[] = [10, 20, 40];
const VALID_TIME_CONTROLS: TimeControlCategory[] = ['Standard', 'Rapid', 'Blitz'];
const VALID_FORMATS: TournamentFormat[] = [
  'Swiss',
  'Round Robin',
  'Team',
  'Knockout',
];
const VALID_STATUSES: TournamentStatus[] = ['upcoming', 'ongoing', 'completed', 'paused', 'archived'];
const VALID_COLORS: PlayerColor[] = ['White', 'Black'];
const VALID_RESULTS: GameResult[] = ['1-0', '0-1', '1/2-1/2'];
const VALID_TERMINATIONS: GameTermination[] = [
  'Checkmate',
  'Resignation',
  'Time Forfeit',
  'Agreement',
  'Stalemate',
  'Threefold Repetition',
  'Insufficient Material',
];

function clampNumber(
  val: number,
  min: number,
  max: number,
  fallback: number
): number {
  if (typeof val !== 'number' || Number.isNaN(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function sanitizeString(
  val: string | undefined,
  maxLen: number,
  fallback = ''
): string {
  const trimmed = (val ?? '').trim();
  if (!trimmed && fallback) return fallback;
  return trimmed.slice(0, maxLen);
}

export function sanitizePlayerProfilePayload(
  uid: string,
  input: Omit<PlayerProfile, 'uid'>
): PlayerProfile {
  const fed = (input.federation || 'FRA')
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 4);
  const rawFideId = (input.fideId || '').replace(/[^0-9]/g, '').slice(0, 20);
  const rawFfeId = (input.ffeId || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 15);
  const validTitle = VALID_TITLES.includes(input.fideTitle)
    ? input.fideTitle
    : 'None';
  const validK = VALID_K.includes(input.kFactor) ? input.kFactor : 20;

  const raw2fa = input.twoFactorAuth;
  const cleanSecret = (raw2fa?.secret || '')
    .toUpperCase()
    .replace(/[^A-Z2-7]/g, '')
    .slice(0, 64);

  const twoFactorAuth =
    raw2fa && cleanSecret.length >= 16
      ? {
          enabled: Boolean(raw2fa.enabled),
          secret: cleanSecret,
          accountLabel: sanitizeString(raw2fa.accountLabel, 80, ''),
          activatedAt: raw2fa.activatedAt,
        }
      : undefined;

  return {
    uid,
    displayName: sanitizeString(input.displayName, 80, 'Mon Profil FIDE'),
    fideId: rawFideId,
    ffeId: rawFfeId,
    federation: fed.length >= 2 ? fed : 'FRA',
    club: sanitizeString(input.club, 100, ''),
    fideTitle: validTitle,
    birthYear: Math.round(
      clampNumber(Number(input.birthYear), 1900, 2026, 2000)
    ),
    kFactor: validK,
    standardElo: Math.round(
      clampNumber(Number(input.standardElo), 800, 3500, 1500)
    ),
    rapidElo: Math.round(clampNumber(Number(input.rapidElo), 800, 3500, 1500)),
    blitzElo: Math.round(clampNumber(Number(input.blitzElo), 800, 3500, 1500)),
    targetElo: Math.round(
      clampNumber(Number(input.targetElo), 800, 3500, 1800)
    ),
    twoFactorAuth,
  };
}

export function isOpponentEloUnknownForCadence(
  opp: Pick<
    OpponentPlayer,
    | 'elo'
    | 'standardElo'
    | 'rapidElo'
    | 'blitzElo'
    | 'isEloUnknown'
    | 'isStandardEloUnknown'
    | 'isRapidEloUnknown'
    | 'isBlitzEloUnknown'
  >,
  cadence: TimeControlCategory
): boolean {
  if (opp.isEloUnknown) return true;
  if (cadence === 'Rapid') {
    return (
      Boolean(opp.isRapidEloUnknown) ||
      opp.rapidElo === undefined ||
      opp.rapidElo === null ||
      Number(opp.rapidElo) <= 0
    );
  }
  if (cadence === 'Blitz') {
    return (
      Boolean(opp.isBlitzEloUnknown) ||
      opp.blitzElo === undefined ||
      opp.blitzElo === null ||
      Number(opp.blitzElo) <= 0
    );
  }
  return (
    Boolean(opp.isStandardEloUnknown) ||
    (!opp.standardElo && !opp.elo) ||
    Number(opp.standardElo || opp.elo) <= 0
  );
}

export function getOpponentEloForCadence(
  opp: Pick<
    OpponentPlayer,
    | 'elo'
    | 'standardElo'
    | 'rapidElo'
    | 'blitzElo'
    | 'isEloUnknown'
    | 'isStandardEloUnknown'
    | 'isRapidEloUnknown'
    | 'isBlitzEloUnknown'
  >,
  cadence: TimeControlCategory
): number {
  if (isOpponentEloUnknownForCadence(opp, cadence)) {
    return 0;
  }
  if (cadence === 'Rapid') {
    return Number(opp.rapidElo) || 0;
  }
  if (cadence === 'Blitz') {
    return Number(opp.blitzElo) || 0;
  }
  return Number(opp.standardElo) || Number(opp.elo) || 0;
}

export function formatEloDisplay(
  elo: number | undefined,
  isUnknown?: boolean
): string {
  if (isUnknown || elo === undefined || elo === null || Number(elo) <= 0) {
    return '?';
  }
  return String(Math.round(Number(elo)));
}

function capitalizeFirstName(raw: string): string {
  return raw
    .trim()
    .split(/(\s+|-)/)
    .map((part) => {
      if (!part || /^(\s+|-)$/.test(part)) return part;
      return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
    })
    .join('');
}

export function hasQuestionMarkInName(rawName: string | undefined): boolean {
  return Boolean(rawName && rawName.includes('?'));
}

export function hasQuestionMarkName(rawName: string | undefined): boolean {
  return hasQuestionMarkInName(rawName);
}

/**
 * Formate un nom de joueur sous la forme stricte : "NOM, Prénom" (sans ID FIDE ni FFE).
 * Si isUncertain === true, ajoute " ?" à la fin.
 */
export function formatPlayerNameLastFirst(
  rawName: string,
  isUncertain?: boolean
): string {
  const cleaned = (rawName || '')
    .replace(/\(.*?\)/g, '')
    .replace(/·.*$/g, '')
    .replace(/\?/g, '')
    .trim();

  const uncertainSuffix = isUncertain ? ' ?' : '';

  if (!cleaned) {
    return uncertainSuffix ? 'INCONNU ?' : 'ADVERSAIRE';
  }

  let baseFormatted = '';

  if (cleaned.includes(',')) {
    const [lastPart, ...firstParts] = cleaned.split(',');
    const lastName = lastPart.trim().toUpperCase();
    const firstName = capitalizeFirstName(firstParts.join(' '));
    baseFormatted = firstName ? `${lastName}, ${firstName}` : lastName;
  } else {
    const words = cleaned.split(/\s+/).filter(Boolean);
    if (words.length === 1) {
      baseFormatted = words[0].toUpperCase();
    } else {
      const firstWord = words[0];
      const secondWord = words[1];
      if (
        firstWord.length > 1 &&
        firstWord === firstWord.toUpperCase() &&
        secondWord !== secondWord.toUpperCase()
      ) {
        const lastName = firstWord.toUpperCase();
        const firstName = capitalizeFirstName(words.slice(1).join(' '));
        baseFormatted = `${lastName}, ${firstName}`;
      } else {
        const lastName = words[words.length - 1].toUpperCase();
        const firstName = capitalizeFirstName(words.slice(0, -1).join(' '));
        baseFormatted = `${lastName}, ${firstName}`;
      }
    }
  }

  return `${baseFormatted}${uncertainSuffix}`;
}

export function formatPlayerNameDisplay(
  rawName: string,
  isUncertain?: boolean
): string {
  const uncertain = Boolean(isUncertain || hasQuestionMarkInName(rawName));
  return formatPlayerNameLastFirst(rawName, uncertain);
}

/**
 * Nettoie un nom sans le point d'interrogation pour l'édition dans un champ texte
 */
export function stripQuestionMarkFromName(rawName: string): string {
  return formatPlayerNameLastFirst(rawName, false).replace(/\s*\?$/, '').trim();
}

/**
 * Trie les joueurs affrontés par ordre alphabétique sur "NOM, Prénom"
 */
export function sortOpponentsAlphabetically(
  opponents: OpponentPlayer[]
): OpponentPlayer[] {
  return [...opponents].sort((a, b) =>
    stripQuestionMarkFromName(a.name).localeCompare(
      stripQuestionMarkFromName(b.name),
      'fr',
      { sensitivity: 'base' }
    )
  );
}

export function sanitizeOpponentPayload(
  input: Omit<OpponentPlayer, 'id'>
): Omit<OpponentPlayer, 'id'> {
  const isNameUncertain =
    Boolean(input.isNameUncertain) || hasQuestionMarkInName(input.name);

  const isEloUnknown = Boolean(input.isEloUnknown);
  const isStandardEloUnknown =
    isEloUnknown ||
    Boolean(input.isStandardEloUnknown) ||
    Number(input.standardElo ?? input.elo) <= 0;
  const isRapidEloUnknown =
    isEloUnknown ||
    Boolean(input.isRapidEloUnknown) ||
    input.rapidElo === undefined ||
    input.rapidElo === null ||
    Number(input.rapidElo) <= 0;
  const isBlitzEloUnknown =
    isEloUnknown ||
    Boolean(input.isBlitzEloUnknown) ||
    input.blitzElo === undefined ||
    input.blitzElo === null ||
    Number(input.blitzElo) <= 0;

  const standardElo = isStandardEloUnknown
    ? 0
    : Math.round(
        clampNumber(Number(input.standardElo ?? input.elo), 600, 3500, 1500)
      );
  const rapidElo = isRapidEloUnknown
    ? 0
    : Math.round(
        clampNumber(Number(input.rapidElo), 600, 3500, 0)
      );
  const blitzElo = isBlitzEloUnknown
    ? 0
    : Math.round(
        clampNumber(Number(input.blitzElo), 600, 3500, 0)
      );

  return {
    name: formatPlayerNameLastFirst(
      sanitizeString(input.name, 80, isNameUncertain ? 'INCONNU' : 'Adversaire'),
      isNameUncertain
    ),
    isNameUncertain,
    fideId: (input.fideId || '').replace(/[^0-9]/g, '').slice(0, 20),
    ffeId: (input.ffeId || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 15),
    elo: standardElo,
    standardElo,
    rapidElo,
    blitzElo,
    isEloUnknown:
      isStandardEloUnknown && isRapidEloUnknown && isBlitzEloUnknown,
    isStandardEloUnknown,
    isRapidEloUnknown,
    isBlitzEloUnknown,
    title: VALID_TITLES.includes(input.title) ? input.title : 'None',
    federation: (() => {
      const fed = (input.federation || 'FRA')
        .toUpperCase()
        .replace(/[^A-Z]/g, '')
        .slice(0, 4);
      return fed.length >= 2 ? fed : 'FRA';
    })(),
    club: sanitizeString(input.club, 100, ''),
    notes: sanitizeString(input.notes, 1000, ''),
  };
}

export function sanitizeTournamentPayload(
  ownerId: string,
  input: Omit<Tournament, 'id' | 'ownerId'>
): Omit<Tournament, 'id'> {
  const today = new Date().toISOString().slice(0, 10);
  const startDate = input.startDate || today;
  const endDate = input.endDate || startDate;
  const tc = VALID_TIME_CONTROLS.includes(input.timeControl)
    ? input.timeControl
    : 'Standard';
  const fmt = VALID_FORMATS.includes(input.format) ? input.format : 'Swiss';
  const st = VALID_STATUSES.includes(input.status) ? input.status : 'ongoing';

  const rawManualPerf = input.manualPerformance;
  const manualPerformance =
    rawManualPerf !== undefined &&
    rawManualPerf !== null &&
    String(rawManualPerf).trim() !== '' &&
    Number.isFinite(Number(rawManualPerf)) &&
    Number(rawManualPerf) > 0
      ? Math.round(clampNumber(Number(rawManualPerf), 400, 3800, 1500))
      : undefined;

  const rawManualDelta = input.manualEloDelta;
  const manualEloDelta =
    rawManualDelta !== undefined &&
    rawManualDelta !== null &&
    String(rawManualDelta).trim() !== '' &&
    Number.isFinite(Number(rawManualDelta))
      ? Math.round(clampNumber(Number(rawManualDelta), -500, 500, 0) * 10) / 10
      : undefined;

  return {
    ownerId,
    name: sanitizeString(input.name, 120, 'Tournoi'),
    location: sanitizeString(input.location, 100, 'France'),
    startDate,
    endDate,
    timeControl: tc,
    timeControlDetails: sanitizeString(
      input.timeControlDetails,
      100,
      '90 min + 30 sec/coup'
    ),
    format: fmt,
    totalRounds: Math.round(clampNumber(Number(input.totalRounds), 1, 30, 9)),
    totalPlayers: input.totalPlayers
      ? Math.round(clampNumber(Number(input.totalPlayers), 2, 5000, 60))
      : undefined,
    finalRank: input.finalRank
      ? Math.round(clampNumber(Number(input.finalRank), 1, 5000, 1))
      : undefined,
    startingElo: Math.round(
      clampNumber(Number(input.startingElo), 800, 3500, 1500)
    ),
    status: st,
    isPaused: Boolean(input.isPaused || st === 'paused'),
    pausedNotes: sanitizeString(input.pausedNotes, 300, ''),
    pausedFields: Array.isArray(input.pausedFields)
      ? input.pausedFields.map((f) => sanitizeString(f, 80, '')).filter(Boolean)
      : [],
    normTarget: sanitizeString(input.normTarget, 80, ''),
    notes: sanitizeString(input.notes, 1000, ''),
    manualPerformance,
    manualEloDelta,
  };
}

export function sanitizeFideGamePayload(
  ownerId: string,
  input: Omit<FideGame, 'id' | 'ownerId'>
): Omit<FideGame, 'id'> {
  const today = new Date().toISOString().slice(0, 10);
  const datePlayed = input.datePlayed || today;
  const tc = VALID_TIME_CONTROLS.includes(input.timeControl)
    ? input.timeControl
    : 'Standard';
  const color = VALID_COLORS.includes(input.playerColor)
    ? input.playerColor
    : 'White';
  const oppTitle = VALID_TITLES.includes(input.opponentTitle)
    ? input.opponentTitle
    : 'None';
  const rawOppFed = (input.opponentFederation || 'FRA')
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 4);
  const oppFed = rawOppFed.length >= 2 ? rawOppFed : 'FRA';
  const res = VALID_RESULTS.includes(input.result) ? input.result : '1/2-1/2';
  const score = getPlayerScoreFromResult(res, color);
  const validK = VALID_K.includes(input.kFactorUsed) ? input.kFactorUsed : 20;
  const validTerm = VALID_TERMINATIONS.includes(input.termination)
    ? input.termination
    : 'Resignation';

  const opponentNameUncertain =
    Boolean(input.opponentNameUncertain) ||
    hasQuestionMarkInName(input.opponentName);
  const opponentEloUnknown =
    Boolean(input.opponentEloUnknown) || Number(input.opponentElo) <= 0;

  const isFreeGame =
    !input.tournamentId || input.tournamentId === FREE_GAME_TOURNAMENT_ID;

  return {
    ownerId,
    tournamentId: isFreeGame
      ? FREE_GAME_TOURNAMENT_ID
      : sanitizeString(input.tournamentId, 128, FREE_GAME_TOURNAMENT_ID),
    tournamentName: isFreeGame
      ? sanitizeString(input.tournamentName, 120, FREE_GAME_TOURNAMENT_NAME)
      : sanitizeString(input.tournamentName, 120, 'Tournoi'),
    round: Math.round(clampNumber(Number(input.round), 1, 50, 1)),
    datePlayed,
    timeControl: tc,
    playerColor: color,
    playerElo: Math.round(clampNumber(Number(input.playerElo), 600, 3500, 1500)),
    opponentId: input.opponentId || undefined,
    opponentName: formatPlayerNameLastFirst(
      sanitizeString(
        input.opponentName,
        80,
        opponentNameUncertain ? 'INCONNU' : 'Adversaire'
      ),
      opponentNameUncertain
    ),
    opponentNameUncertain,
    opponentFideId: (input.opponentFideId || '')
      .replace(/[^0-9]/g, '')
      .slice(0, 20),
    opponentFfeId: (input.opponentFfeId || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 15),
    opponentTitle: oppTitle,
    opponentElo: opponentEloUnknown
      ? 0
      : Math.round(clampNumber(Number(input.opponentElo), 600, 3500, 1500)),
    opponentEloUnknown,
    opponentFederation: oppFed,
    result: res,
    playerScore: score,
    eloChange: Math.round(clampNumber(Number(input.eloChange || 0), -150, 150, 0) * 10) / 10,
    kFactorUsed: validK,
    ecoCode: sanitizeString((input.ecoCode || '').toUpperCase(), 6, ''),
    openingName: sanitizeString(input.openingName, 120, ''),
    movesCount: Math.round(clampNumber(Number(input.movesCount), 0, 300, 0)),
    termination: validTerm,
    pgn: sanitizeString(input.pgn, 12000, ''),
    chessComUrl: sanitizeString(input.chessComUrl, 500, ''),
    keyMomentNote: sanitizeString(input.keyMomentNote, 1000, ''),
  };
}

export function sanitizeMonthlyRatingPayload(
  ownerId: string,
  input: Omit<MonthlyRatingRecord, 'id' | 'ownerId'>
): Omit<MonthlyRatingRecord, 'id'> {
  const currentMonth = new Date().toISOString().slice(0, 7);
  const period = input.period || currentMonth;

  const standardGamesCount = Math.round(
    clampNumber(Number(input.standardGamesCount), 0, 200, 0)
  );
  const standardDelta =
    Math.round(clampNumber(Number(input.standardDelta), -500, 500, 0) * 10) /
    10;
  const standardPlayed =
    typeof input.standardPlayed === 'boolean'
      ? input.standardPlayed
      : standardGamesCount > 0 || standardDelta !== 0;

  const rapidGamesCount = Math.round(
    clampNumber(Number(input.rapidGamesCount ?? 0), 0, 200, 0)
  );
  const rapidDelta =
    input.rapidDelta !== undefined && input.rapidDelta !== null
      ? Math.round(clampNumber(Number(input.rapidDelta), -500, 500, 0) * 10) / 10
      : 0;
  const rapidPlayed =
    typeof input.rapidPlayed === 'boolean'
      ? input.rapidPlayed
      : rapidGamesCount > 0 || rapidDelta !== 0;

  const blitzGamesCount = Math.round(
    clampNumber(Number(input.blitzGamesCount ?? 0), 0, 200, 0)
  );
  const blitzDelta =
    input.blitzDelta !== undefined && input.blitzDelta !== null
      ? Math.round(clampNumber(Number(input.blitzDelta), -500, 500, 0) * 10) / 10
      : 0;
  const blitzPlayed =
    typeof input.blitzPlayed === 'boolean'
      ? input.blitzPlayed
      : blitzGamesCount > 0 || blitzDelta !== 0;

  return {
    ownerId,
    period,
    standardElo: Math.round(
      clampNumber(Number(input.standardElo), 800, 3500, 1500)
    ),
    rapidElo: Math.round(clampNumber(Number(input.rapidElo), 800, 3500, 1500)),
    blitzElo: Math.round(clampNumber(Number(input.blitzElo), 800, 3500, 1500)),
    standardGamesCount,
    standardDelta: standardPlayed ? standardDelta : 0,
    standardPlayed,
    rapidGamesCount,
    rapidDelta: rapidPlayed ? rapidDelta : 0,
    rapidPlayed,
    blitzGamesCount,
    blitzDelta: blitzPlayed ? blitzDelta : 0,
    blitzPlayed,
    fideRankNational: Math.round(
      clampNumber(Number(input.fideRankNational), 0, 1000000, 0)
    ),
    notes: sanitizeString(input.notes, 400, ''),
  };
}

const VALID_BOARD_RESULTS: InterclubBoardResult[] = [
  '1-0',
  '0-1',
  '1/2-1/2',
  '1F-0',
  '0-1F',
  '*',
];
const VALID_INTERCLUB_SCORING: InterclubScoringRule[] = [
  'ffe_3_2_1',
  'match_2_1_0',
];
const VALID_INTERCLUB_STATUS: InterclubMatchStatus[] = [
  'upcoming',
  'completed',
  'archived',
];

export function getInterclubBoardPointsFromResult(
  result: InterclubBoardResult
): { myBoardPoints: 0 | 0.5 | 1; opponentBoardPoints: 0 | 0.5 | 1 } {
  switch (result) {
    case '1-0':
    case '1F-0':
      return { myBoardPoints: 1, opponentBoardPoints: 0 };
    case '0-1':
    case '0-1F':
      return { myBoardPoints: 0, opponentBoardPoints: 1 };
    case '1/2-1/2':
      return { myBoardPoints: 0.5, opponentBoardPoints: 0.5 };
    case '*':
    default:
      return { myBoardPoints: 0, opponentBoardPoints: 0 };
  }
}

export function computeInterclubMatchSummary(
  boards: InterclubBoard[],
  scoringRule: InterclubScoringRule,
  status: InterclubMatchStatus
): {
  myScore: number;
  opponentScore: number;
  matchPoints: number;
  playedBoardsCount: number;
  myAvgElo: number;
  oppAvgElo: number;
} {
  const played = boards.filter((b) => b.result !== '*');
  const myScore =
    Math.round(boards.reduce((acc, b) => acc + b.myBoardPoints, 0) * 10) / 10;
  const opponentScore =
    Math.round(boards.reduce((acc, b) => acc + b.opponentBoardPoints, 0) * 10) /
    10;

  let matchPoints = 0;
  if (status !== 'upcoming' && played.length > 0) {
    if (scoringRule === 'ffe_3_2_1') {
      matchPoints = myScore > opponentScore ? 3 : myScore === opponentScore ? 2 : 1;
    } else {
      matchPoints = myScore > opponentScore ? 2 : myScore === opponentScore ? 1 : 0;
    }
  }

  const myRated = boards.filter((b) => Number(b.myPlayerElo) > 0);
  const oppRated = boards.filter((b) => Number(b.opponentElo) > 0);
  const myAvgElo =
    myRated.length > 0
      ? Math.round(
          myRated.reduce((acc, b) => acc + Number(b.myPlayerElo), 0) /
            myRated.length
        )
      : 0;
  const oppAvgElo =
    oppRated.length > 0
      ? Math.round(
          oppRated.reduce((acc, b) => acc + Number(b.opponentElo), 0) /
            oppRated.length
        )
      : 0;

  return {
    myScore,
    opponentScore,
    matchPoints,
    playedBoardsCount: played.length,
    myAvgElo,
    oppAvgElo,
  };
}

export function sanitizeInterclubBoard(
  board: Partial<InterclubBoard>,
  fallbackIndex = 0
): InterclubBoard {
  const boardNumber = Math.round(
    clampNumber(Number(board.boardNumber), 1, 16, fallbackIndex + 1)
  );
  const myColor: PlayerColor = VALID_COLORS.includes(board.myColor as PlayerColor)
    ? (board.myColor as PlayerColor)
    : boardNumber % 2 === 1
    ? 'White'
    : 'Black';
  const result: InterclubBoardResult = VALID_BOARD_RESULTS.includes(
    board.result as InterclubBoardResult
  )
    ? (board.result as InterclubBoardResult)
    : '*';
  const pts = getInterclubBoardPointsFromResult(result);
  const myPlayerElo =
    Number(board.myPlayerElo) > 0
      ? Math.round(clampNumber(Number(board.myPlayerElo), 400, 3500, 0))
      : 0;
  const opponentElo =
    Number(board.opponentElo) > 0
      ? Math.round(clampNumber(Number(board.opponentElo), 400, 3500, 0))
      : 0;

  const rawEco = (board.ecoCode || '').trim().toUpperCase().slice(0, 6);
  const ecoCode = /^([A-E][0-9]{2}[A-Z0-9]{0,3})?$/.test(rawEco) ? rawEco : '';

  const rawDelta = board.eloDelta;
  const eloDelta =
    rawDelta !== undefined &&
    rawDelta !== null &&
    String(rawDelta).trim() !== '' &&
    Number.isFinite(Number(rawDelta))
      ? Math.round(clampNumber(Number(rawDelta), -150, 150, 0) * 10) / 10
      : undefined;

  return {
    boardNumber,
    myColor,
    myPlayerName: sanitizeString(
      board.myPlayerName,
      80,
      `Échiquier ${boardNumber}`
    ),
    myPlayerElo,
    isMe: Boolean(board.isMe),
    opponentName: sanitizeString(board.opponentName, 80, 'Adversaire'),
    opponentElo,
    result,
    myBoardPoints: pts.myBoardPoints,
    opponentBoardPoints: pts.opponentBoardPoints,
    eloDelta,
    ecoCode,
    notes: sanitizeString(board.notes, 300, ''),
  };
}

export function sanitizeInterclubMatchPayload(
  ownerId: string,
  input: Omit<InterclubMatch, 'id' | 'ownerId'>
): Omit<InterclubMatch, 'id'> {
  const today = new Date().toISOString().slice(0, 10);
  const datePlayed = /^\d{4}-\d{2}-\d{2}$/.test(input.datePlayed || '')
    ? input.datePlayed
    : today;

  const year = Number(datePlayed.slice(0, 4)) || new Date().getFullYear();
  const month = Number(datePlayed.slice(5, 7)) || 9;
  const defaultSeason =
    month >= 9 ? `${year}-${year + 1}` : `${year - 1}-${year}`;

  const tc: TimeControlCategory = VALID_TIME_CONTROLS.includes(input.timeControl)
    ? input.timeControl
    : 'Standard';
  const scoringRule: InterclubScoringRule = VALID_INTERCLUB_SCORING.includes(
    input.scoringRule
  )
    ? input.scoringRule
    : 'ffe_3_2_1';
  const status: InterclubMatchStatus = VALID_INTERCLUB_STATUS.includes(
    input.status
  )
    ? input.status
    : 'completed';

  const rawBoards = Array.isArray(input.boards) ? input.boards : [];
  const requestedCount = Math.round(
    clampNumber(Number(input.boardCount), 1, 16, rawBoards.length || 8)
  );

  const normalizedBoards: InterclubBoard[] = [];
  for (let i = 0; i < requestedCount; i++) {
    const existing = rawBoards[i];
    normalizedBoards.push(
      sanitizeInterclubBoard(
        existing
          ? { ...existing, boardNumber: i + 1 }
          : {
              boardNumber: i + 1,
              myColor: (i + 1) % 2 === 1 ? 'White' : 'Black',
              result: '*',
            },
        i
      )
    );
  }

  const computed = computeInterclubMatchSummary(
    normalizedBoards,
    scoringRule,
    status
  );
  const manualScoreOverride = Boolean(input.manualScoreOverride);

  const myScore = manualScoreOverride
    ? Math.round(clampNumber(Number(input.myScore), 0, 16, computed.myScore) * 10) /
      10
    : computed.myScore;
  const opponentScore = manualScoreOverride
    ? Math.round(
        clampNumber(Number(input.opponentScore), 0, 16, computed.opponentScore) *
          10
      ) / 10
    : computed.opponentScore;
  const matchPoints = manualScoreOverride
    ? Math.round(clampNumber(Number(input.matchPoints), 0, 10, computed.matchPoints))
    : computed.matchPoints;

  return {
    ownerId,
    season: sanitizeString(input.season, 20, defaultSeason),
    competition: sanitizeString(
      input.competition,
      120,
      'Interclubs Nationale'
    ),
    division: sanitizeString(input.division, 40, 'Nationale 3'),
    round: Math.round(clampNumber(Number(input.round), 1, 30, 1)),
    datePlayed,
    location: sanitizeString(input.location, 100, 'France'),
    isHome: Boolean(input.isHome),
    myClubName: sanitizeString(input.myClubName, 80, 'Mon Club'),
    myTeamName: sanitizeString(input.myTeamName, 80, 'Équipe 1'),
    opponentClubName: sanitizeString(input.opponentClubName, 80, 'Club Adverse'),
    opponentTeamName: sanitizeString(input.opponentTeamName, 80, 'Équipe Adverse'),
    timeControl: tc,
    boardCount: normalizedBoards.length,
    scoringRule,
    myScore,
    opponentScore,
    matchPoints,
    manualScoreOverride,
    status,
    boards: normalizedBoards,
    notes: sanitizeString(input.notes, 1000, ''),
  };
}
