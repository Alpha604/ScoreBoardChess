import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Database,
  FileText,
  LayoutDashboard,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Swords,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react';
import chessFriendlyClubImg from '../assets/images/chess_friendly_club_1796043493170.jpg';
import {
  FriendlyLedgerDatabase,
  LedgerSyncStatus,
} from '../services/ledgerStorageService';
import {
  FideGame,
  OpponentPlayer,
  PlayerColor,
  PlayerProfile,
  TimeControlCategory,
  Tournament,
  TwoFactorAuthConfig,
} from '../types/fide';
import {
  formatPlayerNameDisplay,
  formatPlayerNameLastFirst,
  FREE_GAME_TOURNAMENT_ID,
  getOpponentEloForCadence,
  hasQuestionMarkName,
  isOpponentEloUnknownForCadence,
} from '../utils/fideValidation';
import { FederationFlag } from './FederationFlag';
import { GamesSection } from './GamesSection';
import { IconButton } from './IconButton';
import { PlayersSection } from './PlayersSection';
import { SmartGameEntryModal } from './SmartGameEntryModal';
import { TournamentsSection } from './TournamentsSection';
import { parsePgnText } from '../utils/pgnParser';

type FriendlySubTab = 'overview' | 'games' | 'tournaments' | 'players';

interface FriendlySectionProps {
  friendlyDb: FriendlyLedgerDatabase;
  friendlyStatus: LedgerSyncStatus;
  profile: PlayerProfile;
  isSyncingFriendly: boolean;
  onRefreshFriendlyBin: () => Promise<void>;
  onSaveTournament: (
    input: Omit<Tournament, 'id' | 'ownerId'>,
    existingId?: string,
    initialGames?: Omit<
      FideGame,
      'id' | 'ownerId' | 'tournamentId' | 'tournamentName'
    >[]
  ) => Promise<void>;
  onDeleteTournament: (id: string) => Promise<void>;
  onSaveGame: (
    input: Omit<FideGame, 'id' | 'ownerId'>,
    existingId?: string
  ) => Promise<void>;
  onDeleteGame: (id: string) => Promise<void>;
  onSaveOpponent: (
    input: Omit<OpponentPlayer, 'id'>,
    existingId?: string
  ) => Promise<void>;
  onDeleteOpponent: (id: string) => Promise<void>;
  onLoadSampleFriendlyData: () => Promise<void>;
  onInitializeEmptyFriendlyBin: () => Promise<void>;
  onUpdateTwoFactorAuth: (next: TwoFactorAuthConfig | undefined) => Promise<void>;
}

