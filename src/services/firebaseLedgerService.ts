import {
  collection,
  deleteField,
  doc,
  FieldValue,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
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
import {
  FREE_GAME_TOURNAMENT_ID,
  FREE_GAME_TOURNAMENT_NAME,
  sanitizeFideGamePayload,
  sanitizeInterclubMatchPayload,
  sanitizeMonthlyRatingPayload,
  sanitizeOpponentPayload,
  sanitizePlayerProfilePayload,
  sanitizeTournamentPayload,
} from '../utils/fideValidation';
import {
  DEFAULT_PLAYER_PROFILE,
  FideLedgerDatabase,
  FriendlyLedgerDatabase,
} from './ledgerStorageService';

export interface FirestoreKnownSets {
  fideProfileExists: boolean;
  fideProfileCreatedAt?: Timestamp;
  opponents: Set<string>;
  tournaments: Set<string>;
  archivedTournaments: Set<string>;
  games: Set<string>;
  ratingHistory: Set<string>;
  interclubMatches: Set<string>;
  archivedInterclubMatches: Set<string>;
  friendlyOpponents: Set<string>;
  friendlyTournaments: Set<string>;
  archivedFriendlyTournaments: Set<string>;
  friendlyGames: Set<string>;
}

export function createEmptyKnownSets(): FirestoreKnownSets {
  return {
    fideProfileExists: false,
    opponents: new Set(),
    tournaments: new Set(),
    archivedTournaments: new Set(),
    games: new Set(),
    ratingHistory: new Set(),
    interclubMatches: new Set(),
    archivedInterclubMatches: new Set(),
    friendlyOpponents: new Set(),
    friendlyTournaments: new Set(),
    archivedFriendlyTournaments: new Set(),
    friendlyGames: new Set(),
  };
}

export function sanitizeFirestoreDocId(rawId: string, fallbackPrefix = 'doc'): string {
  const cleaned = (rawId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 128);
  return cleaned.length >= 1
    ? cleaned
    : `${fallbackPrefix}_${Date.now().toString(36)}`;
}

function ensureIsoDate(raw: string | undefined): string {
  if (raw && /^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  return new Date().toISOString().slice(0, 10);
}

function ensureMonthPeriod(raw: string | undefined): string {
  if (raw && /^\d{4}-\d{2}$/.test(raw)) return raw;
  return new Date().toISOString().slice(0, 7);
}

function ensureFederation(raw: string | undefined): string {
  const clean = (raw || 'FRA').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  return clean.length >= 2 ? clean : 'FRA';
}

function ensureEcoCode(raw: string | undefined): string {
  const clean = (raw || '').trim().toUpperCase().slice(0, 6);
  if (/^([A-E][0-9]{2}[A-Z0-9]{0,3})?$/.test(clean)) return clean;
  return '';
}

function serializeProfileForFirestore(
  uid: string,
  profile: PlayerProfile,
  isUpdate: boolean
): Record<string, unknown> {
  const clean = sanitizePlayerProfilePayload(uid, profile);
  const fed = ensureFederation(clean.federation);

  const payload: Record<string, unknown> = {
    uid,
    displayName: clean.displayName.slice(0, 80) || 'Mon Profil Échecs',
    fideId: (clean.fideId || '').replace(/[^0-9]/g, '').slice(0, 20),
    ffeId: (clean.ffeId || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15),
    federation: fed,
    club: (clean.club || '').slice(0, 100),
    fideTitle: clean.fideTitle,
    birthYear: Math.max(1900, Math.min(2026, Math.round(clean.birthYear))),
    kFactor: clean.kFactor,
    standardElo: Math.max(800, Math.min(3500, Math.round(clean.standardElo))),
    rapidElo: Math.max(800, Math.min(3500, Math.round(clean.rapidElo))),
    blitzElo: Math.max(800, Math.min(3500, Math.round(clean.blitzElo))),
    targetElo: Math.max(800, Math.min(3500, Math.round(clean.targetElo))),
    updatedAt: serverTimestamp(),
  };

  if (clean.twoFactorAuth && clean.twoFactorAuth.secret.length >= 16) {
    payload.twoFactorAuth = {
      enabled: Boolean(clean.twoFactorAuth.enabled),
      secret: clean.twoFactorAuth.secret
        .toUpperCase()
        .replace(/[^A-Z2-7]/g, '')
        .slice(0, 64),
      accountLabel: (clean.twoFactorAuth.accountLabel || '').slice(0, 80),
      activatedAt: (
        clean.twoFactorAuth.activatedAt || new Date().toISOString()
      ).slice(0, 40),
    };
  } else if (isUpdate) {
    payload.twoFactorAuth = deleteField();
  }

  if (!isUpdate) {
    payload.createdAt = serverTimestamp();
  }

  return payload;
}

function serializeOpponentForFirestore(
  uid: string,
  opp: OpponentPlayer,
  isUpdate: boolean
): Record<string, unknown> {
  const clean = sanitizeOpponentPayload(opp);
  const payload: Record<string, unknown> = {
    ownerId: uid,
    name: clean.name.slice(0, 80) || 'ADVERSAIRE',
    isNameUncertain: Boolean(clean.isNameUncertain),
    fideId: (clean.fideId || '').replace(/[^0-9]/g, '').slice(0, 20),
    ffeId: (clean.ffeId || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15),
    elo: Math.max(0, Math.min(3500, Math.round(clean.elo))),
    standardElo: Math.max(0, Math.min(3500, Math.round(clean.standardElo))),
    rapidElo: Math.max(0, Math.min(3500, Math.round(clean.rapidElo))),
    blitzElo: Math.max(0, Math.min(3500, Math.round(clean.blitzElo))),
    isEloUnknown: Boolean(clean.isEloUnknown),
    isStandardEloUnknown: Boolean(clean.isStandardEloUnknown),
    isRapidEloUnknown: Boolean(clean.isRapidEloUnknown),
    isBlitzEloUnknown: Boolean(clean.isBlitzEloUnknown),
    title: clean.title,
    federation: ensureFederation(clean.federation),
    club: (clean.club || '').slice(0, 100),
    notes: (clean.notes || '').slice(0, 1000),
    updatedAt: serverTimestamp(),
  };

  if (!isUpdate) {
    payload.createdAt = serverTimestamp();
  }
  return payload;
}

function serializeTournamentForFirestore(
  uid: string,
  t: Tournament,
  isUpdate: boolean
): Record<string, unknown> {
  const clean = sanitizeTournamentPayload(uid, t);
  const startDate = ensureIsoDate(clean.startDate);
  const endDate = ensureIsoDate(clean.endDate || startDate);

  const payload: Record<string, unknown> = {
    ownerId: uid,
    name: clean.name.slice(0, 120) || 'Tournoi',
    location: clean.location.slice(0, 100) || 'France',
    startDate,
    endDate,
    timeControl: clean.timeControl,
    timeControlDetails:
      clean.timeControlDetails.slice(0, 100) || '90 min + 30 sec/coup',
    format: clean.format,
    totalRounds: Math.max(1, Math.min(30, Math.round(clean.totalRounds))),
    startingElo: Math.max(800, Math.min(3500, Math.round(clean.startingElo))),
    status: clean.status,
    isPaused: Boolean(clean.isPaused),
    pausedNotes: (clean.pausedNotes || '').slice(0, 300),
    pausedFields: (clean.pausedFields || [])
      .map((f) => String(f).trim().slice(0, 80))
      .filter(Boolean)
      .slice(0, 20),
    normTarget: (clean.normTarget || '').slice(0, 80),
    notes: (clean.notes || '').slice(0, 1000),
    updatedAt: serverTimestamp(),
  };

  const handleOptionalNum = (
    key: string,
    val: number | undefined,
    min: number,
    max: number,
    roundInt = true
  ) => {
    if (val !== undefined && val !== null && Number.isFinite(Number(val))) {
      const clamped = Math.max(min, Math.min(max, Number(val)));
      payload[key] = roundInt ? Math.round(clamped) : Math.round(clamped * 10) / 10;
    } else if (isUpdate) {
      payload[key] = deleteField();
    }
  };

  handleOptionalNum('totalPlayers', clean.totalPlayers, 2, 5000, true);
  handleOptionalNum('finalRank', clean.finalRank, 1, 5000, true);
  handleOptionalNum('manualPerformance', clean.manualPerformance, 400, 3800, true);
  handleOptionalNum('manualEloDelta', clean.manualEloDelta, -500, 500, false);

  if (!isUpdate) {
    payload.createdAt = serverTimestamp();
  }
  return payload;
}

function serializeGameForFirestore(
  uid: string,
  g: FideGame,
  tournamentIdMap: Map<string, string>,
  opponentIdMap: Map<string, string>,
  isUpdate: boolean
): Record<string, unknown> {
  const clean = sanitizeFideGamePayload(uid, g);
  const rawTourneyId = clean.tournamentId || FREE_GAME_TOURNAMENT_ID;
  const resolvedTournamentId =
    rawTourneyId === FREE_GAME_TOURNAMENT_ID
      ? FREE_GAME_TOURNAMENT_ID
      : tournamentIdMap.get(rawTourneyId) || sanitizeFirestoreDocId(rawTourneyId, 't');

  const payload: Record<string, unknown> = {
    ownerId: uid,
    tournamentId: resolvedTournamentId,
    tournamentName:
      resolvedTournamentId === FREE_GAME_TOURNAMENT_ID
        ? clean.tournamentName.slice(0, 120) || FREE_GAME_TOURNAMENT_NAME
        : clean.tournamentName.slice(0, 120) || 'Tournoi',
    round: Math.max(1, Math.min(50, Math.round(clean.round))),
    datePlayed: ensureIsoDate(clean.datePlayed),
    timeControl: clean.timeControl,
    playerColor: clean.playerColor,
    playerElo: Math.max(600, Math.min(3500, Math.round(clean.playerElo))),
    opponentName: clean.opponentName.slice(0, 80) || 'ADVERSAIRE',
    opponentNameUncertain: Boolean(clean.opponentNameUncertain),
    opponentFideId: (clean.opponentFideId || '').replace(/[^0-9]/g, '').slice(0, 20),
    opponentFfeId: (clean.opponentFfeId || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 15),
    opponentTitle: clean.opponentTitle,
    opponentElo: clean.opponentEloUnknown
      ? 0
      : Math.max(0, Math.min(3500, Math.round(clean.opponentElo))),
    opponentEloUnknown: Boolean(clean.opponentEloUnknown),
    opponentFederation: ensureFederation(clean.opponentFederation),
    result: clean.result,
    playerScore: clean.playerScore,
    eloChange: Math.max(-150, Math.min(150, Math.round(clean.eloChange * 10) / 10)),
    kFactorUsed: clean.kFactorUsed,
    ecoCode: ensureEcoCode(clean.ecoCode),
    openingName: (clean.openingName || '').slice(0, 120),
    movesCount: Math.max(0, Math.min(300, Math.round(clean.movesCount))),
    termination: clean.termination,
    pgn: (clean.pgn || '').slice(0, 12000),
    chessComUrl: (clean.chessComUrl || '').slice(0, 500),
    keyMomentNote: (clean.keyMomentNote || '').slice(0, 1000),
    updatedAt: serverTimestamp(),
  };

  if (clean.opponentId && clean.opponentId.trim()) {
    payload.opponentId =
      opponentIdMap.get(clean.opponentId) ||
      sanitizeFirestoreDocId(clean.opponentId, 'opp');
  } else if (isUpdate) {
    payload.opponentId = deleteField();
  }

  if (!isUpdate) {
    payload.createdAt = serverTimestamp();
  }
  return payload;
}

function serializeMonthlyRatingForFirestore(
  uid: string,
  r: MonthlyRatingRecord,
  isUpdate: boolean
): Record<string, unknown> {
  const clean = sanitizeMonthlyRatingPayload(uid, r);
  const payload: Record<string, unknown> = {
    ownerId: uid,
    period: ensureMonthPeriod(clean.period),
    standardElo: Math.max(800, Math.min(3500, Math.round(clean.standardElo))),
    rapidElo: Math.max(800, Math.min(3500, Math.round(clean.rapidElo))),
    blitzElo: Math.max(800, Math.min(3500, Math.round(clean.blitzElo))),
    standardGamesCount: Math.max(
      0,
      Math.min(200, Math.round(clean.standardGamesCount))
    ),
    standardDelta: Math.max(
      -500,
      Math.min(500, Math.round(clean.standardDelta * 10) / 10)
    ),
    standardPlayed: Boolean(clean.standardPlayed),
    rapidGamesCount: Math.max(
      0,
      Math.min(200, Math.round(clean.rapidGamesCount ?? 0))
    ),
    rapidDelta: Math.max(
      -500,
      Math.min(500, Math.round((clean.rapidDelta ?? 0) * 10) / 10)
    ),
    rapidPlayed: Boolean(clean.rapidPlayed),
    blitzGamesCount: Math.max(
      0,
      Math.min(200, Math.round(clean.blitzGamesCount ?? 0))
    ),
    blitzDelta: Math.max(
      -500,
      Math.min(500, Math.round((clean.blitzDelta ?? 0) * 10) / 10)
    ),
    blitzPlayed: Boolean(clean.blitzPlayed),
    fideRankNational: Math.max(
      0,
      Math.min(1000000, Math.round(clean.fideRankNational))
    ),
    notes: (clean.notes || '').slice(0, 400),
    updatedAt: serverTimestamp(),
  };

  if (!isUpdate) {
    payload.createdAt = serverTimestamp();
  }
  return payload;
}

function serializeInterclubMatchForFirestore(
  uid: string,
  match: InterclubMatch,
  isUpdate: boolean
): Record<string, unknown> {
  const clean = sanitizeInterclubMatchPayload(uid, match);
  const serializedBoards = clean.boards.slice(0, 16).map((b) => {
    const boardDoc: Record<string, unknown> = {
      boardNumber: b.boardNumber,
      myColor: b.myColor,
      myPlayerName: (b.myPlayerName || `Échiquier ${b.boardNumber}`).slice(0, 80),
      myPlayerElo: Math.max(0, Math.min(3500, Math.round(b.myPlayerElo))),
      isMe: Boolean(b.isMe),
      opponentName: (b.opponentName || 'Adversaire').slice(0, 80),
      opponentElo: Math.max(0, Math.min(3500, Math.round(b.opponentElo))),
      result: b.result,
      myBoardPoints: b.myBoardPoints,
      opponentBoardPoints: b.opponentBoardPoints,
      ecoCode: ensureEcoCode(b.ecoCode),
      notes: (b.notes || '').slice(0, 300),
    };
    if (typeof b.eloDelta === 'number' && Number.isFinite(b.eloDelta)) {
      boardDoc.eloDelta = Math.max(
        -150,
        Math.min(150, Math.round(b.eloDelta * 10) / 10)
      );
    }
    return boardDoc;
  });

  const payload: Record<string, unknown> = {
    ownerId: uid,
    season: clean.season.slice(0, 20) || '2025-2026',
    competition: clean.competition.slice(0, 120) || 'Interclubs Nationale',
    division: clean.division.slice(0, 40) || 'Nationale 3',
    round: Math.max(1, Math.min(30, Math.round(clean.round))),
    datePlayed: ensureIsoDate(clean.datePlayed),
    location: clean.location.slice(0, 100) || 'France',
    isHome: Boolean(clean.isHome),
    myClubName: clean.myClubName.slice(0, 80) || 'Mon Club',
    myTeamName: clean.myTeamName.slice(0, 80) || 'Équipe 1',
    opponentClubName: clean.opponentClubName.slice(0, 80) || 'Club Adverse',
    opponentTeamName: clean.opponentTeamName.slice(0, 80) || 'Équipe Adverse',
    timeControl: clean.timeControl,
    boardCount: serializedBoards.length,
    scoringRule: clean.scoringRule,
    myScore: Math.max(0, Math.min(16, Math.round(clean.myScore * 10) / 10)),
    opponentScore: Math.max(
      0,
      Math.min(16, Math.round(clean.opponentScore * 10) / 10)
    ),
    matchPoints: Math.max(0, Math.min(10, Math.round(clean.matchPoints))),
    manualScoreOverride: Boolean(clean.manualScoreOverride),
    status: clean.status,
    boards: serializedBoards,
    notes: (clean.notes || '').slice(0, 1000),
    updatedAt: serverTimestamp(),
  };

  if (!isUpdate) {
    payload.createdAt = serverTimestamp();
  }
  return payload;
}

function deserializeProfile(uid: string, data: Record<string, unknown>): PlayerProfile {
  const raw2fa = data.twoFactorAuth as Record<string, unknown> | undefined;
  return {
    uid,
    displayName: String(data.displayName || DEFAULT_PLAYER_PROFILE.displayName),
    fideId: String(data.fideId ?? ''),
    ffeId: String(data.ffeId ?? ''),
    federation: String(data.federation || 'FRA'),
    club: String(data.club ?? ''),
    fideTitle: (data.fideTitle as FideTitle) || 'None',
    birthYear: Number(data.birthYear) || 2000,
    kFactor:
      data.kFactor === 10 || data.kFactor === 40 ? data.kFactor : 20,
    standardElo: Number(data.standardElo) || 1500,
    rapidElo: Number(data.rapidElo) || 1500,
    blitzElo: Number(data.blitzElo) || 1500,
    targetElo: Number(data.targetElo) || 1800,
    twoFactorAuth:
      raw2fa && typeof raw2fa.secret === 'string' && raw2fa.secret.length >= 16
        ? {
            enabled: Boolean(raw2fa.enabled),
            secret: raw2fa.secret,
            accountLabel:
              typeof raw2fa.accountLabel === 'string'
                ? raw2fa.accountLabel
                : undefined,
            activatedAt:
              typeof raw2fa.activatedAt === 'string'
                ? raw2fa.activatedAt
                : undefined,
          }
        : undefined,
  };
}

function deserializeOpponent(id: string, data: Record<string, unknown>): OpponentPlayer {
  return {
    id,
    name: String(data.name || 'ADVERSAIRE'),
    isNameUncertain: Boolean(data.isNameUncertain),
    fideId: String(data.fideId ?? ''),
    ffeId: String(data.ffeId ?? ''),
    elo: Number(data.elo) || 0,
    standardElo: Number(data.standardElo ?? data.elo) || 0,
    rapidElo: Number(data.rapidElo) || 0,
    blitzElo: Number(data.blitzElo) || 0,
    isEloUnknown: Boolean(data.isEloUnknown),
    isStandardEloUnknown: Boolean(data.isStandardEloUnknown),
    isRapidEloUnknown: Boolean(data.isRapidEloUnknown),
    isBlitzEloUnknown: Boolean(data.isBlitzEloUnknown),
    title: (data.title as FideTitle) || 'None',
    federation: String(data.federation || 'FRA'),
    club: String(data.club ?? ''),
    notes: String(data.notes ?? ''),
  };
}

function deserializeTournament(id: string, data: Record<string, unknown>): Tournament {
  return {
    id,
    ownerId: String(data.ownerId || 'default_player'),
    name: String(data.name || 'Tournoi'),
    location: String(data.location || 'France'),
    startDate: String(data.startDate || new Date().toISOString().slice(0, 10)),
    endDate: String(data.endDate || new Date().toISOString().slice(0, 10)),
    timeControl: (data.timeControl as TimeControlCategory) || 'Standard',
    timeControlDetails: String(data.timeControlDetails || '90 min + 30 sec/coup'),
    format: (data.format as TournamentFormat) || 'Swiss',
    totalRounds: Number(data.totalRounds) || 9,
    totalPlayers:
      typeof data.totalPlayers === 'number' ? data.totalPlayers : undefined,
    finalRank: typeof data.finalRank === 'number' ? data.finalRank : undefined,
    startingElo: Number(data.startingElo) || 1500,
    status: (data.status as TournamentStatus) || 'completed',
    isPaused: Boolean(data.isPaused),
    pausedNotes: String(data.pausedNotes ?? ''),
    pausedFields: Array.isArray(data.pausedFields)
      ? data.pausedFields.map(String)
      : [],
    normTarget: String(data.normTarget ?? ''),
    notes: String(data.notes ?? ''),
    manualPerformance:
      typeof data.manualPerformance === 'number'
        ? data.manualPerformance
        : undefined,
    manualEloDelta:
      typeof data.manualEloDelta === 'number' ? data.manualEloDelta : undefined,
  };
}

function deserializeGame(id: string, data: Record<string, unknown>): FideGame {
  const scoreRaw = Number(data.playerScore);
  const playerScore: 0 | 0.5 | 1 =
    scoreRaw === 1 ? 1 : scoreRaw === 0 ? 0 : 0.5;
  return {
    id,
    ownerId: String(data.ownerId || 'default_player'),
    tournamentId: String(data.tournamentId || FREE_GAME_TOURNAMENT_ID),
    tournamentName: String(data.tournamentName || FREE_GAME_TOURNAMENT_NAME),
    round: Number(data.round) || 1,
    datePlayed: String(data.datePlayed || new Date().toISOString().slice(0, 10)),
    timeControl: (data.timeControl as TimeControlCategory) || 'Standard',
    playerColor: (data.playerColor as PlayerColor) || 'White',
    playerElo: Number(data.playerElo) || 1500,
    opponentId:
      typeof data.opponentId === 'string' && data.opponentId
        ? data.opponentId
        : undefined,
    opponentName: String(data.opponentName || 'ADVERSAIRE'),
    opponentNameUncertain: Boolean(data.opponentNameUncertain),
    opponentFideId: String(data.opponentFideId ?? ''),
    opponentFfeId: String(data.opponentFfeId ?? ''),
    opponentTitle: (data.opponentTitle as FideTitle) || 'None',
    opponentElo: Number(data.opponentElo) || 0,
    opponentEloUnknown: Boolean(data.opponentEloUnknown),
    opponentFederation: String(data.opponentFederation || 'FRA'),
    result: (data.result as GameResult) || '1/2-1/2',
    playerScore,
    eloChange: Number(data.eloChange) || 0,
    kFactorUsed:
      data.kFactorUsed === 10 || data.kFactorUsed === 40
        ? data.kFactorUsed
        : 20,
    ecoCode: String(data.ecoCode ?? ''),
    openingName: String(data.openingName ?? ''),
    movesCount: Number(data.movesCount) || 0,
    termination: (data.termination as GameTermination) || 'Resignation',
    pgn: String(data.pgn ?? ''),
    chessComUrl: String(data.chessComUrl ?? ''),
    keyMomentNote: String(data.keyMomentNote ?? ''),
  };
}

function deserializeMonthlyRating(
  id: string,
  data: Record<string, unknown>
): MonthlyRatingRecord {
  return {
    id,
    ownerId: String(data.ownerId || 'default_player'),
    period: String(data.period || new Date().toISOString().slice(0, 7)),
    standardElo: Number(data.standardElo) || 1500,
    rapidElo: Number(data.rapidElo) || 1500,
    blitzElo: Number(data.blitzElo) || 1500,
    standardGamesCount: Number(data.standardGamesCount) || 0,
    standardDelta: Number(data.standardDelta) || 0,
    standardPlayed: Boolean(data.standardPlayed),
    rapidGamesCount: Number(data.rapidGamesCount) || 0,
    rapidDelta: Number(data.rapidDelta) || 0,
    rapidPlayed: Boolean(data.rapidPlayed),
    blitzGamesCount: Number(data.blitzGamesCount) || 0,
    blitzDelta: Number(data.blitzDelta) || 0,
    blitzPlayed: Boolean(data.blitzPlayed),
    fideRankNational: Number(data.fideRankNational) || 0,
    notes: String(data.notes ?? ''),
  };
}

function deserializeInterclubMatch(
  id: string,
  data: Record<string, unknown>
): InterclubMatch {
  const rawBoards = Array.isArray(data.boards) ? data.boards : [];
  const boards: InterclubBoard[] = rawBoards.map((raw, idx) => {
    const b = (raw || {}) as Record<string, unknown>;
    const myPtRaw = Number(b.myBoardPoints);
    const oppPtRaw = Number(b.opponentBoardPoints);
    return {
      boardNumber: Number(b.boardNumber) || idx + 1,
      myColor: (b.myColor as PlayerColor) || ((idx + 1) % 2 === 1 ? 'White' : 'Black'),
      myPlayerName: String(b.myPlayerName || `Échiquier ${idx + 1}`),
      myPlayerElo: Number(b.myPlayerElo) || 0,
      isMe: Boolean(b.isMe),
      opponentName: String(b.opponentName || 'Adversaire'),
      opponentElo: Number(b.opponentElo) || 0,
      result: (b.result as InterclubBoardResult) || '*',
      myBoardPoints: myPtRaw === 1 ? 1 : myPtRaw === 0.5 ? 0.5 : 0,
      opponentBoardPoints: oppPtRaw === 1 ? 1 : oppPtRaw === 0.5 ? 0.5 : 0,
      eloDelta: typeof b.eloDelta === 'number' ? b.eloDelta : undefined,
      ecoCode: String(b.ecoCode ?? ''),
      notes: String(b.notes ?? ''),
    };
  });

  return {
    id,
    ownerId: String(data.ownerId || 'default_player'),
    season: String(data.season || '2025-2026'),
    competition: String(data.competition || 'Interclubs Nationale'),
    division: String(data.division || 'Nationale 3'),
    round: Number(data.round) || 1,
    datePlayed: String(data.datePlayed || new Date().toISOString().slice(0, 10)),
    location: String(data.location || 'France'),
    isHome: Boolean(data.isHome),
    myClubName: String(data.myClubName || 'Mon Club'),
    myTeamName: String(data.myTeamName || 'Équipe 1'),
    opponentClubName: String(data.opponentClubName || 'Club Adverse'),
    opponentTeamName: String(data.opponentTeamName || 'Équipe Adverse'),
    timeControl: (data.timeControl as TimeControlCategory) || 'Standard',
    boardCount: Number(data.boardCount) || boards.length || 8,
    scoringRule: (data.scoringRule as InterclubScoringRule) || 'ffe_3_2_1',
    myScore: Number(data.myScore) || 0,
    opponentScore: Number(data.opponentScore) || 0,
    matchPoints: Number(data.matchPoints) || 0,
    manualScoreOverride: Boolean(data.manualScoreOverride),
    status: (data.status as InterclubMatchStatus) || 'completed',
    boards,
    notes: String(data.notes ?? ''),
  };
}

export async function fetchPlayerProfileFromFirestore(
  uid: string
): Promise<PlayerProfile | null> {
  const path = `players/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'players', uid));
    if (!snap.exists()) return null;
    return deserializeProfile(uid, snap.data() as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function upsertPlayerProfileInFirestore(
  uid: string,
  profile: PlayerProfile
): Promise<void> {
  const path = `players/${uid}`;
  try {
    const ref = doc(db, 'players', uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, serializeProfileForFirestore(uid, profile, true));
    } else {
      await setDoc(ref, serializeProfileForFirestore(uid, profile, false));
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

type BatchOp =
  | { type: 'set'; path: string; docId: string; data: Record<string, unknown> }
  | { type: 'update'; path: string; docId: string; data: Record<string, unknown> }
  | { type: 'delete'; path: string; docId: string };

async function commitBatchedOps(ops: BatchOp[]): Promise<number> {
  if (ops.length === 0) return 0;
  const CHUNK_SIZE = 400;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const chunk = ops.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const op of chunk) {
      const ref = doc(db, op.path, op.docId);
      if (op.type === 'set') {
        batch.set(ref, op.data);
      } else if (op.type === 'update') {
        batch.update(ref, op.data);
      } else {
        batch.delete(ref);
      }
    }
    try {
      await batch.commit();
    } catch (err) {
      const sample = chunk[0];
      handleFirestoreError(
        err,
        sample.type === 'delete'
          ? OperationType.DELETE
          : sample.type === 'update'
          ? OperationType.UPDATE
          : OperationType.CREATE,
        `${sample.path}/${sample.docId}`
      );
    }
  }
  return ops.length;
}

function stableCompareJson(val: unknown): string {
  return JSON.stringify(val, (_key, v) =>
    v instanceof FieldValue ? '__SERVER_TS__' : v
  );
}

/**
 * Synchronise de façon différentielle toute la base FIDE (#1) vers Firestore.
 * Respecte l'ordre relationnel : Tournois créés/mis à jour AVANT les Parties ;
 * Parties supprimées AVANT les Tournois.
 */
export async function syncFideLedgerToFirestore(
  uid: string,
  nextDb: FideLedgerDatabase,
  prevDb: FideLedgerDatabase | null,
  knownSets: FirestoreKnownSets
): Promise<{
  syncedDb: FideLedgerDatabase;
  writesCount: number;
}> {
  // 1. S'assurer qu'on connaît l'état réel sur Firestore si knownSets est vide
  const [profSnap, oppSnap, tourneySnap, gameSnap, ratingSnap, interclubSnap] =
    await Promise.all([
      getDoc(doc(db, 'players', uid)).catch((err) =>
        handleFirestoreError(err, OperationType.GET, `players/${uid}`)
      ),
      getDocs(query(collection(db, 'opponents'), where('ownerId', '==', uid))).catch(
        (err) => handleFirestoreError(err, OperationType.LIST, 'opponents')
      ),
      getDocs(query(collection(db, 'tournaments'), where('ownerId', '==', uid))).catch(
        (err) => handleFirestoreError(err, OperationType.LIST, 'tournaments')
      ),
      getDocs(query(collection(db, 'games'), where('ownerId', '==', uid))).catch(
        (err) => handleFirestoreError(err, OperationType.LIST, 'games')
      ),
      getDocs(
        query(collection(db, 'ratingHistory'), where('ownerId', '==', uid))
      ).catch((err) =>
        handleFirestoreError(err, OperationType.LIST, 'ratingHistory')
      ),
      getDocs(
        query(collection(db, 'interclubMatches'), where('ownerId', '==', uid))
      ).catch((err) =>
        handleFirestoreError(err, OperationType.LIST, 'interclubMatches')
      ),
    ]);

  knownSets.fideProfileExists = profSnap.exists();
  knownSets.opponents = new Set(oppSnap.docs.map((d) => d.id));
  knownSets.tournaments = new Set(tourneySnap.docs.map((d) => d.id));
  knownSets.archivedTournaments = new Set(
    tourneySnap.docs
      .filter((d) => d.data().status === 'archived')
      .map((d) => d.id)
  );
  knownSets.games = new Set(gameSnap.docs.map((d) => d.id));
  knownSets.ratingHistory = new Set(ratingSnap.docs.map((d) => d.id));
  knownSets.interclubMatches = new Set(interclubSnap.docs.map((d) => d.id));
  knownSets.archivedInterclubMatches = new Set(
    interclubSnap.docs
      .filter((d) => d.data().status === 'archived')
      .map((d) => d.id)
  );

  const oppIdMap = new Map<string, string>();
  const normalizedOpps: OpponentPlayer[] = nextDb.opponents.map((o, idx) => {
    const safeId = sanitizeFirestoreDocId(o.id, `opp_${idx}`);
    oppIdMap.set(o.id, safeId);
    return { ...o, id: safeId };
  });

  const tourneyIdMap = new Map<string, string>();
  const normalizedTournaments: Tournament[] = nextDb.tournaments.map((t, idx) => {
    const safeId = sanitizeFirestoreDocId(t.id, `t_${idx}`);
    tourneyIdMap.set(t.id, safeId);
    return { ...t, id: safeId, ownerId: uid };
  });

  const normalizedGames: FideGame[] = nextDb.games.map((g, idx) => {
    const safeId = sanitizeFirestoreDocId(g.id, `g_${idx}`);
    const safeTournamentId =
      !g.tournamentId || g.tournamentId === FREE_GAME_TOURNAMENT_ID
        ? FREE_GAME_TOURNAMENT_ID
        : tourneyIdMap.get(g.tournamentId) ||
          sanitizeFirestoreDocId(g.tournamentId, 't');
    const safeOppId = g.opponentId
      ? oppIdMap.get(g.opponentId) || sanitizeFirestoreDocId(g.opponentId, 'opp')
      : undefined;
    return {
      ...g,
      id: safeId,
      ownerId: uid,
      tournamentId: safeTournamentId,
      opponentId: safeOppId,
    };
  });

  const normalizedRatings: MonthlyRatingRecord[] = nextDb.ratingHistory.map(
    (r, idx) => ({
      ...r,
      id: sanitizeFirestoreDocId(
        r.id || `fide_${ensureMonthPeriod(r.period).replace('-', '_')}`,
        `r_${idx}`
      ),
      ownerId: uid,
    })
  );

  const normalizedInterclubs: InterclubMatch[] = (
    nextDb.interclubMatches || []
  ).map((m, idx) => ({
    ...m,
    id: sanitizeFirestoreDocId(m.id, `ic_${idx}`),
    ownerId: uid,
  }));

  const prevOppMap = new Map((prevDb?.opponents || []).map((o) => [o.id, o]));
  const prevTournMap = new Map(
    (prevDb?.tournaments || []).map((t) => [t.id, t])
  );
  const prevGameMap = new Map((prevDb?.games || []).map((g) => [g.id, g]));
  const prevRatingMap = new Map(
    (prevDb?.ratingHistory || []).map((r) => [r.id, r])
  );
  const prevInterclubMap = new Map(
    (prevDb?.interclubMatches || []).map((m) => [m.id, m])
  );

  // Phase 1 : Profil + Opponents + Tournaments + RatingHistory + InterclubMatches (créations & updates)
  const stage1Ops: BatchOp[] = [];

  const profileChanged =
    !knownSets.fideProfileExists ||
    !prevDb ||
    stableCompareJson(prevDb.profile) !== stableCompareJson(nextDb.profile);
  if (profileChanged) {
    stage1Ops.push({
      type: knownSets.fideProfileExists ? 'update' : 'set',
      path: 'players',
      docId: uid,
      data: serializeProfileForFirestore(
        uid,
        nextDb.profile,
        knownSets.fideProfileExists
      ),
    });
  }

  for (const opp of normalizedOpps) {
    const exists = knownSets.opponents.has(opp.id);
    const prev = prevOppMap.get(opp.id);
    if (!exists || !prev || stableCompareJson(prev) !== stableCompareJson(opp)) {
      stage1Ops.push({
        type: exists ? 'update' : 'set',
        path: 'opponents',
        docId: opp.id,
        data: serializeOpponentForFirestore(uid, opp, exists),
      });
    }
  }

  for (const t of normalizedTournaments) {
    const exists = knownSets.tournaments.has(t.id);
    if (exists && knownSets.archivedTournaments.has(t.id)) {
      continue;
    }
    const prev = prevTournMap.get(t.id);
    if (!exists || !prev || stableCompareJson(prev) !== stableCompareJson(t)) {
      stage1Ops.push({
        type: exists ? 'update' : 'set',
        path: 'tournaments',
        docId: t.id,
        data: serializeTournamentForFirestore(uid, t, exists),
      });
    }
  }

  for (const r of normalizedRatings) {
    const exists = knownSets.ratingHistory.has(r.id);
    const prev = prevRatingMap.get(r.id);
    if (!exists || !prev || stableCompareJson(prev) !== stableCompareJson(r)) {
      stage1Ops.push({
        type: exists ? 'update' : 'set',
        path: 'ratingHistory',
        docId: r.id,
        data: serializeMonthlyRatingForFirestore(uid, r, exists),
      });
    }
  }

  for (const m of normalizedInterclubs) {
    const exists = knownSets.interclubMatches.has(m.id);
    if (exists && knownSets.archivedInterclubMatches.has(m.id)) {
      continue;
    }
    const prev = prevInterclubMap.get(m.id);
    if (!exists || !prev || stableCompareJson(prev) !== stableCompareJson(m)) {
      stage1Ops.push({
        type: exists ? 'update' : 'set',
        path: 'interclubMatches',
        docId: m.id,
        data: serializeInterclubMatchForFirestore(uid, m, exists),
      });
    }
  }

  // Phase 2 : Games (créations, updates, et suppressions de games)
  const stage2Ops: BatchOp[] = [];
  const nextGameIds = new Set(normalizedGames.map((g) => g.id));
  for (const g of normalizedGames) {
    const exists = knownSets.games.has(g.id);
    const prev = prevGameMap.get(g.id);
    if (!exists || !prev || stableCompareJson(prev) !== stableCompareJson(g)) {
      stage2Ops.push({
        type: exists ? 'update' : 'set',
        path: 'games',
        docId: g.id,
        data: serializeGameForFirestore(
          uid,
          g,
          tourneyIdMap,
          oppIdMap,
          exists
        ),
      });
    }
  }
  for (const existingGameId of knownSets.games) {
    if (!nextGameIds.has(existingGameId)) {
      stage2Ops.push({
        type: 'delete',
        path: 'games',
        docId: existingGameId,
      });
    }
  }

  // Phase 3 : Suppressions de Tournaments / Opponents / RatingHistory / InterclubMatches (après Games)
  const stage3Ops: BatchOp[] = [];
  const nextTourneyIds = new Set(normalizedTournaments.map((t) => t.id));
  for (const existingTId of knownSets.tournaments) {
    if (!nextTourneyIds.has(existingTId)) {
      stage3Ops.push({
        type: 'delete',
        path: 'tournaments',
        docId: existingTId,
      });
    }
  }
  const nextOppIds = new Set(normalizedOpps.map((o) => o.id));
  for (const existingOppId of knownSets.opponents) {
    if (!nextOppIds.has(existingOppId)) {
      stage3Ops.push({
        type: 'delete',
        path: 'opponents',
        docId: existingOppId,
      });
    }
  }
  const nextRatingIds = new Set(normalizedRatings.map((r) => r.id));
  for (const existingRatingId of knownSets.ratingHistory) {
    if (!nextRatingIds.has(existingRatingId)) {
      stage3Ops.push({
        type: 'delete',
        path: 'ratingHistory',
        docId: existingRatingId,
      });
    }
  }
  const nextInterclubIds = new Set(normalizedInterclubs.map((m) => m.id));
  for (const existingIcId of knownSets.interclubMatches) {
    if (!nextInterclubIds.has(existingIcId)) {
      stage3Ops.push({
        type: 'delete',
        path: 'interclubMatches',
        docId: existingIcId,
      });
    }
  }

  let totalWrites = 0;
  totalWrites += await commitBatchedOps(stage1Ops);
  totalWrites += await commitBatchedOps(stage2Ops);
  totalWrites += await commitBatchedOps(stage3Ops);

  const syncedDb: FideLedgerDatabase = {
    ...nextDb,
    version: (nextDb.version || 1) + 1,
    updatedAt: new Date().toISOString(),
    profile: { ...nextDb.profile, uid },
    opponents: normalizedOpps,
    tournaments: normalizedTournaments,
    games: normalizedGames,
    ratingHistory: normalizedRatings,
    interclubMatches: normalizedInterclubs,
  };

  return { syncedDb, writesCount: totalWrites };
}

/**
 * Synchronise de façon différentielle la base Parties Amicales (#2) vers Firestore.
 */
export async function syncFriendlyLedgerToFirestore(
  uid: string,
  nextDb: FriendlyLedgerDatabase,
  prevDb: FriendlyLedgerDatabase | null,
  knownSets: FirestoreKnownSets
): Promise<{
  syncedDb: FriendlyLedgerDatabase;
  writesCount: number;
}> {
  const [oppSnap, tourneySnap, gameSnap] = await Promise.all([
    getDocs(
      query(collection(db, 'friendlyOpponents'), where('ownerId', '==', uid))
    ).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, 'friendlyOpponents')
    ),
    getDocs(
      query(collection(db, 'friendlyTournaments'), where('ownerId', '==', uid))
    ).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, 'friendlyTournaments')
    ),
    getDocs(
      query(collection(db, 'friendlyGames'), where('ownerId', '==', uid))
    ).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, 'friendlyGames')
    ),
  ]);

  knownSets.friendlyOpponents = new Set(oppSnap.docs.map((d) => d.id));
  knownSets.friendlyTournaments = new Set(tourneySnap.docs.map((d) => d.id));
  knownSets.archivedFriendlyTournaments = new Set(
    tourneySnap.docs
      .filter((d) => d.data().status === 'archived')
      .map((d) => d.id)
  );
  knownSets.friendlyGames = new Set(gameSnap.docs.map((d) => d.id));

  const oppIdMap = new Map<string, string>();
  const normalizedOpps: OpponentPlayer[] = nextDb.opponents.map((o, idx) => {
    const safeId = sanitizeFirestoreDocId(o.id, `f_opp_${idx}`);
    oppIdMap.set(o.id, safeId);
    return { ...o, id: safeId };
  });

  const tourneyIdMap = new Map<string, string>();
  const normalizedTournaments: Tournament[] = nextDb.tournaments.map((t, idx) => {
    const safeId = sanitizeFirestoreDocId(t.id, `ft_${idx}`);
    tourneyIdMap.set(t.id, safeId);
    return { ...t, id: safeId, ownerId: uid };
  });

  const normalizedGames: FideGame[] = nextDb.games.map((g, idx) => {
    const safeId = sanitizeFirestoreDocId(g.id, `fg_${idx}`);
    const safeTournamentId =
      !g.tournamentId || g.tournamentId === FREE_GAME_TOURNAMENT_ID
        ? FREE_GAME_TOURNAMENT_ID
        : tourneyIdMap.get(g.tournamentId) ||
          sanitizeFirestoreDocId(g.tournamentId, 'ft');
    const safeOppId = g.opponentId
      ? oppIdMap.get(g.opponentId) ||
        sanitizeFirestoreDocId(g.opponentId, 'f_opp')
      : undefined;
    return {
      ...g,
      id: safeId,
      ownerId: uid,
      eloChange: 0,
      tournamentId: safeTournamentId,
      opponentId: safeOppId,
    };
  });

  const prevOppMap = new Map((prevDb?.opponents || []).map((o) => [o.id, o]));
  const prevTournMap = new Map(
    (prevDb?.tournaments || []).map((t) => [t.id, t])
  );
  const prevGameMap = new Map((prevDb?.games || []).map((g) => [g.id, g]));

  const stage1Ops: BatchOp[] = [];
  for (const opp of normalizedOpps) {
    const exists = knownSets.friendlyOpponents.has(opp.id);
    const prev = prevOppMap.get(opp.id);
    if (!exists || !prev || stableCompareJson(prev) !== stableCompareJson(opp)) {
      stage1Ops.push({
        type: exists ? 'update' : 'set',
        path: 'friendlyOpponents',
        docId: opp.id,
        data: serializeOpponentForFirestore(uid, opp, exists),
      });
    }
  }

  for (const t of normalizedTournaments) {
    const exists = knownSets.friendlyTournaments.has(t.id);
    if (exists && knownSets.archivedFriendlyTournaments.has(t.id)) {
      continue;
    }
    const prev = prevTournMap.get(t.id);
    if (!exists || !prev || stableCompareJson(prev) !== stableCompareJson(t)) {
      stage1Ops.push({
        type: exists ? 'update' : 'set',
        path: 'friendlyTournaments',
        docId: t.id,
        data: serializeTournamentForFirestore(uid, t, exists),
      });
    }
  }

  const stage2Ops: BatchOp[] = [];
  const nextGameIds = new Set(normalizedGames.map((g) => g.id));
  for (const g of normalizedGames) {
    const exists = knownSets.friendlyGames.has(g.id);
    const prev = prevGameMap.get(g.id);
    if (!exists || !prev || stableCompareJson(prev) !== stableCompareJson(g)) {
      stage2Ops.push({
        type: exists ? 'update' : 'set',
        path: 'friendlyGames',
        docId: g.id,
        data: serializeGameForFirestore(
          uid,
          g,
          tourneyIdMap,
          oppIdMap,
          exists
        ),
      });
    }
  }
  for (const existingGameId of knownSets.friendlyGames) {
    if (!nextGameIds.has(existingGameId)) {
      stage2Ops.push({
        type: 'delete',
        path: 'friendlyGames',
        docId: existingGameId,
      });
    }
  }

  const stage3Ops: BatchOp[] = [];
  const nextTourneyIds = new Set(normalizedTournaments.map((t) => t.id));
  for (const existingTId of knownSets.friendlyTournaments) {
    if (!nextTourneyIds.has(existingTId)) {
      stage3Ops.push({
        type: 'delete',
        path: 'friendlyTournaments',
        docId: existingTId,
      });
    }
  }
  const nextOppIds = new Set(normalizedOpps.map((o) => o.id));
  for (const existingOppId of knownSets.friendlyOpponents) {
    if (!nextOppIds.has(existingOppId)) {
      stage3Ops.push({
        type: 'delete',
        path: 'friendlyOpponents',
        docId: existingOppId,
      });
    }
  }

  let totalWrites = 0;
  totalWrites += await commitBatchedOps(stage1Ops);
  totalWrites += await commitBatchedOps(stage2Ops);
  totalWrites += await commitBatchedOps(stage3Ops);

  const syncedDb: FriendlyLedgerDatabase = {
    ...nextDb,
    ledgerType: 'friendly_chess_ledger',
    version: (nextDb.version || 1) + 1,
    updatedAt: new Date().toISOString(),
    opponents: normalizedOpps,
    tournaments: normalizedTournaments,
    games: normalizedGames,
  };

  return { syncedDb, writesCount: totalWrites };
}

/**
 * Abonnements temps réel Firestore (`onSnapshot`) sur les 9 collections (Base FIDE + Interclub + Base Amicale).
 */
export function subscribeToUserLedgers(
  uid: string,
  knownSets: FirestoreKnownSets,
  callbacks: {
    onProfile: (profile: PlayerProfile | null) => void;
    onOpponents: (opponents: OpponentPlayer[]) => void;
    onTournaments: (tournaments: Tournament[]) => void;
    onGames: (games: FideGame[]) => void;
    onRatingHistory: (records: MonthlyRatingRecord[]) => void;
    onInterclubMatches: (matches: InterclubMatch[]) => void;
    onFriendlyOpponents: (opponents: OpponentPlayer[]) => void;
    onFriendlyTournaments: (tournaments: Tournament[]) => void;
    onFriendlyGames: (games: FideGame[]) => void;
    onError: (err: Error, path: string) => void;
  }
): () => void {
  const wrapError = (
    err: unknown,
    op: OperationType,
    path: string
  ) => {
    try {
      handleFirestoreError(err, op, path);
    } catch (structuredErr) {
      callbacks.onError(
        structuredErr instanceof Error
          ? structuredErr
          : new Error(String(structuredErr)),
        path
      );
    }
  };

  const unsubProfile = onSnapshot(
    doc(db, 'players', uid),
    (snap) => {
      knownSets.fideProfileExists = snap.exists();
      if (!snap.exists()) {
        callbacks.onProfile(null);
      } else {
        callbacks.onProfile(
          deserializeProfile(uid, snap.data() as Record<string, unknown>)
        );
      }
    },
    (err) => wrapError(err, OperationType.GET, `players/${uid}`)
  );

  const unsubOpponents = onSnapshot(
    query(collection(db, 'opponents'), where('ownerId', '==', uid)),
    (snap) => {
      knownSets.opponents = new Set(snap.docs.map((d) => d.id));
      callbacks.onOpponents(
        snap.docs.map((d) =>
          deserializeOpponent(d.id, d.data() as Record<string, unknown>)
        )
      );
    },
    (err) => wrapError(err, OperationType.LIST, 'opponents')
  );

  const unsubTournaments = onSnapshot(
    query(collection(db, 'tournaments'), where('ownerId', '==', uid)),
    (snap) => {
      knownSets.tournaments = new Set(snap.docs.map((d) => d.id));
      knownSets.archivedTournaments = new Set(
        snap.docs
          .filter((d) => d.data().status === 'archived')
          .map((d) => d.id)
      );
      callbacks.onTournaments(
        snap.docs.map((d) =>
          deserializeTournament(d.id, d.data() as Record<string, unknown>)
        )
      );
    },
    (err) => wrapError(err, OperationType.LIST, 'tournaments')
  );

  const unsubGames = onSnapshot(
    query(collection(db, 'games'), where('ownerId', '==', uid)),
    (snap) => {
      knownSets.games = new Set(snap.docs.map((d) => d.id));
      callbacks.onGames(
        snap.docs.map((d) =>
          deserializeGame(d.id, d.data() as Record<string, unknown>)
        )
      );
    },
    (err) => wrapError(err, OperationType.LIST, 'games')
  );

  const unsubRatings = onSnapshot(
    query(collection(db, 'ratingHistory'), where('ownerId', '==', uid)),
    (snap) => {
      knownSets.ratingHistory = new Set(snap.docs.map((d) => d.id));
      callbacks.onRatingHistory(
        snap.docs.map((d) =>
          deserializeMonthlyRating(d.id, d.data() as Record<string, unknown>)
        )
      );
    },
    (err) => wrapError(err, OperationType.LIST, 'ratingHistory')
  );

  const unsubInterclubMatches = onSnapshot(
    query(collection(db, 'interclubMatches'), where('ownerId', '==', uid)),
    (snap) => {
      knownSets.interclubMatches = new Set(snap.docs.map((d) => d.id));
      knownSets.archivedInterclubMatches = new Set(
        snap.docs
          .filter((d) => d.data().status === 'archived')
          .map((d) => d.id)
      );
      callbacks.onInterclubMatches(
        snap.docs.map((d) =>
          deserializeInterclubMatch(d.id, d.data() as Record<string, unknown>)
        )
      );
    },
    (err) => wrapError(err, OperationType.LIST, 'interclubMatches')
  );

  const unsubFriendlyOpponents = onSnapshot(
    query(collection(db, 'friendlyOpponents'), where('ownerId', '==', uid)),
    (snap) => {
      knownSets.friendlyOpponents = new Set(snap.docs.map((d) => d.id));
      callbacks.onFriendlyOpponents(
        snap.docs.map((d) =>
          deserializeOpponent(d.id, d.data() as Record<string, unknown>)
        )
      );
    },
    (err) => wrapError(err, OperationType.LIST, 'friendlyOpponents')
  );

  const unsubFriendlyTournaments = onSnapshot(
    query(collection(db, 'friendlyTournaments'), where('ownerId', '==', uid)),
    (snap) => {
      knownSets.friendlyTournaments = new Set(snap.docs.map((d) => d.id));
      knownSets.archivedFriendlyTournaments = new Set(
        snap.docs
          .filter((d) => d.data().status === 'archived')
          .map((d) => d.id)
      );
      callbacks.onFriendlyTournaments(
        snap.docs.map((d) =>
          deserializeTournament(d.id, d.data() as Record<string, unknown>)
        )
      );
    },
    (err) => wrapError(err, OperationType.LIST, 'friendlyTournaments')
  );

  const unsubFriendlyGames = onSnapshot(
    query(collection(db, 'friendlyGames'), where('ownerId', '==', uid)),
    (snap) => {
      knownSets.friendlyGames = new Set(snap.docs.map((d) => d.id));
      callbacks.onFriendlyGames(
        snap.docs.map((d) =>
          deserializeGame(d.id, d.data() as Record<string, unknown>)
        )
      );
    },
    (err) => wrapError(err, OperationType.LIST, 'friendlyGames')
  );

  return () => {
    unsubProfile();
    unsubOpponents();
    unsubTournaments();
    unsubGames();
    unsubRatings();
    unsubInterclubMatches();
    unsubFriendlyOpponents();
    unsubFriendlyTournaments();
    unsubFriendlyGames();
  };
}
