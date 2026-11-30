export type FideTitle = 'None' | 'CM' | 'FM' | 'IM' | 'GM' | 'WCM' | 'WFM' | 'WIM' | 'WGM';
export type TimeControlCategory = 'Standard' | 'Rapid' | 'Blitz';
export type TournamentFormat = 'Swiss' | 'Round Robin' | 'Team' | 'Knockout';
export type TournamentStatus = 'upcoming' | 'ongoing' | 'completed' | 'paused' | 'archived';
export type PlayerColor = 'White' | 'Black';
export type GameResult = '1-0' | '0-1' | '1/2-1/2';
export type GameTermination =
  | 'Checkmate'
  | 'Resignation'
  | 'Time Forfeit'
  | 'Agreement'
  | 'Stalemate'
  | 'Threefold Repetition'
  | 'Insufficient Material';

export interface TwoFactorAuthConfig {
  enabled: boolean;
  secret: string; // Clé secrète Base32 (Microsoft Authenticator / TOTP)
  accountLabel?: string;
  activatedAt?: string;
}

export interface PlayerProfile {
  uid: string;
  displayName: string;
  fideId: string;
  ffeId?: string;
  federation: string;
  club: string;
  fideTitle: FideTitle;
  birthYear: number;
  kFactor: 10 | 20 | 40;
  standardElo: number;
  rapidElo: number;
  blitzElo: number;
  targetElo: number;
  accessPin?: string;
  twoFactorAuth?: TwoFactorAuthConfig;
}

/**
 * Joueur affronté (relié par Nom, ID FIDE et/ou ID FFE)
 * Possède un classement Elo distinct dans chaque cadence (Classique, Rapide, Blitz)
 * Peut avoir un nom incertain (?) et/ou des Elos inconnus (?)
 */
export interface OpponentPlayer {
  id: string;
  name: string;
  isNameUncertain?: boolean;
  fideId: string; // ex: 65104823
  ffeId: string; // ex: K59102
  elo: number; // Elo principal (synchronisé avec standardElo, 0 si inconnu)
  standardElo: number; // Elo Classique / Standard (0 si inconnu)
  rapidElo: number; // Elo Rapide (0 si inconnu)
  blitzElo: number; // Elo Blitz (0 si inconnu)
  isEloUnknown?: boolean;
  isStandardEloUnknown?: boolean;
  isRapidEloUnknown?: boolean;
  isBlitzEloUnknown?: boolean;
  title: FideTitle;
  federation: string;
  club: string;
  notes: string;
}

export interface Tournament {
  id: string;
  ownerId: string;
  name: string;
  location: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  timeControl: TimeControlCategory;
  timeControlDetails: string;
  format: TournamentFormat;
  totalRounds: number;
  totalPlayers?: number; // Nombre de joueurs dans le tournoi
  finalRank?: number; // Classement final du joueur (ex: 12 pour 12e)
  startingElo: number;
  status: TournamentStatus;
  isPaused?: boolean; // Tournoi ou infos en pause si pas encore commencé
  pausedNotes?: string; // Motif de mise en pause (ex: en attente du tirage, calendrier)
  pausedFields?: string[]; // Liste des éléments mis en pause
  normTarget: string;
  notes: string;
  manualPerformance?: number; // Performance saisie manuellement (optionnelle)
  manualEloDelta?: number; // Elo gagné/perdu saisi manuellement (optionnel)
}

export interface FideGame {
  id: string;
  ownerId: string;
  tournamentId: string; // Peut être 'free_game' pour une partie hors tournoi
  tournamentName: string; // 'Partie libre (Hors tournoi)' ou nom du tournoi
  round: number;
  datePlayed: string; // YYYY-MM-DD
  timeControl: TimeControlCategory;
  playerColor: PlayerColor;
  playerElo: number;
  opponentId?: string; // Référence vers OpponentPlayer.id
  opponentName: string;
  opponentNameUncertain?: boolean;
  opponentFideId: string;
  opponentFfeId?: string;
  opponentTitle: FideTitle;
  opponentElo: number; // 0 si inconnu
  opponentEloUnknown?: boolean;
  opponentFederation: string;
  result: GameResult;
  playerScore: 0 | 0.5 | 1;
  eloChange: number;
  kFactorUsed: 10 | 20 | 40;
  ecoCode: string; // Optionnel ou ex: B90
  openingName: string;
  movesCount: number;
  termination: GameTermination;
  pgn: string; // Texte PGN copiable
  chessComUrl?: string; // Lien facultatif pour analyser sur Chess.com
  keyMomentNote: string;
}

export interface MonthlyRatingRecord {
  id: string;
  ownerId: string;
  period: string; // YYYY-MM
  standardElo: number;
  rapidElo: number;
  blitzElo: number;
  standardGamesCount: number;
  standardDelta: number;
  standardPlayed?: boolean;
  rapidDelta?: number;
  rapidGamesCount?: number;
  rapidPlayed?: boolean;
  blitzDelta?: number;
  blitzGamesCount?: number;
  blitzPlayed?: boolean;
  fideRankNational: number;
  notes: string;
}

export type InterclubScoringRule = 'ffe_3_2_1' | 'match_2_1_0';
export type InterclubBoardResult = '1-0' | '0-1' | '1/2-1/2' | '1F-0' | '0-1F' | '*';
export type InterclubMatchStatus = 'upcoming' | 'completed' | 'archived';

export interface InterclubBoard {
  boardNumber: number;
  myColor: PlayerColor;
  myPlayerName: string;
  myPlayerElo: number;
  isMe: boolean;
  opponentName: string;
  opponentElo: number;
  result: InterclubBoardResult;
  myBoardPoints: 0 | 0.5 | 1;
  opponentBoardPoints: 0 | 0.5 | 1;
  eloDelta?: number;
  ecoCode: string;
  notes: string;
}

export interface InterclubMatch {
  id: string;
  ownerId: string;
  season: string;
  competition: string;
  division: string;
  round: number;
  datePlayed: string; // YYYY-MM-DD
  location: string;
  isHome: boolean;
  myClubName: string;
  myTeamName: string;
  opponentClubName: string;
  opponentTeamName: string;
  timeControl: TimeControlCategory;
  boardCount: number;
  scoringRule: InterclubScoringRule;
  myScore: number;
  opponentScore: number;
  matchPoints: number;
  manualScoreOverride: boolean;
  status: InterclubMatchStatus;
  boards: InterclubBoard[];
  notes: string;
}

