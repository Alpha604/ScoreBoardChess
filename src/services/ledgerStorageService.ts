import {
  FideGame,
  InterclubMatch,
  MonthlyRatingRecord,
  OpponentPlayer,
  PlayerProfile,
  Tournament,
} from '../types/fide';
import {
  formatPlayerNameLastFirst,
  FREE_GAME_TOURNAMENT_ID,
  FREE_GAME_TOURNAMENT_NAME,
  hasQuestionMarkInName,
  sanitizeInterclubMatchPayload,
  stripQuestionMarkFromName,
} from '../utils/fideValidation';

// Anciens identifiants JSONBin (uniquement utilisés pour l'assistant de migration 1-clic)
export const LEGACY_JSONBIN_FIDE_BIN_ID = '6ac7d7e6ac6210605a20528d';
export const LEGACY_JSONBIN_FIDE_MASTER_KEY =
  '$2a$10$JryE9oeTsODdtBZ1Bw4H1upy2iTTEu3lKWoCGYVNoGXylvwIZHDwG';
export const LEGACY_JSONBIN_FRIENDLY_BIN_ID = '6aca804bffd5d160535fa90f';
export const LEGACY_JSONBIN_FRIENDLY_MASTER_KEY =
  '$2a$10$JryE9oeTsODdtBZ1Bw4H1upy2iTTEu3lKWoCGYVNoGXylvwIZHDwG';

const LOCAL_STORAGE_FIDE_CACHE_KEY = 'fide_chess_ledger_jsonbin_cache_v2';
const LOCAL_STORAGE_FRIENDLY_CACHE_KEY = 'friendly_chess_ledger_jsonbin_cache_v1';
const LOCAL_STORAGE_DELETED_VAULT_KEY = 'chess_ledger_deleted_vault_v1';
const LOCAL_STORAGE_SNAPSHOTS_KEY = 'chess_ledger_local_snapshots_v1';
const LOCAL_STORAGE_PENDING_SYNC_KEY = 'chess_ledger_pending_sync_v1';
const LOCAL_STORAGE_LAST_BACKUP_AT_KEY = 'chess_ledger_last_backup_at_v1';
const LOCAL_STORAGE_READONLY_LOCK_KEY = 'chess_ledger_readonly_lock_v1';
const SESSION_STORAGE_2FA_VERIFIED_UID_KEY = 'chess_ledger_firebase_2fa_uid_v1';

export interface FideLedgerDatabase {
  version: number;
  updatedAt: string;
  profile: PlayerProfile;
  opponents: OpponentPlayer[];
  tournaments: Tournament[];
  games: FideGame[];
  ratingHistory: MonthlyRatingRecord[];
  interclubMatches?: InterclubMatch[];
}

export interface FriendlyLedgerDatabase {
  version: number;
  ledgerType: 'friendly_chess_ledger';
  updatedAt: string;
  opponents: OpponentPlayer[];
  tournaments: Tournament[];
  games: FideGame[];
}

export interface LedgerSyncStatus {
  targetLabel: string;
  state: 'idle' | 'synced' | 'syncing' | 'local_cache' | 'error';
  lastSyncedAt: string | null;
  lastError: string | null;
  readsCount: number;
  writesCount: number;
}

export interface DeletedVaultItem {
  id: string;
  deletedAt: string;
  ledger: 'fide' | 'friendly';
  itemType: 'tournament' | 'game' | 'opponent' | 'rating' | 'interclub';
  label: string;
  details: string;
  data: unknown;
  associatedGames?: FideGame[];
}

export interface LocalSnapshotItem {
  id: string;
  createdAt: string;
  ledger: 'fide' | 'friendly';
  reason: string;
  summary: string;
  payload: FideLedgerDatabase | FriendlyLedgerDatabase;
}

export const DEFAULT_PLAYER_PROFILE: PlayerProfile = {
  uid: 'default_player',
  displayName: 'Mon Profil Échecs',
  fideId: '65104823',
  ffeId: 'K59412',
  federation: 'FRA',
  club: 'Club d’Échecs',
  fideTitle: 'None',
  birthYear: 2003,
  kFactor: 20,
  standardElo: 1868,
  rapidElo: 1905,
  blitzElo: 1932,
  targetElo: 2000,
};

export function isTwoFactorVerifiedForUid(uid: string): boolean {
  try {
    return localStorage.getItem(SESSION_STORAGE_2FA_VERIFIED_UID_KEY) === uid;
  } catch {
    return false;
  }
}

export function setTwoFactorVerifiedForUid(uid: string): void {
  try {
    localStorage.setItem(SESSION_STORAGE_2FA_VERIFIED_UID_KEY, uid);
  } catch {
    // Ignore
  }
}

export function clearTwoFactorVerified(): void {
  try {
    localStorage.removeItem(SESSION_STORAGE_2FA_VERIFIED_UID_KEY);
  } catch {
    // Ignore
  }
}

export function createEmptyDatabase(uid = 'default_player'): FideLedgerDatabase {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    profile: { ...DEFAULT_PLAYER_PROFILE, uid },
    opponents: [],
    tournaments: [],
    games: [],
    ratingHistory: [],
    interclubMatches: [],
  };
}

export function createEmptyFriendlyDatabase(): FriendlyLedgerDatabase {
  return {
    version: 1,
    ledgerType: 'friendly_chess_ledger',
    updatedAt: new Date().toISOString(),
    opponents: [],
    tournaments: [],
    games: [],
  };
}