export const FriendlySection: React.FC<FriendlySectionProps> = ({
  friendlyDb,
  friendlyStatus,
  profile,
  isSyncingFriendly,
  onRefreshFriendlyBin,
  onSaveTournament,
  onDeleteTournament,
  onSaveGame,
  onDeleteGame,
  onSaveOpponent,
  onDeleteOpponent,
  onLoadSampleFriendlyData,
  onInitializeEmptyFriendlyBin,
  onUpdateTwoFactorAuth,
}) => {
  const [subTab, setSubTab] = useState<FriendlySubTab>('overview');
  const [selectedTournamentFilter, setSelectedTournamentFilter] =
    useState<string>('');
  const [selectedOpponentId, setSelectedOpponentId] = useState<string | null>(
    null
  );
  const [inspectedGame, setInspectedGame] = useState<FideGame | null>(null);
  const [clubImgFailed, setClubImgFailed] = useState(false);

  const tournaments = friendlyDb.tournaments || [];
  const games = friendlyDb.games || [];
  const opponents = friendlyDb.opponents || [];

  const stats = useMemo(() => {
    const total = games.length;
    const wins = games.filter((g) => g.playerScore === 1).length;
    const draws = games.filter((g) => g.playerScore === 0.5).length;
    const losses = games.filter((g) => g.playerScore === 0).length;
    const winPct = total > 0 ? Math.round((wins / total) * 100) : 0;
    const drawPct = total > 0 ? Math.round((draws / total) * 100) : 0;
    const lossPct = total > 0 ? Math.max(0, 100 - winPct - drawPct) : 0;

    const freeGamesCount = games.filter(
      (g) => !g.tournamentId || g.tournamentId === FREE_GAME_TOURNAMENT_ID
    ).length;
    const stdGames = games.filter((g) => g.timeControl === 'Standard').length;
    const rapidGames = games.filter((g) => g.timeControl === 'Rapid').length;
    const blitzGames = games.filter((g) => g.timeControl === 'Blitz').length;

    return {
      total,
      wins,
      draws,
      losses,
      winPct,
      drawPct,
      lossPct,
      freeGamesCount,
      stdGames,
      rapidGames,
      blitzGames,
    };
  }, [games]);

  // Statistiques détaillées par cadence (sans Elo)
  const cadenceBreakdown = useMemo(() => {
    const getSubStats = (tc: TimeControlCategory) => {
      const list = games.filter((g) => g.timeControl === tc);
      const total = list.length;
      const wins = list.filter((g) => g.playerScore === 1).length;
      const draws = list.filter((g) => g.playerScore === 0.5).length;
      const losses = list.filter((g) => g.playerScore === 0).length;
      const winRate = total > 0 ? Math.round((wins / total) * 100) : 0;
      return { total, wins, draws, losses, winRate };
    };
    return {
      standard: getSubStats('Standard'),
      rapid: getSubStats('Rapid'),
      blitz: getSubStats('Blitz'),
    };
  }, [games]);

  // Saisie express de partie amicale (enregistrement rapide sans quitter la page)
  const [isQuickLoggerOpen, setIsQuickLoggerOpen] = useState(false);
  const [isSmartModalOpen, setIsSmartModalOpen] = useState(false);
  const [quickOpponentName, setQuickOpponentName] = useState('');
  const [quickOpponentUncertain, setQuickOpponentUncertain] = useState(false);
  const [quickScore, setQuickScore] = useState<0 | 0.5 | 1>(1);
  const [quickColor, setQuickColor] = useState<PlayerColor>('White');
  const [quickCadence, setQuickCadence] = useState<TimeControlCategory>('Blitz');
  const [quickDate, setQuickDate] = useState(new Date().toISOString().slice(0, 10));
  const [quickTournamentId, setQuickTournamentId] = useState(FREE_GAME_TOURNAMENT_ID);
  const [quickChessComUrl, setQuickChessComUrl] = useState('');
  const [quickPgn, setQuickPgn] = useState('');
  const [isQuickSubmitting, setIsQuickSubmitting] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);

  const handleQuickSaveFriendlyGame = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickOpponentName.trim()) return;
    setIsQuickSubmitting(true);
    setQuickError(null);
    try {
      const oppName = formatPlayerNameLastFirst(quickOpponentName);
      const uncertain = quickOpponentUncertain || hasQuestionMarkName(oppName);
      const result =
        quickScore === 1
          ? quickColor === 'White'
            ? '1-0'
            : '0-1'
          : quickScore === 0
          ? quickColor === 'White'
            ? '0-1'
            : '1-0'
          : '1/2-1/2';

      const selectedTourn = tournaments.find((t) => t.id === quickTournamentId);
      const tId = quickTournamentId || FREE_GAME_TOURNAMENT_ID;
      const tName = selectedTourn ? selectedTourn.name : 'Partie Libre (Hors tournoi)';

      const parsed = quickPgn.trim()
        ? parsePgnText(quickPgn, profile.displayName)
        : null;

      await onSaveGame({
        tournamentId: tId,
        tournamentName: tName,
        round: 1,
        datePlayed: quickDate,
        timeControl: quickCadence,
        playerColor: quickColor,
        playerElo: profile.standardElo,
        opponentName: oppName,
        opponentNameUncertain: uncertain,
        opponentFideId: '',
        opponentFfeId: '',
        opponentElo: 0,
        opponentEloUnknown: true,
        opponentTitle: 'None',
        opponentFederation: 'FRA',
        result,
        playerScore: quickScore,
        termination: parsed?.termination || 'Agreement',
        kFactorUsed: 20,
        eloChange: 0,
        ecoCode: parsed?.ecoCode || 'B00',
        openingName: parsed?.openingName || 'Partie amicale',
        movesCount: parsed?.movesCount || 25,
        chessComUrl: quickChessComUrl.trim() || undefined,
        pgn: quickPgn.trim(),
        keyMomentNote: "Partie amicale d'entraînement",
      });

      setQuickOpponentName('');
      setQuickOpponentUncertain(false);
      setQuickChessComUrl('');
      setQuickPgn('');
      setIsQuickLoggerOpen(false);
    } catch (err) {
      setQuickError(
        err instanceof Error
          ? err.message
          : 'Impossible d’enregistrer la partie amicale.'
      );
    } finally {
      setIsQuickSubmitting(false);
    }
  };

  const subNavItems: {
    id: FriendlySubTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }[] = [
    { id: 'overview', label: 'Vue d’ensemble', icon: LayoutDashboard },
    {
      id: 'games',
      label: 'Parties Amicales (Libres & Sessions)',
      icon: Swords,
      count: games.length,
    },
    {
      id: 'tournaments',
      label: 'Sessions & Tournois Amicaux',
      icon: Trophy,
      count: tournaments.length,
    },
    {
      id: 'players',
      label: 'Joueurs Affrontés',
      icon: Users,
      count: opponents.length,
    },
  ];

  return (
    <div className="space-y-6">
      {/* En-tête Atelier Amical avec photographie de club & navigation lisible */}
      <div className="bg-[#12161E] border border-[#222A36] rounded-xl overflow-hidden">
        <div className="relative p-6 sm:p-7 overflow-hidden">
          {!clubImgFailed ? (
            <img
              src={chessFriendlyClubImg}
              alt="Jeu d'échecs en bois et pendule mécanique en bois et laiton"
              referrerPolicy="no-referrer"
              onError={() => setClubImgFailed(true)}
              className="absolute inset-0 w-full h-full object-cover object-right opacity-55"
            />
          ) : (
            <div className="absolute inset-0 chess-grid-subtle" />
          )}
          <div
            className="absolute inset-0 bg-gradient-to-r from-[#12161E] via-[#12161E]/92 to-[#12161E]/50"
            aria-hidden="true"
          />

          <div className="relative z-10 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <div className="text-xs font-mono text-[#E5A93C] flex flex-wrap items-center gap-2">
                <span>Espace isolé</span>
                <span className="text-[#3A4558]">·</span>
                <span>{friendlyStatus.targetLabel}</span>
                <span className="text-[#3A4558]">·</span>
                <span>Sans impact Elo</span>
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#F1F5F9]">
                Parties Amicales &amp; Entraînement
              </h1>
              <p className="text-xs sm:text-sm text-[#94A3B8]">
                Enregistrez vos parties libres ou soirées de club indépendamment de votre classement officiel.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <IconButton
                label={
                  isQuickLoggerOpen
                    ? 'Masquer la saisie express'
                    : 'Saisie express en 1 clic'
                }
                variant={isQuickLoggerOpen ? 'gold' : 'surface'}
                size="md"
                tooltipPos="bottom"
                onClick={() => setIsQuickLoggerOpen((prev) => !prev)}
              >
                <Zap className="w-4 h-4" />
              </IconButton>

              <IconButton
                label="Nouvelle partie amicale complète (PGN & ECO)"
                variant="primary"
                size="md"
                tooltipPos="bottom"
                onClick={() => setIsSmartModalOpen(true)}
              >
                <Plus className="w-4 h-4" />
              </IconButton>

              <IconButton
                label={
                  isSyncingFriendly
                    ? 'Synchronisation Firestore en cours...'
                    : 'Actualiser Firestore Amical'
                }
                variant="surface"
                size="md"
                tooltipPos="bottom"
                disabled={isSyncingFriendly}
                onClick={onRefreshFriendlyBin}
              >
                <RefreshCw
                  className={`w-4 h-4 ${isSyncingFriendly ? 'animate-spin' : ''}`}
                />
              </IconButton>
            </div>
          </div>
        </div>

        {/* Formulaire de saisie express de partie amicale */}
        {isQuickLoggerOpen && (
          <form
            onSubmit={handleQuickSaveFriendlyGame}
            className="mx-5 mb-5 p-4 bg-[#181D27] border border-[#E5A93C]/35 rounded-xl space-y-3"
          >
            <div className="flex items-center justify-between border-b border-[#222A36] pb-2.5">
              <div className="flex items-center gap-2">
                <Zap className="w-4 h-4 text-[#E5A93C]" />
                <h3 className="text-xs font-semibold text-[#F1F5F9]">
                  Saisie Express · Sans impact Elo
                </h3>
              </div>
              <IconButton
                label="Fermer la saisie express"
                variant="ghost"
                size="xs"
                onClick={() => setIsQuickLoggerOpen(false)}
              >
                <X className="w-3.5 h-3.5" />
              </IconButton>
            </div>

            {quickError && (
              <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300">
                {quickError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 text-xs">
              {/* Choix adversaire ou saisie */}
              <div className="lg:col-span-4">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="font-semibold text-[#CBD5E1]">
                    Adversaire (NOM, Prénom) *
                  </label>
                  <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#E5A93C] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={quickOpponentUncertain}
                      onChange={(e) => setQuickOpponentUncertain(e.target.checked)}
                      className="rounded border-[#263040] bg-[#07090C]"
                    />
                    Incertain ?
                  </label>
                </div>
                <div className="space-y-1.5">
                  {opponents.length > 0 && (
                    <select
                      onChange={(e) => {
                        if (e.target.value) {
                          const matched = opponents.find((o) => o.id === e.target.value);
                          if (matched) {
                            setQuickOpponentName(matched.name);
                            setQuickOpponentUncertain(Boolean(matched.isNameUncertain));
                          }
                        }
                      }}
                      className="w-full px-2.5 py-1.5 bg-[#07090C] border border-[#263040] rounded-lg font-semibold text-[#F1F5F9] focus:outline-none focus:border-[#E5A93C]"
                    >
                      <option value="">-- Joueur déjà affronté --</option>
                      {opponents
                        .slice()
                        .sort((a, b) => a.name.localeCompare(b.name))
                        .map((o) => (
                          <option key={o.id} value={o.id}>
                            {formatPlayerNameDisplay(o.name, o.isNameUncertain)}
                          </option>
                        ))}
                    </select>
                  )}
                  <input
                    type="text"
                    required
                    value={quickOpponentName}
                    onChange={(e) => setQuickOpponentName(e.target.value)}
                    placeholder="Ex: DUPONT, Jean"
                    className="w-full px-2.5 py-1.5 bg-[#07090C] border border-[#263040] rounded-lg font-semibold text-[#F1F5F9] placeholder:text-[#64748B] focus:outline-none focus:border-[#E5A93C]"
                  />
                </div>
              </div>

              {/* Résultat par rapport à moi : 3 boutons */}
              <div className="lg:col-span-3">
                <label className="block font-semibold text-[#CBD5E1] mb-1.5">
                  Mon Résultat
                </label>
                <div className="grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    onClick={() => setQuickScore(1)}
                    className={`py-2 px-1 rounded-lg font-mono font-bold text-xs border text-center transition-all cursor-pointer ${
                      quickScore === 1
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                        : 'bg-[#07090C] text-[#94A3B8] border-[#263040] hover:text-emerald-300'
                    }`}
                  >
                    1
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuickScore(0.5)}
                    className={`py-2 px-1 rounded-lg font-mono font-bold text-xs border text-center transition-all cursor-pointer ${
                      quickScore === 0.5
                        ? 'bg-[#E5A93C]/20 text-[#E5A93C] border-[#E5A93C]/50'
                        : 'bg-[#07090C] text-[#94A3B8] border-[#263040] hover:text-[#E5A93C]'
                    }`}
                  >
                    ½
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuickScore(0)}
                    className={`py-2 px-1 rounded-lg font-mono font-bold text-xs border text-center transition-all cursor-pointer ${
                      quickScore === 0
                        ? 'bg-rose-500/20 text-rose-300 border-rose-500/50'
                        : 'bg-[#07090C] text-[#94A3B8] border-[#263040] hover:text-rose-300'
                    }`}
                  >
                    0
                  </button>
                </div>
              </div>

              {/* Couleur */}
              <div className="lg:col-span-2">
                <label className="block font-semibold text-[#CBD5E1] mb-1.5">
                  Ma couleur
                </label>
                <select
                  value={quickColor}
                  onChange={(e) => setQuickColor(e.target.value as PlayerColor)}
                  className="w-full px-2.5 py-2 bg-[#07090C] border border-[#263040] rounded-lg font-semibold text-[#F1F5F9] focus:outline-none focus:border-[#E5A93C]"
                >
                  <option value="White">Blancs</option>
                  <option value="Black">Noirs</option>
                </select>
              </div>

              {/* Cadence */}
              <div className="lg:col-span-3">
                <label className="block font-semibold text-[#CBD5E1] mb-1.5">
                  Cadence
                </label>
                <select
                  value={quickCadence}
                  onChange={(e) => setQuickCadence(e.target.value as TimeControlCategory)}
                  className="w-full px-2.5 py-2 bg-[#07090C] border border-[#263040] rounded-lg font-semibold text-[#F1F5F9] focus:outline-none focus:border-[#E5A93C]"
                >
                  <option value="Blitz">Blitz (3m, 5m...)</option>
                  <option value="Rapid">Rapide (10m, 15m...)</option>
                  <option value="Standard">Classique</option>
                </select>
              </div>

              {/* Session / Libre */}
              <div className="lg:col-span-5">
                <label className="block font-semibold text-[#CBD5E1] mb-1.5">
                  Cadre / Session
                </label>
                <select
                  value={quickTournamentId}
                  onChange={(e) => setQuickTournamentId(e.target.value)}
                  className="w-full px-2.5 py-2 bg-[#07090C] border border-[#263040] rounded-lg font-semibold text-[#F1F5F9] focus:outline-none focus:border-[#E5A93C]"
                >
                  <option value={FREE_GAME_TOURNAMENT_ID}>
                    Partie Libre (Hors tournoi / Soirée club)
                  </option>
                  {tournaments.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.startDate})
                    </option>
                  ))}
                </select>
              </div>

              {/* Date */}
              <div className="lg:col-span-3">
                <label className="block font-semibold text-[#CBD5E1] mb-1.5">
                  Date
                </label>
                <input
                  type="date"
                  value={quickDate}
                  onChange={(e) => setQuickDate(e.target.value)}
                  className="w-full px-2.5 py-2 bg-[#07090C] border border-[#263040] rounded-lg font-mono text-[#F1F5F9] focus:outline-none focus:border-[#E5A93C]"
                />
              </div>

              {/* Lien Chess.com optionnel + Validation iconique */}
              <div className="lg:col-span-4 flex items-end gap-2">
                <input
                  type="url"
                  value={quickChessComUrl}
                  onChange={(e) => setQuickChessComUrl(e.target.value)}
                  placeholder="Lien Chess.com (optionnel)"
                  className="flex-1 px-2.5 py-2 bg-[#07090C] border border-[#263040] rounded-lg font-mono text-[#F1F5F9] placeholder:text-[#64748B] focus:outline-none focus:border-[#E5A93C]"
                />
                <IconButton
                  type="submit"
                  label={
                    isQuickSubmitting
                      ? 'Enregistrement...'
                      : 'Enregistrer immédiatement la partie amicale'
                  }
                  variant="primary"
                  size="md"
                  disabled={isQuickSubmitting || !quickOpponentName.trim()}
                >
                  <Check className="w-4 h-4" />
                </IconButton>
              </div>

              {/* Coller un PGN pour pré-remplissage instantané */}
              <div className="sm:col-span-2 lg:col-span-12">
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-[#CBD5E1]">
                    PGN optionnel (auto-remplit adversaire, couleur, résultat, ECO)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setIsQuickLoggerOpen(false);
                      setIsSmartModalOpen(true);
                    }}
                    className="text-[11px] font-semibold text-[#E5A93C] hover:underline cursor-pointer"
                  >
                    Ouvrir éditeur PGN avancé →
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={quickPgn}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setQuickPgn(raw);
                    const p = parsePgnText(raw, profile.displayName);
                    if (p.opponentName && !quickOpponentName) setQuickOpponentName(p.opponentName);
                    if (p.detectedPlayerColor) setQuickColor(p.detectedPlayerColor);
                    if (p.playerScore !== undefined) setQuickScore(p.playerScore);
                    if (p.datePlayed) setQuickDate(p.datePlayed);
                    if (p.inferredTimeControl) setQuickCadence(p.inferredTimeControl);
                  }}
                  placeholder="Collez un PGN ici (ex: [White ...] 1. e4 e5 ...)"
                  className="w-full px-2.5 py-1.5 bg-[#07090C] border border-[#263040] rounded-lg font-mono text-[#F1F5F9] placeholder:text-[#64748B] focus:outline-none focus:border-[#E5A93C]"
                />
              </div>
            </div>
          </form>
        )}

        {/* Barre de sous-navigation lisible */}
        <div className="px-5 py-3 border-t border-[#222A36] bg-[#0D1015]/75 flex items-center gap-2 overflow-x-auto no-scrollbar">
          {subNavItems.map((item) => {
            const Icon = item.icon;
            const active = subTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'players') setSelectedOpponentId(null);
                  setSubTab(item.id);
                }}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium border whitespace-nowrap transition-all cursor-pointer ${
                  active
                    ? 'bg-[#E5A93C]/12 border-[#E5A93C]/40 text-[#F1F5F9]'
                    : 'bg-[#181D27]/70 border-[#222A36] text-[#94A3B8] hover:text-[#F1F5F9] hover:border-[#2E384A]'
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 ${
                    active ? 'text-[#E5A93C]' : 'text-[#64748B]'
                  }`}
                />
                <span>{item.label}</span>
                {item.count !== undefined && (
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      active ? 'text-[#E5A93C] font-bold' : 'text-[#64748B]'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Bannière d'initialisation si le Bin Amical est vide */}
      {games.length === 0 && tournaments.length === 0 && opponents.length === 0 && (
        <div className="bg-[#12161E] border border-[#263040] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <h2 className="font-display text-base font-semibold text-[#F1F5F9] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              Espace Firestore Amical ({friendlyStatus.targetLabel}) prêt
            </h2>
            <p className="text-xs text-[#94A3B8]">
              Initialisez une base vide ou chargez un jeu d’exemple pour démarrer immédiatement.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <IconButton
              label="Initialiser la base amicale vide"
              variant="surface"
              size="md"
              disabled={isSyncingFriendly}
              onClick={onInitializeEmptyFriendlyBin}
            >
              <Database className="w-4 h-4" />
            </IconButton>
            <IconButton
              label="Charger des données d'exemple"
              variant="gold"
              size="md"
              disabled={isSyncingFriendly}
              onClick={onLoadSampleFriendlyData}
            >
              <Sparkles className="w-4 h-4" />
            </IconButton>
          </div>
        </div>
      )}

      {/* SOUS-ONGLET 1 : VUE D'ENSEMBLE AMICALE */}
      {subTab === 'overview' && (
        <div className="space-y-6">
          {/* Chiffres Clés Amicaux en ruban architectural sans cartes imbriquées */}
          <div className="bg-[#12161E] border border-[#222A36] rounded-xl overflow-hidden grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 lg:divide-x divide-[#222A36] font-mono tabular-nums">
            <div className="p-4 sm:p-5">
              <div className="font-sans text-xs font-medium text-[#94A3B8]">
                Total parties
              </div>
              <div className="text-2xl font-bold text-[#F1F5F9] mt-1">
                {stats.total}
              </div>
              <div className="text-[11px] font-sans text-[#64748B] mt-1">
                Dont {stats.freeGamesCount} libre(s)
              </div>
            </div>

            <div className="p-4 sm:p-5 border-l border-[#222A36] sm:border-l-0">
              <div className="font-sans text-xs font-medium text-[#94A3B8]">
                Victoires
              </div>
              <div className="text-2xl font-bold text-emerald-400 mt-1">
                {stats.winPct}%
              </div>
              <div className="text-[11px] text-[#94A3B8] mt-1">
                +{stats.wins}V · ={stats.draws}N · -{stats.losses}D
              </div>
            </div>

            <div className="p-4 sm:p-5">
              <div className="font-sans text-xs font-medium text-[#94A3B8]">
                Joueurs
              </div>
              <div className="text-2xl font-bold text-[#F1F5F9] mt-1">
                {opponents.length}
              </div>
              <div className="text-[11px] font-sans text-[#64748B] mt-1">
                Répertoire isolé
              </div>
            </div>

            <div className="p-4 sm:p-5 border-l border-[#222A36] sm:border-l-0">
              <div className="font-sans text-xs font-medium text-[#94A3B8]">
                Classique
              </div>
              <div className="text-2xl font-bold text-emerald-400 mt-1">
                {stats.stdGames}
              </div>
              <div className="text-[11px] font-sans text-[#64748B] mt-1">
                Sans impact Elo
              </div>
            </div>

            <div className="p-4 sm:p-5">
              <div className="font-sans text-xs font-medium text-[#94A3B8]">
                Rapide
              </div>
              <div className="text-2xl font-bold text-[#E5A93C] mt-1">
                {stats.rapidGames}
              </div>
              <div className="text-[11px] font-sans text-[#64748B] mt-1">
                Sans impact Elo
              </div>
            </div>

            <div className="p-4 sm:p-5 border-l border-[#222A36] sm:border-l-0">
              <div className="font-sans text-xs font-medium text-[#94A3B8]">
                Blitz
              </div>
              <div className="text-2xl font-bold text-sky-400 mt-1">
                {stats.blitzGames}
              </div>
              <div className="text-[11px] font-sans text-[#64748B] mt-1">
                Sans impact Elo
              </div>
            </div>
          </div>

          {/* Répartition détaillée par Cadence */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-[#12161E] border border-[#222A36] rounded-xl p-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#F1F5F9]">Classique (Standard)</span>
                <span className="text-[11px] font-mono text-[#64748B]">
                  {cadenceBreakdown.standard.total} partie(s)
                </span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-xl font-bold font-mono tabular-nums text-emerald-400">
                  {cadenceBreakdown.standard.winRate}% victoires
                </span>
                <span className="text-[11px] font-mono text-[#94A3B8]">
                  +{cadenceBreakdown.standard.wins} · ={cadenceBreakdown.standard.draws} · -{cadenceBreakdown.standard.losses}
                </span>
              </div>
              <div className="w-full bg-[#181D27] rounded-full h-1.5 overflow-hidden flex">
                <div
                  className="bg-emerald-500 h-full"
                  style={{ width: `${cadenceBreakdown.standard.winRate}%` }}
                />
              </div>
            </div>

            <div className="bg-[#12161E] border border-[#222A36] rounded-xl p-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#F1F5F9]">Rapide</span>
                <span className="text-[11px] font-mono text-[#64748B]">
                  {cadenceBreakdown.rapid.total} partie(s)
                </span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-xl font-bold font-mono tabular-nums text-[#E5A93C]">
                  {cadenceBreakdown.rapid.winRate}% victoires
                </span>
                <span className="text-[11px] font-mono text-[#94A3B8]">
                  +{cadenceBreakdown.rapid.wins} · ={cadenceBreakdown.rapid.draws} · -{cadenceBreakdown.rapid.losses}
                </span>
              </div>
              <div className="w-full bg-[#181D27] rounded-full h-1.5 overflow-hidden flex">
                <div
                  className="bg-[#E5A93C] h-full"
                  style={{ width: `${cadenceBreakdown.rapid.winRate}%` }}
                />
              </div>
            </div>

            <div className="bg-[#12161E] border border-[#222A36] rounded-xl p-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#F1F5F9]">Blitz</span>
                <span className="text-[11px] font-mono text-[#64748B]">
                  {cadenceBreakdown.blitz.total} partie(s)
                </span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-xl font-bold font-mono tabular-nums text-sky-400">
                  {cadenceBreakdown.blitz.winRate}% victoires
                </span>
                <span className="text-[11px] font-mono text-[#94A3B8]">
                  +{cadenceBreakdown.blitz.wins} · ={cadenceBreakdown.blitz.draws} · -{cadenceBreakdown.blitz.losses}
                </span>
              </div>
              <div className="w-full bg-[#181D27] rounded-full h-1.5 overflow-hidden flex">
                <div
                  className="bg-sky-400 h-full"
                  style={{ width: `${cadenceBreakdown.blitz.winRate}%` }}
                />
              </div>
            </div>
          </div>

          {/* Grille : Dernières Parties Amicales & Joueurs Affrontés */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Dernières Parties Amicales */}
            <div className="lg:col-span-7 bg-[#12161E] border border-[#222A36] rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 ind-panel-header flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-[#F1F5F9] flex items-center gap-2">
                  <Swords className="w-4 h-4 text-emerald-400" />
                  Dernières parties amicales ({games.length})
                </h3>
                <IconButton
                  label="Voir toutes les parties amicales"
                  variant="ghost"
                  size="xs"
                  onClick={() => {
                    setSelectedTournamentFilter('');
                    setSubTab('games');
                  }}
                >
                  <ArrowUpRight className="w-4 h-4" />
                </IconButton>
              </div>

              {games.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#64748B]">
                  Aucune partie amicale enregistrée.
                </div>
              ) : (
                <div className="divide-y divide-[#222A36] text-xs">
                  {games
                    .slice()
                    .sort((a, b) => b.datePlayed.localeCompare(a.datePlayed))
                    .slice(0, 6)
                    .map((g) => {
                      const uncertain = Boolean(
                        g.opponentNameUncertain ||
                          hasQuestionMarkName(g.opponentName)
                      );
                      const isFree =
                        !g.tournamentId ||
                        g.tournamentId === FREE_GAME_TOURNAMENT_ID;
                      return (
                        <div
                          key={g.id}
                          onClick={() => {
                            setSelectedTournamentFilter(
                              isFree ? FREE_GAME_TOURNAMENT_ID : g.tournamentId
                            );
                            setInspectedGame(g);
                            setSubTab('games');
                          }}
                          className="p-4 hover:bg-[#181D27] cursor-pointer flex items-center justify-between gap-4 transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-[#F1F5F9] flex items-center gap-2 flex-wrap">
                              <FederationFlag
                                code={g.opponentFederation || 'FRA'}
                                size="xs"
                              />
                              <span className="truncate">
                                vs {formatPlayerNameLastFirst(g.opponentName)}
                              </span>
                              {uncertain && (
                                <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-[#E5A93C]/15 text-[#E5A93C] border border-[#E5A93C]/30 rounded">
                                  ?
                                </span>
                              )}
                              <span className="font-mono text-[#64748B] font-normal">
                                ({g.opponentEloUnknown ? '?' : g.opponentElo})
                              </span>
                            </div>
                            <div className="text-[11px] text-[#94A3B8] mt-1 font-mono">
                              {g.datePlayed} ·{' '}
                              {isFree
                                ? 'Partie libre (Hors tournoi)'
                                : g.tournamentName}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0 font-mono">
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-bold border ${
                                g.playerScore === 1
                                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                  : g.playerScore === 0
                                  ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                                  : 'bg-[#E5A93C]/15 text-[#E5A93C] border-[#E5A93C]/30'
                              }`}
                            >
                              {g.playerScore === 1
                                ? 'Victoire'
                                : g.playerScore === 0.5
                                ? 'Nulle'
                                : 'Défaite'}
                            </span>
                            <FileText className="w-3.5 h-3.5 text-[#64748B]" />
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>

            {/* Joueurs Amicaux */}
            <div className="lg:col-span-5 bg-[#12161E] border border-[#222A36] rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 ind-panel-header flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-[#F1F5F9] flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#E5A93C]" />
                  Joueurs affrontés ({opponents.length})
                </h3>
                <IconButton
                  label="Voir le répertoire complet"
                  variant="ghost"
                  size="xs"
                  onClick={() => {
                    setSelectedOpponentId(null);
                    setSubTab('players');
                  }}
                >
                  <ArrowUpRight className="w-4 h-4" />
                </IconButton>
              </div>

              {opponents.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#64748B]">
                  Aucun joueur amical enregistré.
                </div>
              ) : (
                <div className="divide-y divide-[#222A36] text-xs">
                  {opponents.slice(0, 6).map((opp) => {
                    const oppGames = games.filter(
                      (g) =>
                        g.opponentId === opp.id ||
                        formatPlayerNameLastFirst(g.opponentName).toLowerCase() ===
                          formatPlayerNameLastFirst(opp.name).toLowerCase()
                    );
                    const wins = oppGames.filter((g) => g.playerScore === 1).length;
                    const draws = oppGames.filter(
                      (g) => g.playerScore === 0.5
                    ).length;
                    const losses = oppGames.filter((g) => g.playerScore === 0).length;
                    const winRate =
                      oppGames.length > 0
                        ? Math.round((wins / oppGames.length) * 100)
                        : 0;
                    const uncertain = Boolean(
                      opp.isNameUncertain || hasQuestionMarkName(opp.name)
                    );

                    return (
                      <div
                        key={opp.id}
                        onClick={() => {
                          setSelectedOpponentId(opp.id);
                          setSubTab('players');
                        }}
                        className="p-4 hover:bg-[#181D27] cursor-pointer flex items-center justify-between gap-4 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[#F1F5F9] flex items-center gap-2">
                            <FederationFlag
                              code={opp.federation || 'FRA'}
                              size="xs"
                            />
                            <span className="truncate">
                              {formatPlayerNameLastFirst(opp.name)}
                            </span>
                            {uncertain && (
                              <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-[#E5A93C]/15 text-[#E5A93C] border border-[#E5A93C]/30 rounded">
                                ?
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-[#94A3B8] mt-1">
                            Std{' '}
                            {isOpponentEloUnknownForCadence(opp, 'Standard')
                              ? '?'
                              : getOpponentEloForCadence(opp, 'Standard')}{' '}
                            · Rap{' '}
                            {isOpponentEloUnknownForCadence(opp, 'Rapid')
                              ? '?'
                              : getOpponentEloForCadence(opp, 'Rapid')}{' '}
                            · Blz{' '}
                            {isOpponentEloUnknownForCadence(opp, 'Blitz')
                              ? '?'
                              : getOpponentEloForCadence(opp, 'Blitz')}
                          </div>
                        </div>
                        <div className="text-right font-mono shrink-0">
                          <div className="font-bold text-emerald-400">
                            {winRate}%
                          </div>
                          <div className="text-[11px] text-[#64748B]">
                            +{wins}V·={draws}N·-{losses}D
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SOUS-ONGLET 2 : PARTIES AMICALES */}
      {subTab === 'games' && (
        <GamesSection
          games={games}
          tournaments={tournaments}
          opponents={opponents}
          profile={profile}
          selectedTournamentFilter={selectedTournamentFilter}
          onSelectTournamentFilter={setSelectedTournamentFilter}
          inspectedGame={inspectedGame}
          onSetInspectedGame={setInspectedGame}
          onSaveGame={onSaveGame}
          onDeleteGame={onDeleteGame}
          onSelectOpponentProfile={(oppId) => {
            setSelectedOpponentId(oppId);
            setSubTab('players');
          }}
          onGoToTournaments={() => setSubTab('tournaments')}
          isFriendlyMode={true}
          twoFactorAuth={profile.twoFactorAuth}
          accountName={profile.displayName}
          onUpdateTwoFactorAuth={onUpdateTwoFactorAuth}
        />
      )}

      {/* SOUS-ONGLET 3 : SESSIONS & TOURNOIS AMICAUX */}
      {subTab === 'tournaments' && (
        <TournamentsSection
          tournaments={tournaments}
          games={games}
          opponents={opponents}
          profile={profile}
          onSaveTournament={onSaveTournament}
          onDeleteTournament={onDeleteTournament}
          onSaveGame={onSaveGame}
          onDeleteGame={onDeleteGame}
          onSelectOpponentProfile={(oppId) => {
            setSelectedOpponentId(oppId);
            setSubTab('players');
          }}
          onOpenGameInViewer={(game) => {
            setSelectedTournamentFilter(
              !game.tournamentId || game.tournamentId === FREE_GAME_TOURNAMENT_ID
                ? FREE_GAME_TOURNAMENT_ID
                : game.tournamentId
            );
            setInspectedGame(game);
            setSubTab('games');
          }}
          isFriendlyMode={true}
          twoFactorAuth={profile.twoFactorAuth}
          accountName={profile.displayName}
          onUpdateTwoFactorAuth={onUpdateTwoFactorAuth}
        />
      )}

      {/* SOUS-ONGLET 4 : JOUEURS AFFRONTÉS EN AMICAL */}
      {subTab === 'players' && (
        <PlayersSection
          opponents={opponents}
          games={games}
          selectedOpponentId={selectedOpponentId}
          onSelectOpponent={setSelectedOpponentId}
          onSaveOpponent={onSaveOpponent}
          onDeleteOpponent={onDeleteOpponent}
          onOpenGameInViewer={(game) => {
            setSelectedTournamentFilter(
              !game.tournamentId || game.tournamentId === FREE_GAME_TOURNAMENT_ID
                ? FREE_GAME_TOURNAMENT_ID
                : game.tournamentId
            );
            setInspectedGame(game);
            setSubTab('games');
          }}
          isFriendlyMode={true}
          twoFactorAuth={profile.twoFactorAuth}
          accountName={profile.displayName}
          onUpdateTwoFactorAuth={onUpdateTwoFactorAuth}
        />
      )}

      {/* MODALE UNIFIÉE : SAISIE INTELLIGENTE AMICALE */}
      <SmartGameEntryModal
        isOpen={isSmartModalOpen}
        defaultTournamentId={FREE_GAME_TOURNAMENT_ID}
        tournaments={tournaments}
        opponents={opponents}
        profile={profile}
        isFriendlyMode={true}
        onClose={() => setIsSmartModalOpen(false)}
        onSave={onSaveGame}
      />
    </div>
  );
};