/**
 * Fusionne les éventuels doublons de joueurs (même ID, même ID FIDE, même ID FFE ou même "NOM, Prénom")
 * en conservant les informations les plus récentes (Elos modifiés, notes, club...).
 */
export function deduplicateOpponents(opponents: OpponentPlayer[]): OpponentPlayer[] {
  const result: OpponentPlayer[] = [];

  for (const opp of opponents) {
    const isNameUncertain =
      Boolean(opp.isNameUncertain) || hasQuestionMarkInName(opp.name);
    const formattedName = formatPlayerNameLastFirst(opp.name, isNameUncertain);
    const baseName = stripQuestionMarkFromName(formattedName).toLowerCase();
    const cleanFide = (opp.fideId || '').trim();
    const cleanFfe = (opp.ffeId || '').trim().toUpperCase();

    const existingIdx = result.findIndex(
      (item) =>
        item.id === opp.id ||
        (cleanFide && item.fideId === cleanFide) ||
        (cleanFfe && item.ffeId.toUpperCase() === cleanFfe) ||
        stripQuestionMarkFromName(item.name).toLowerCase() === baseName
    );

    if (existingIdx === -1) {
      result.push({
        ...opp,
        name: formattedName,
        isNameUncertain,
      });
    } else {
      const prev = result[existingIdx];
      result[existingIdx] = {
        ...prev,
        ...opp,
        id: prev.id,
        name: formattedName,
        isNameUncertain,
        fideId: cleanFide || prev.fideId,
        ffeId: cleanFfe || prev.ffeId,
        club: opp.club || prev.club,
        notes: opp.notes || prev.notes,
      };
    }
  }

  return result;
}

/**
 * Reconstruit ou synchronise automatiquement la liste des joueurs affrontés
 * à partir des parties existantes UNIQUEMENT si un joueur n'est pas encore dans `opponents`.
 */
export function syncOpponentsWithGames(
  opponents: OpponentPlayer[],
  games: FideGame[]
): OpponentPlayer[] {
  const list = deduplicateOpponents(opponents);

  for (const g of games) {
    const rawName = (g.opponentName || '').trim();
    if (!rawName) continue;

    const isUncertain =
      Boolean(g.opponentNameUncertain) || hasQuestionMarkInName(rawName);
    const formattedGameOppName = formatPlayerNameLastFirst(rawName, isUncertain);
    const baseGameOppName = stripQuestionMarkFromName(
      formattedGameOppName
    ).toLowerCase();
    const cleanFide = (g.opponentFideId || '').trim();
    const cleanFfe = (g.opponentFfeId || '').trim().toUpperCase();

    const foundIdx = list.findIndex(
      (o) =>
        (g.opponentId && o.id === g.opponentId) ||
        (cleanFide && o.fideId === cleanFide) ||
        (cleanFfe && o.ffeId.toUpperCase() === cleanFfe) ||
        stripQuestionMarkFromName(o.name).toLowerCase() === baseGameOppName
    );

    if (foundIdx === -1) {
      const isUnknownElo =
        Boolean(g.opponentEloUnknown) || Number(g.opponentElo) <= 0;
      const gameElo = isUnknownElo ? 0 : Number(g.opponentElo) || 1500;
      const isStd = g.timeControl === 'Standard';
      const isRap = g.timeControl === 'Rapid';
      const isBlz = g.timeControl === 'Blitz';

      list.push({
        id:
          g.opponentId ||
          `opp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: formattedGameOppName,
        isNameUncertain: isUncertain,
        fideId: cleanFide,
        ffeId: cleanFfe,
        elo: isStd ? gameElo : 0,
        standardElo: isStd ? gameElo : 0,
        rapidElo: isRap ? gameElo : 0,
        blitzElo: isBlz ? gameElo : 0,
        isEloUnknown: isUnknownElo && (isStd || isRap || isBlz),
        isStandardEloUnknown: isStd ? isUnknownElo : true,
        isRapidEloUnknown: isRap ? isUnknownElo : true,
        isBlitzEloUnknown: isBlz ? isUnknownElo : true,
        title: g.opponentTitle || 'None',
        federation: g.opponentFederation || 'FRA',
        club: '',
        notes: '',
      });
    } else {
      const existing = list[foundIdx];
      list[foundIdx] = {
        ...existing,
        fideId: existing.fideId || cleanFide,
        ffeId: existing.ffeId || cleanFfe,
        title:
          existing.title !== 'None'
            ? existing.title
            : g.opponentTitle || 'None',
      };
    }
  }

  return deduplicateOpponents(list);
}

function normalizeTournamentsArray(
  rawTournaments: unknown,
  defaultElo = 1500,
  ownerId = 'default_player'
): Tournament[] {
  if (!Array.isArray(rawTournaments)) return [];
  return rawTournaments.map((t: Partial<Tournament>, idx: number) => ({
    id: t.id || `tourney_${idx + 1}`,
    ownerId: t.ownerId || ownerId,
    name: t.name || 'Tournoi',
    location: t.location || 'France',
    startDate: t.startDate || new Date().toISOString().slice(0, 10),
    endDate: t.endDate || new Date().toISOString().slice(0, 10),
    timeControl: t.timeControl || 'Standard',
    timeControlDetails: t.timeControlDetails || '90 min + 30 sec/coup',
    format: t.format || 'Swiss',
    totalRounds: Number(t.totalRounds) || 9,
    totalPlayers: t.totalPlayers ? Number(t.totalPlayers) : undefined,
    finalRank: t.finalRank ? Number(t.finalRank) : undefined,
    startingElo: Number(t.startingElo) || defaultElo,
    status: t.status || 'ongoing',
    isPaused: Boolean(t.isPaused || t.status === 'paused'),
    pausedNotes: t.pausedNotes || '',
    pausedFields: Array.isArray(t.pausedFields) ? t.pausedFields : [],
    normTarget: t.normTarget || '',
    notes: t.notes || '',
    manualPerformance:
      t.manualPerformance !== undefined &&
      t.manualPerformance !== null &&
      Number(t.manualPerformance) > 0
        ? Math.round(Number(t.manualPerformance))
        : undefined,
    manualEloDelta:
      t.manualEloDelta !== undefined &&
      t.manualEloDelta !== null &&
      String(t.manualEloDelta).trim() !== '' &&
      !Number.isNaN(Number(t.manualEloDelta))
        ? Math.round(Number(t.manualEloDelta) * 10) / 10
        : undefined,
  }));
}

function normalizeGamesArray(
  rawGames: unknown,
  tournaments: Tournament[],
  defaultElo = 1500,
  isFriendly = false,
  ownerId = 'default_player'
): FideGame[] {
  if (!Array.isArray(rawGames)) return [];
  return rawGames.map((g: Partial<FideGame>, idx: number) => {
    const isNameUncertain =
      Boolean(g.opponentNameUncertain) ||
      hasQuestionMarkInName(g.opponentName);
    const isEloUnknown =
      Boolean(g.opponentEloUnknown) ||
      (g.opponentElo !== undefined && Number(g.opponentElo) <= 0);
    const isFree =
      !g.tournamentId || g.tournamentId === FREE_GAME_TOURNAMENT_ID;

    return {
      id: g.id || `game_${idx + 1}`,
      ownerId: g.ownerId || ownerId,
      tournamentId: isFree
        ? FREE_GAME_TOURNAMENT_ID
        : g.tournamentId || (tournaments[0]?.id ?? FREE_GAME_TOURNAMENT_ID),
      tournamentName: isFree
        ? g.tournamentName || FREE_GAME_TOURNAMENT_NAME
        : g.tournamentName || (tournaments[0]?.name ?? FREE_GAME_TOURNAMENT_NAME),
      round: Number(g.round) || 1,
      datePlayed: g.datePlayed || new Date().toISOString().slice(0, 10),
      timeControl: g.timeControl || 'Standard',
      playerColor: g.playerColor || 'White',
      playerElo: Number(g.playerElo) || defaultElo,
      opponentId: g.opponentId || undefined,
      opponentName: formatPlayerNameLastFirst(
        g.opponentName || 'Adversaire',
        isNameUncertain
      ),
      opponentNameUncertain: isNameUncertain,
      opponentFideId: g.opponentFideId || '',
      opponentFfeId: g.opponentFfeId || '',
      opponentTitle: g.opponentTitle || 'None',
      opponentElo: isEloUnknown ? 0 : Number(g.opponentElo) || 1500,
      opponentEloUnknown: isEloUnknown,
      opponentFederation: g.opponentFederation || 'FRA',
      result: g.result || '1/2-1/2',
      playerScore:
        g.playerScore === 1 || g.playerScore === 0 || g.playerScore === 0.5
          ? g.playerScore
          : 0.5,
      eloChange: isFriendly || isEloUnknown ? 0 : Number(g.eloChange) || 0,
      kFactorUsed:
        g.kFactorUsed === 10 || g.kFactorUsed === 40 ? g.kFactorUsed : 20,
      ecoCode: g.ecoCode || '',
      openingName: g.openingName || '',
      movesCount: Number(g.movesCount) || 0,
      termination: g.termination || 'Resignation',
      pgn: g.pgn || '',
      chessComUrl: g.chessComUrl || '',
      keyMomentNote: g.keyMomentNote || '',
    };
  });
}

function normalizeOpponentsArray(rawOpps: unknown): OpponentPlayer[] {
  if (!Array.isArray(rawOpps)) return [];
  return rawOpps.map((o: Partial<OpponentPlayer>, idx: number) => {
    const isNameUncertain =
      Boolean(o.isNameUncertain) || hasQuestionMarkInName(o.name);
    const isEloUnknown = Boolean(o.isEloUnknown);
    const isStandardEloUnknown =
      isEloUnknown ||
      Boolean(o.isStandardEloUnknown) ||
      (o.standardElo === undefined && o.elo === undefined) ||
      Number(o.standardElo ?? o.elo) <= 0;

    const isRapidEloUnknown =
      isEloUnknown ||
      Boolean(o.isRapidEloUnknown) ||
      o.rapidElo === undefined ||
      o.rapidElo === null ||
      Number(o.rapidElo) <= 0;

    const isBlitzEloUnknown =
      isEloUnknown ||
      Boolean(o.isBlitzEloUnknown) ||
      o.blitzElo === undefined ||
      o.blitzElo === null ||
      Number(o.blitzElo) <= 0;

    const stdElo = isStandardEloUnknown
      ? 0
      : Number(o.standardElo ?? o.elo) || 0;
    const rapidElo = isRapidEloUnknown ? 0 : Number(o.rapidElo) || 0;
    const blitzElo = isBlitzEloUnknown ? 0 : Number(o.blitzElo) || 0;

    return {
      id: o.id || `opp_${idx + 1}`,
      name: formatPlayerNameLastFirst(o.name || 'Joueur', isNameUncertain),
      isNameUncertain,
      fideId: o.fideId || '',
      ffeId: o.ffeId || '',
      elo: stdElo,
      standardElo: stdElo,
      rapidElo,
      blitzElo,
      isEloUnknown:
        isStandardEloUnknown && isRapidEloUnknown && isBlitzEloUnknown,
      isStandardEloUnknown,
      isRapidEloUnknown,
      isBlitzEloUnknown,
      title: o.title || 'None',
      federation: o.federation || 'FRA',
      club: o.club || '',
      notes: o.notes || '',
    };
  });
}

export function normalizeDatabasePayload(raw: unknown): FideLedgerDatabase {
  if (!raw || typeof raw !== 'object') {
    return createEmptyDatabase();
  }

  const obj = raw as Record<string, unknown>;
  const payload =
    obj.record && typeof obj.record === 'object'
      ? (obj.record as Record<string, unknown>)
      : obj;

  const rawProfile =
    payload.profile && typeof payload.profile === 'object'
      ? (payload.profile as Partial<PlayerProfile>)
      : DEFAULT_PLAYER_PROFILE;

  const raw2fa = rawProfile.twoFactorAuth;
  const clean2faSecret =
    raw2fa && typeof raw2fa.secret === 'string'
      ? raw2fa.secret
          .toUpperCase()
          .replace(/[^A-Z2-7]/g, '')
          .slice(0, 64)
      : '';

  const ownerUid = rawProfile.uid || 'default_player';

  const profile: PlayerProfile = {
    uid: ownerUid,
    displayName: rawProfile.displayName || DEFAULT_PLAYER_PROFILE.displayName,
    fideId: rawProfile.fideId ?? '',
    ffeId: rawProfile.ffeId ?? '',
    federation: rawProfile.federation || 'FRA',
    club: rawProfile.club ?? '',
    fideTitle: rawProfile.fideTitle || 'None',
    birthYear: Number(rawProfile.birthYear) || 2000,
    kFactor:
      rawProfile.kFactor === 10 || rawProfile.kFactor === 40
        ? rawProfile.kFactor
        : 20,
    standardElo: Number(rawProfile.standardElo) || 1500,
    rapidElo: Number(rawProfile.rapidElo) || 1500,
    blitzElo: Number(rawProfile.blitzElo) || 1500,
    targetElo: Number(rawProfile.targetElo) || 1800,
    twoFactorAuth:
      raw2fa && clean2faSecret.length >= 16
        ? {
            enabled: Boolean(raw2fa.enabled),
            secret: clean2faSecret,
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

  const tournaments = normalizeTournamentsArray(
    payload.tournaments,
    profile.standardElo,
    ownerUid
  );
  const games = normalizeGamesArray(
    payload.games,
    tournaments,
    profile.standardElo,
    false,
    ownerUid
  );
  const rawOpponents = normalizeOpponentsArray(payload.opponents);
  const opponents = syncOpponentsWithGames(rawOpponents, games);

  const ratingHistory: MonthlyRatingRecord[] = Array.isArray(payload.ratingHistory)
    ? payload.ratingHistory.map((r: Partial<MonthlyRatingRecord>, idx: number) => {
        const stdGames = Number(r.standardGamesCount) || 0;
        const stdDelta = Number(r.standardDelta) || 0;
        const rapidGames = Number(r.rapidGamesCount) || 0;
        const rapidDelta =
          r.rapidDelta !== undefined && r.rapidDelta !== null
            ? Number(r.rapidDelta) || 0
            : 0;
        const blitzGames = Number(r.blitzGamesCount) || 0;
        const blitzDelta =
          r.blitzDelta !== undefined && r.blitzDelta !== null
            ? Number(r.blitzDelta) || 0
            : 0;

        return {
          id: r.id || `rating_${idx + 1}`,
          ownerId: r.ownerId || ownerUid,
          period: r.period || new Date().toISOString().slice(0, 7),
          standardElo: Number(r.standardElo) || profile.standardElo,
          rapidElo: Number(r.rapidElo) || profile.rapidElo,
          blitzElo: Number(r.blitzElo) || profile.blitzElo,
          standardGamesCount: stdGames,
          standardDelta: stdDelta,
          standardPlayed:
            typeof r.standardPlayed === 'boolean'
              ? r.standardPlayed
              : stdGames > 0 || stdDelta !== 0,
          rapidGamesCount: rapidGames,
          rapidDelta,
          rapidPlayed:
            typeof r.rapidPlayed === 'boolean'
              ? r.rapidPlayed
              : rapidGames > 0 || rapidDelta !== 0,
          blitzGamesCount: blitzGames,
          blitzDelta,
          blitzPlayed:
            typeof r.blitzPlayed === 'boolean'
              ? r.blitzPlayed
              : blitzGames > 0 || blitzDelta !== 0,
          fideRankNational: Number(r.fideRankNational) || 0,
          notes: r.notes || '',
        };
      })
    : [];

  const interclubMatches: InterclubMatch[] = Array.isArray(
    payload.interclubMatches
  )
    ? payload.interclubMatches.map((m: Partial<InterclubMatch>, idx: number) => ({
        id: m.id || `ic_${idx + 1}`,
        ...sanitizeInterclubMatchPayload(ownerUid, {
          season: m.season || '',
          competition: m.competition || 'Interclubs',
          division: m.division || 'Nationale 3',
          round: Number(m.round) || 1,
          datePlayed: m.datePlayed || new Date().toISOString().slice(0, 10),
          location: m.location || 'France',
          isHome: Boolean(m.isHome),
          myClubName: m.myClubName || profile.club || 'Mon Club',
          myTeamName: m.myTeamName || 'Équipe 1',
          opponentClubName: m.opponentClubName || 'Club Adverse',
          opponentTeamName: m.opponentTeamName || 'Équipe Adverse',
          timeControl: m.timeControl || 'Standard',
          boardCount: Number(m.boardCount) || (m.boards?.length || 8),
          scoringRule: m.scoringRule || 'ffe_3_2_1',
          myScore: Number(m.myScore) || 0,
          opponentScore: Number(m.opponentScore) || 0,
          matchPoints: Number(m.matchPoints) || 0,
          manualScoreOverride: Boolean(m.manualScoreOverride),
          status: m.status || 'completed',
          boards: Array.isArray(m.boards) ? m.boards : [],
          notes: m.notes || '',
        }),
      }))
    : [];

  return {
    version: typeof payload.version === 'number' ? payload.version : 1,
    updatedAt:
      typeof payload.updatedAt === 'string'
        ? payload.updatedAt
        : new Date().toISOString(),
    profile,
    opponents,
    tournaments,
    games,
    ratingHistory,
    interclubMatches,
  };
}

export function normalizeFriendlyDatabasePayload(
  raw: unknown
): FriendlyLedgerDatabase {
  if (!raw || typeof raw !== 'object') {
    return createEmptyFriendlyDatabase();
  }

  const obj = raw as Record<string, unknown>;
  const payload =
    obj.record && typeof obj.record === 'object'
      ? (obj.record as Record<string, unknown>)
      : obj;

  const tournaments = normalizeTournamentsArray(payload.tournaments, 1500);
  const games = normalizeGamesArray(payload.games, tournaments, 1500, true);
  const rawOpponents = normalizeOpponentsArray(payload.opponents);
  const opponents = syncOpponentsWithGames(rawOpponents, games);

  return {
    version: typeof payload.version === 'number' ? payload.version : 1,
    ledgerType: 'friendly_chess_ledger',
    updatedAt:
      typeof payload.updatedAt === 'string'
        ? payload.updatedAt
        : new Date().toISOString(),
    opponents,
    tournaments,
    games,
  };
}

// ==========================================
// CACHE LOCAL (FIDE & AMICAL)
// ==========================================

export function loadLocalCache(): FideLedgerDatabase | null {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_FIDE_CACHE_KEY);
    if (!raw) return null;
    return normalizeDatabasePayload(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveLocalCache(dbData: FideLedgerDatabase): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_FIDE_CACHE_KEY, JSON.stringify(dbData));
  } catch {
    // Ignore
  }
}

export function loadFriendlyLocalCache(): FriendlyLedgerDatabase | null {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_FRIENDLY_CACHE_KEY);
    if (!raw) return null;
    return normalizeFriendlyDatabasePayload(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveFriendlyLocalCache(dbData: FriendlyLedgerDatabase): void {
  try {
    localStorage.setItem(
      LOCAL_STORAGE_FRIENDLY_CACHE_KEY,
      JSON.stringify(dbData)
    );
  } catch {
    // Ignore
  }
}

export interface PendingSyncEntry {
  pending: boolean;
  lastError?: string;
  updatedAt?: string;
}

export interface PendingSyncState {
  fide: PendingSyncEntry;
  friendly: PendingSyncEntry;
}

export function getPendingSyncState(): PendingSyncState {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_PENDING_SYNC_KEY);
    if (!raw) {
      return { fide: { pending: false }, friendly: { pending: false } };
    }
    const parsed = JSON.parse(raw);
    return {
      fide: {
        pending: Boolean(parsed?.fide?.pending),
        lastError: parsed?.fide?.lastError,
        updatedAt: parsed?.fide?.updatedAt,
      },
      friendly: {
        pending: Boolean(parsed?.friendly?.pending),
        lastError: parsed?.friendly?.lastError,
        updatedAt: parsed?.friendly?.updatedAt,
      },
    };
  } catch {
    return { fide: { pending: false }, friendly: { pending: false } };
  }
}

export function setPendingSyncForLedger(
  ledger: 'fide' | 'friendly',
  pending: boolean,
  lastError?: string
): PendingSyncState {
  const current = getPendingSyncState();
  const next: PendingSyncState = {
    ...current,
    [ledger]: pending
      ? {
          pending: true,
          lastError,
          updatedAt: new Date().toISOString(),
        }
      : { pending: false },
  };
  try {
    localStorage.setItem(LOCAL_STORAGE_PENDING_SYNC_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

export function getLastBackupExportAt(): string | null {
  try {
    return localStorage.getItem(LOCAL_STORAGE_LAST_BACKUP_AT_KEY);
  } catch {
    return null;
  }
}

export function markBackupExportedNow(): string {
  const now = new Date().toISOString();
  try {
    localStorage.setItem(LOCAL_STORAGE_LAST_BACKUP_AT_KEY, now);
  } catch {
    // Ignore
  }
  return now;
}

export function getReadOnlyLockState(): boolean {
  try {
    return localStorage.getItem(LOCAL_STORAGE_READONLY_LOCK_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveReadOnlyLockState(locked: boolean): void {
  try {
    localStorage.setItem(
      LOCAL_STORAGE_READONLY_LOCK_KEY,
      locked ? 'true' : 'false'
    );
  } catch {
    // Ignore
  }
}

// ==========================================
// CORBEILLE DE SECOURS & POINTS DE RESTAURATION LOCAUX
// ==========================================

export function getDeletedVaultItems(): DeletedVaultItem[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_DELETED_VAULT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function addDeletedItemToVault(
  item: Omit<DeletedVaultItem, 'id' | 'deletedAt'>
): DeletedVaultItem[] {
  try {
    const current = getDeletedVaultItems();
    const newItem: DeletedVaultItem = {
      ...item,
      id: `del_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      deletedAt: new Date().toISOString(),
    };
    const updated = [newItem, ...current].slice(0, 50);
    localStorage.setItem(LOCAL_STORAGE_DELETED_VAULT_KEY, JSON.stringify(updated));
    return updated;
  } catch {
    return [];
  }
}

export function removeDeletedItemFromVault(id: string): DeletedVaultItem[] {
  try {
    const current = getDeletedVaultItems();
    const updated = current.filter((item) => item.id !== id);
    localStorage.setItem(LOCAL_STORAGE_DELETED_VAULT_KEY, JSON.stringify(updated));
    return updated;
  } catch {
    return [];
  }
}

export function clearDeletedVault(): void {
  try {
    localStorage.removeItem(LOCAL_STORAGE_DELETED_VAULT_KEY);
  } catch {
    // Ignore
  }
}

export function getLocalSnapshots(): LocalSnapshotItem[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_SNAPSHOTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function formatSnapshotSummary(
  ledger: 'fide' | 'friendly',
  payload: FideLedgerDatabase | FriendlyLedgerDatabase
): string {
  const icCount =
    ledger === 'fide'
      ? (payload as FideLedgerDatabase).interclubMatches?.length || 0
      : 0;
  const icPart = icCount > 0 ? ` · ${icCount} interclub(s)` : '';
  return `${payload.tournaments.length} tournoi(s) · ${payload.games.length} partie(s) · ${payload.opponents.length} joueur(s)${icPart}`;
}

export function createLocalSnapshot(
  ledger: 'fide' | 'friendly',
  reason: string,
  payload: FideLedgerDatabase | FriendlyLedgerDatabase
): LocalSnapshotItem[] {
  try {
    const current = getLocalSnapshots();
    const summary = formatSnapshotSummary(ledger, payload);
    const snap: LocalSnapshotItem = {
      id: `snap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
      ledger,
      reason,
      summary,
      payload: JSON.parse(JSON.stringify(payload)),
    };
    const updated = [snap, ...current].slice(0, 25);
    localStorage.setItem(LOCAL_STORAGE_SNAPSHOTS_KEY, JSON.stringify(updated));
    return updated;
  } catch {
    return getLocalSnapshots();
  }
}

export function createAutoSnapshotIfSignificant(
  ledger: 'fide' | 'friendly',
  reason: string,
  payload: FideLedgerDatabase | FriendlyLedgerDatabase,
  force = false
): LocalSnapshotItem[] {
  const current = getLocalSnapshots();
  const icCount =
    ledger === 'fide'
      ? (payload as FideLedgerDatabase).interclubMatches?.length || 0
      : 0;
  const hasAnyData =
    payload.tournaments.length > 0 ||
    payload.games.length > 0 ||
    payload.opponents.length > 0 ||
    icCount > 0;
  if (!hasAnyData) return current;

  const latestForLedger = current.find((s) => s.ledger === ledger);
  if (!force && latestForLedger) {
    const elapsedMs =
      Date.now() - new Date(latestForLedger.createdAt).getTime();
    const currentSummary = formatSnapshotSummary(ledger, payload);
    if (
      elapsedMs < 5 * 60 * 1000 &&
      latestForLedger.summary === currentSummary
    ) {
      return current;
    }
  }

  return createLocalSnapshot(ledger, reason, payload);
}

export function deleteLocalSnapshot(id: string): LocalSnapshotItem[] {
  try {
    const current = getLocalSnapshots();
    const updated = current.filter((s) => s.id !== id);
    localStorage.setItem(LOCAL_STORAGE_SNAPSHOTS_KEY, JSON.stringify(updated));
    return updated;
  } catch {
    return [];
  }
}

// ==========================================
// GARDE-FOU ANTI-ÉCRASEMENT & VALIDATION BACKUP
// ==========================================

export interface DataDropCheckResult {
  isSuspicious: boolean;
  reason: string;
  details: { label: string; value: string }[];
}

export function detectSuspiciousFideDataDrop(
  prev: FideLedgerDatabase,
  next: FideLedgerDatabase
): DataDropCheckResult {
  const prevInterclubs = prev.interclubMatches?.length || 0;
  const nextInterclubs = next.interclubMatches?.length || 0;
  const lostTournaments = prev.tournaments.length - next.tournaments.length;
  const lostGames = prev.games.length - next.games.length;
  const lostRatings = prev.ratingHistory.length - next.ratingHistory.length;
  const lostInterclubs = prevInterclubs - nextInterclubs;

  const wipeTournaments =
    prev.tournaments.length >= 2 && next.tournaments.length === 0;
  const wipeGames = prev.games.length >= 3 && next.games.length === 0;
  const wipeRatings =
    prev.ratingHistory.length >= 2 && next.ratingHistory.length === 0;
  const wipeInterclubs = prevInterclubs >= 2 && nextInterclubs === 0;
  const massLossTournaments =
    prev.tournaments.length >= 4 &&
    lostTournaments >= Math.ceil(prev.tournaments.length * 0.5);
  const massLossGames =
    prev.games.length >= 6 && lostGames >= Math.ceil(prev.games.length * 0.5);

  const isSuspicious =
    wipeTournaments ||
    wipeGames ||
    wipeRatings ||
    wipeInterclubs ||
    massLossTournaments ||
    massLossGames;

  return {
    isSuspicious,
    reason:
      wipeGames || wipeTournaments || wipeInterclubs
        ? 'Cette opération supprimerait la quasi-totalité de vos tournois, matchs Interclubs ou parties classées.'
        : 'Une baisse importante et inhabituelle du nombre de données a été détectée avant sauvegarde.',
    details: [
      {
        label: 'Tournois FIDE',
        value: `${prev.tournaments.length} → ${next.tournaments.length}`,
      },
      {
        label: 'Parties FIDE',
        value: `${prev.games.length} → ${next.games.length}`,
      },
      {
        label: 'Relevés mensuels',
        value: `${prev.ratingHistory.length} → ${next.ratingHistory.length}`,
      },
      {
        label: 'Matchs Interclub',
        value: `${prevInterclubs} → ${nextInterclubs}`,
      },
      ...(lostRatings > 0 || lostGames > 0 || lostTournaments > 0 || lostInterclubs > 0
        ? [
            {
              label: 'Éléments retirés',
              value: `${Math.max(0, lostTournaments)} tournoi(s), ${Math.max(
                0,
                lostGames
              )} partie(s), ${Math.max(0, lostRatings)} mois, ${Math.max(
                0,
                lostInterclubs
              )} interclub(s)`,
            },
          ]
        : []),
    ],
  };
}

export function detectSuspiciousFriendlyDataDrop(
  prev: FriendlyLedgerDatabase,
  next: FriendlyLedgerDatabase
): DataDropCheckResult {
  const wipeTournaments =
    prev.tournaments.length >= 2 && next.tournaments.length === 0;
  const wipeGames = prev.games.length >= 3 && next.games.length === 0;
  const massLossGames =
    prev.games.length >= 6 &&
    prev.games.length - next.games.length >= Math.ceil(prev.games.length * 0.5);

  const isSuspicious = wipeTournaments || wipeGames || massLossGames;
  return {
    isSuspicious,
    reason:
      'Cette opération supprimerait une part importante de votre base Parties Amicales.',
    details: [
      {
        label: 'Sessions amicales',
        value: `${prev.tournaments.length} → ${next.tournaments.length}`,
      },
      {
        label: 'Parties amicales',
        value: `${prev.games.length} → ${next.games.length}`,
      },
    ],
  };
}

export type ParsedBackupFile =
  | {
      kind: 'fide';
      db: FideLedgerDatabase;
      summary: {
        tournaments: number;
        games: number;
        opponents: number;
        ratings: number;
      };
    }
  | {
      kind: 'friendly';
      db: FriendlyLedgerDatabase;
      summary: {
        tournaments: number;
        games: number;
        opponents: number;
      };
    }
  | {
      kind: 'combined';
      fideDb: FideLedgerDatabase;
      friendlyDb: FriendlyLedgerDatabase;
      summary: {
        fideTournaments: number;
        fideGames: number;
        fideOpponents: number;
        fideRatings: number;
        friendlyTournaments: number;
        friendlyGames: number;
        friendlyOpponents: number;
      };
    };

export function parseAndValidateBackupJson(jsonText: string): ParsedBackupFile {
  let raw: unknown;
  try {
    raw = JSON.parse(jsonText);
  } catch {
    throw new Error(
      'Fichier JSON invalide ou corrompu (syntaxe impossible à lire).'
    );
  }

  if (!raw || typeof raw !== 'object') {
    throw new Error('Structure de sauvegarde invalide (objet JSON attendu).');
  }

  const obj = raw as Record<string, unknown>;

  if (
    obj.backupType === 'fide_chess_ledger_full_backup' &&
    obj.fideDb &&
    obj.friendlyDb
  ) {
    const fideDb = normalizeDatabasePayload(obj.fideDb);
    const friendlyDb = normalizeFriendlyDatabasePayload(obj.friendlyDb);
    return {
      kind: 'combined',
      fideDb,
      friendlyDb,
      summary: {
        fideTournaments: fideDb.tournaments.length,
        fideGames: fideDb.games.length,
        fideOpponents: fideDb.opponents.length,
        fideRatings: fideDb.ratingHistory.length,
        friendlyTournaments: friendlyDb.tournaments.length,
        friendlyGames: friendlyDb.games.length,
        friendlyOpponents: friendlyDb.opponents.length,
      },
    };
  }

  if (obj.ledgerType === 'friendly_chess_ledger') {
    const db = normalizeFriendlyDatabasePayload(obj);
    return {
      kind: 'friendly',
      db,
      summary: {
        tournaments: db.tournaments.length,
        games: db.games.length,
        opponents: db.opponents.length,
      },
    };
  }

  if (
    'profile' in obj ||
    'ratingHistory' in obj ||
    ('games' in obj && 'tournaments' in obj)
  ) {
    const db = normalizeDatabasePayload(obj);
    return {
      kind: 'fide',
      db,
      summary: {
        tournaments: db.tournaments.length,
        games: db.games.length,
        opponents: db.opponents.length,
        ratings: db.ratingHistory.length,
      },
    };
  }

  throw new Error(
    'Ce fichier JSON ne correspond pas à une sauvegarde FIDE Chess Ledger reconnue.'
  );
}

export function mergeFideDatabases(
  current: FideLedgerDatabase,
  incoming: FideLedgerDatabase
): {
  merged: FideLedgerDatabase;
  addedCounts: {
    tournaments: number;
    games: number;
    opponents: number;
    ratings: number;
  };
} {
  const existingTIds = new Set(current.tournaments.map((t) => t.id));
  const addedT = incoming.tournaments.filter((t) => !existingTIds.has(t.id));

  const existingGIds = new Set(current.games.map((g) => g.id));
  const addedG = incoming.games.filter((g) => !existingGIds.has(g.id));

  const existingOIds = new Set(current.opponents.map((o) => o.id));
  const addedO = incoming.opponents.filter((o) => !existingOIds.has(o.id));

  const existingRPeriods = new Set(current.ratingHistory.map((r) => r.period));
  const addedR = incoming.ratingHistory.filter(
    (r) => !existingRPeriods.has(r.period)
  );

  const currentInterclubs = current.interclubMatches || [];
  const incomingInterclubs = incoming.interclubMatches || [];
  const existingIcIds = new Set(currentInterclubs.map((m) => m.id));
  const addedIc = incomingInterclubs.filter((m) => !existingIcIds.has(m.id));

  const hasCurrentCustomProfile =
    current.tournaments.length > 0 ||
    current.games.length > 0 ||
    current.ratingHistory.length > 0 ||
    currentInterclubs.length > 0;

  return {
    merged: {
      ...current,
      profile: hasCurrentCustomProfile
        ? {
            ...current.profile,
            twoFactorAuth:
              current.profile.twoFactorAuth ?? incoming.profile.twoFactorAuth,
          }
        : {
            ...incoming.profile,
            uid: current.profile.uid,
            twoFactorAuth:
              current.profile.twoFactorAuth ?? incoming.profile.twoFactorAuth,
          },
      tournaments: [...current.tournaments, ...addedT],
      games: [...current.games, ...addedG],
      opponents: deduplicateOpponents([...current.opponents, ...addedO]),
      ratingHistory: [...current.ratingHistory, ...addedR],
      interclubMatches: [...currentInterclubs, ...addedIc],
    },
    addedCounts: {
      tournaments: addedT.length,
      games: addedG.length,
      opponents: addedO.length,
      ratings: addedR.length,
    },
  };
}

export function mergeFriendlyDatabases(
  current: FriendlyLedgerDatabase,
  incoming: FriendlyLedgerDatabase
): {
  merged: FriendlyLedgerDatabase;
  addedCounts: { tournaments: number; games: number; opponents: number };
} {
  const existingTIds = new Set(current.tournaments.map((t) => t.id));
  const addedT = incoming.tournaments.filter((t) => !existingTIds.has(t.id));

  const existingGIds = new Set(current.games.map((g) => g.id));
  const addedG = incoming.games.filter((g) => !existingGIds.has(g.id));

  const existingOIds = new Set(current.opponents.map((o) => o.id));
  const addedO = incoming.opponents.filter((o) => !existingOIds.has(o.id));

  return {
    merged: {
      ...current,
      ledgerType: 'friendly_chess_ledger',
      tournaments: [...current.tournaments, ...addedT],
      games: [...current.games, ...addedG],
      opponents: deduplicateOpponents([...current.opponents, ...addedO]),
    },
    addedCounts: {
      tournaments: addedT.length,
      games: addedG.length,
      opponents: addedO.length,
    },
  };
}

// ==========================================
// ASSISTANT DE MIGRATION PONCTUELLE DEPUIS L'ANCIEN JSONBIN
// ==========================================

export async function fetchLegacyJsonBinForMigration(
  fideBinId = LEGACY_JSONBIN_FIDE_BIN_ID,
  fideMasterKey = LEGACY_JSONBIN_FIDE_MASTER_KEY,
  friendlyBinId = LEGACY_JSONBIN_FRIENDLY_BIN_ID,
  friendlyMasterKey = LEGACY_JSONBIN_FRIENDLY_MASTER_KEY
): Promise<{
  fideDb: FideLedgerDatabase;
  friendlyDb: FriendlyLedgerDatabase;
}> {
  const [fideRes, friendlyRes] = await Promise.all([
    fetch(`https://api.jsonbin.io/v3/b/${fideBinId.trim()}/latest`, {
      method: 'GET',
      headers: {
        'X-Master-Key': fideMasterKey.trim(),
        'X-Bin-Meta': 'false',
      },
    }),
    fetch(`https://api.jsonbin.io/v3/b/${friendlyBinId.trim()}/latest`, {
      method: 'GET',
      headers: {
        'X-Master-Key': friendlyMasterKey.trim(),
        'X-Bin-Meta': 'false',
      },
    }),
  ]);

  if (!fideRes.ok) {
    const errText = await fideRes.text().catch(() => '');
    throw new Error(
      `Impossible de lire l’ancien JSONBin FIDE (${fideRes.status}) : ${errText || fideRes.statusText}`
    );
  }
  if (!friendlyRes.ok) {
    const errText = await friendlyRes.text().catch(() => '');
    throw new Error(
      `Impossible de lire l’ancien JSONBin Amical (${friendlyRes.status}) : ${errText || friendlyRes.statusText}`
    );
  }

  const [fideJson, friendlyJson] = await Promise.all([
    fideRes.json(),
    friendlyRes.json(),
  ]);

  return {
    fideDb: normalizeDatabasePayload(fideJson),
    friendlyDb: normalizeFriendlyDatabasePayload(friendlyJson),
  };
}
