import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  Info,
  Plus,
  RotateCcw,
  Search,
  Swords,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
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
  calculateFidePerformanceRating,
  formatPeriodLabel,
  getFidePublicationPeriodFromDate,
  getTerminationLabelFr,
} from '../utils/fideMath';
import {
  formatEloDisplay,
  formatPlayerNameLastFirst,
  FREE_GAME_TOURNAMENT_ID,
  FREE_GAME_TOURNAMENT_NAME,
  stripQuestionMarkFromName,
} from '../utils/fideValidation';
import { exportGamesToCsv, exportGamesToPgnBundle } from '../utils/pgnParser';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { FederationFlag } from './FederationFlag';
import { IconButton } from './IconButton';
import { SmartGameEntryModal } from './SmartGameEntryModal';
import { TwoFactorChallengeModal } from './TwoFactorChallengeModal';

interface GamesSectionProps {
  games: FideGame[];
  tournaments: Tournament[];
  opponents: OpponentPlayer[];
  profile: PlayerProfile | null;
  selectedTournamentFilter: string;
  onSelectTournamentFilter: (tournamentId: string) => void;
  inspectedGame: FideGame | null;
  onSetInspectedGame: (game: FideGame | null) => void;
  onSaveGame: (
    gameData: Omit<FideGame, 'id' | 'ownerId'>,
    existingId?: string
  ) => Promise<void>;
  onDeleteGame: (gameId: string) => Promise<void>;
  onSelectOpponentProfile: (opponentId: string) => void;
  onGoToTournaments: () => void;
  isFriendlyMode?: boolean;
  twoFactorAuth?: TwoFactorAuthConfig;
  accountName?: string;
  onUpdateTwoFactorAuth: (
    next: TwoFactorAuthConfig | undefined
  ) => Promise<void>;
}

export const GamesSection: React.FC<GamesSectionProps> = ({
  games,
  tournaments,
  opponents,
  profile,
  selectedTournamentFilter,
  onSelectTournamentFilter,
  inspectedGame,
  onSetInspectedGame,
  onSaveGame,
  onDeleteGame,
  onSelectOpponentProfile,
  isFriendlyMode = false,
  twoFactorAuth,
  accountName = 'Joueur FIDE',
  onUpdateTwoFactorAuth,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [cadenceFilter, setCadenceFilter] = useState<'ALL' | TimeControlCategory>('ALL');
  const [colorFilter, setColorFilter] = useState<'ALL' | PlayerColor>('ALL');
  const [resultFilter, setResultFilter] = useState<'ALL' | '1' | '0.5' | '0'>('ALL');

  const [copiedPgnId, setCopiedPgnId] = useState<string | null>(null);
  const [gameToDelete, setGameToDelete] = useState<FideGame | null>(null);

  const [isEntryModalOpen, setIsEntryModalOpen] = useState(false);
  const [editingGame, setEditingGame] = useState<FideGame | null>(null);

  const chronologicallySortedTournaments = useMemo(
    () => [...tournaments].sort((a, b) => b.startDate.localeCompare(a.startDate)),
    [tournaments]
  );

  const activeTournament = useMemo(
    () => tournaments.find((t) => t.id === selectedTournamentFilter) || null,
    [tournaments, selectedTournamentFilter]
  );

  const freeGamesCount = useMemo(
    () =>
      games.filter(
        (g) => !g.tournamentId || g.tournamentId === FREE_GAME_TOURNAMENT_ID
      ).length,
    [games]
  );

  const filteredGames = useMemo(() => {
    return games
      .filter((g) => {
        if (selectedTournamentFilter === FREE_GAME_TOURNAMENT_ID) {
          if (g.tournamentId && g.tournamentId !== FREE_GAME_TOURNAMENT_ID) {
            return false;
          }
        } else if (
          selectedTournamentFilter &&
          g.tournamentId !== selectedTournamentFilter
        ) {
          return false;
        }
        if (cadenceFilter !== 'ALL' && g.timeControl !== cadenceFilter) {
          return false;
        }
        if (colorFilter !== 'ALL' && g.playerColor !== colorFilter) {
          return false;
        }
        if (resultFilter !== 'ALL' && String(g.playerScore) !== resultFilter) {
          return false;
        }
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          return (
            g.opponentName.toLowerCase().includes(q) ||
            formatPlayerNameLastFirst(
              g.opponentName,
              g.opponentNameUncertain
            )
              .toLowerCase()
              .includes(q) ||
            g.opponentFideId.toLowerCase().includes(q) ||
            (g.opponentFfeId || '').toLowerCase().includes(q) ||
            g.tournamentName.toLowerCase().includes(q) ||
            (g.ecoCode || '').toLowerCase().includes(q) ||
            (g.openingName || '').toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        if (
          selectedTournamentFilter &&
          selectedTournamentFilter !== FREE_GAME_TOURNAMENT_ID
        ) {
          return a.round - b.round;
        }
        return b.datePlayed.localeCompare(a.datePlayed) || b.round - a.round;
      });
  }, [
    games,
    selectedTournamentFilter,
    cadenceFilter,
    colorFilter,
    resultFilter,
    searchQuery,
  ]);

  const summary = useMemo(() => {
    const count = filteredGames.length;
    const score = filteredGames.reduce((acc, g) => acc + g.playerScore, 0);
    const ratedGames = filteredGames.filter(
      (g) => !g.opponentEloUnknown && g.opponentElo > 0
    );
    const netElo =
      Math.round(
        filteredGames.reduce((acc, g) => acc + g.eloChange, 0) * 10
      ) / 10;
    const perf = calculateFidePerformanceRating(ratedGames);
    return { count, score, netElo, perf };
  }, [filteredGames]);

  const handleCopyPgnOnly = (g: FideGame) => {
    if (!g.pgn) return;
    navigator.clipboard?.writeText(g.pgn).catch(() => {});
    setCopiedPgnId(g.id);
    setTimeout(() => setCopiedPgnId(null), 2500);
  };

  const findOpponentRecordId = (g: FideGame): string | null => {
    const baseTarget = stripQuestionMarkFromName(g.opponentName).toLowerCase();
    const found = opponents.find(
      (o) =>
        (g.opponentId && o.id === g.opponentId) ||
        (g.opponentFideId && o.fideId === g.opponentFideId) ||
        (g.opponentFfeId &&
          o.ffeId &&
          o.ffeId.toUpperCase() === g.opponentFfeId.toUpperCase()) ||
        stripQuestionMarkFromName(o.name).toLowerCase() === baseTarget
    );
    return found ? found.id : null;
  };

  const hasActiveFilters =
    Boolean(selectedTournamentFilter) ||
    cadenceFilter !== 'ALL' ||
    colorFilter !== 'ALL' ||
    resultFilter !== 'ALL' ||
    Boolean(searchQuery.trim());

  const resetAllFilters = () => {
    onSelectTournamentFilter('');
    setCadenceFilter('ALL');
    setColorFilter('ALL');
    setResultFilter('ALL');
    setSearchQuery('');
  };

  const defaultRoundForNew = useMemo(() => {
    const targetTourneyId =
      selectedTournamentFilter ||
      (isFriendlyMode
        ? FREE_GAME_TOURNAMENT_ID
        : chronologicallySortedTournaments[0]?.id || FREE_GAME_TOURNAMENT_ID);
    const count = games.filter((g) => g.tournamentId === targetTourneyId).length;
    return count + 1;
  }, [
    games,
    selectedTournamentFilter,
    isFriendlyMode,
    chronologicallySortedTournaments,
  ]);

  const inputClass =
    'w-full px-3 py-2 text-xs ind-input rounded-lg placeholder-[#64748B]';

  return (
    <div className="space-y-5">
      {/* En-tête */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#222A36] pb-4">
        <div>
          <h1 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-[#F1F5F9]">
            {isFriendlyMode ? 'Parties Amicales' : 'Registre des Parties'}
          </h1>
          <p className="text-xs text-[#94A3B8] mt-1">
            {isFriendlyMode
              ? 'Parties libres (hors tournoi) ou rattachées à une session amicale, sans variation Elo.'
              : 'Saisie PGN intelligente, ouvertures ECO, terminaisons et suivi Elo officiel.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {filteredGames.length > 0 && (
            <>
              <IconButton
                variant="surface"
                size="md"
                label={`Exporter ${filteredGames.length} partie(s) en CSV`}
                onClick={() => exportGamesToCsv(filteredGames)}
              >
                <Download className="w-4 h-4" />
              </IconButton>
              <IconButton
                variant="surface"
                size="md"
                label={`Exporter ${filteredGames.length} partie(s) en PGN`}
                onClick={() =>
                  exportGamesToPgnBundle(
                    filteredGames,
                    profile?.displayName || accountName
                  )
                }
              >
                <FileText className="w-4 h-4 text-[#E5A93C]" />
              </IconButton>
            </>
          )}
          <IconButton
            variant="primary"
            size="lg"
            label={
              isFriendlyMode
                ? 'Ajouter une partie amicale'
                : 'Ajouter une nouvelle partie'
            }
            onClick={() => {
              setEditingGame(null);
              setIsEntryModalOpen(true);
            }}
          >
            <Plus className="w-5 h-5" />
          </IconButton>
        </div>
      </div>

      {/* Panneau de filtrage multicritères */}
      <div className="ind-panel rounded-xl p-4 sm:p-5 space-y-3.5">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5">
            <select
              value={selectedTournamentFilter}
              onChange={(e) => onSelectTournamentFilter(e.target.value)}
              className={`${inputClass} cursor-pointer`}
            >
              <option value="">
                Toutes les compétitions ({games.length})
              </option>
              {(isFriendlyMode || freeGamesCount > 0) && (
                <option value={FREE_GAME_TOURNAMENT_ID}>
                  Parties libres / Hors tournoi ({freeGamesCount})
                </option>
              )}
              {chronologicallySortedTournaments.map((t) => {
                const count = games.filter((g) => g.tournamentId === t.id).length;
                return (
                  <option key={t.id} value={t.id}>
                    [{t.startDate}] {t.name} ({count} p. · {t.timeControl})
                  </option>
                );
              })}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={cadenceFilter}
              onChange={(e) =>
                setCadenceFilter(e.target.value as 'ALL' | TimeControlCategory)
              }
              className={`${inputClass} cursor-pointer`}
            >
              <option value="ALL">Cadence : Toutes</option>
              <option value="Standard">Classique</option>
              <option value="Rapid">Rapide</option>
              <option value="Blitz">Blitz</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={colorFilter}
              onChange={(e) =>
                setColorFilter(e.target.value as 'ALL' | PlayerColor)
              }
              className={`${inputClass} cursor-pointer`}
            >
              <option value="ALL">Couleur : Toutes</option>
              <option value="White">Blancs</option>
              <option value="Black">Noirs</option>
            </select>
          </div>

          <div className="md:col-span-3 flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Joueur, ECO, ouverture, ID..."
                className={`${inputClass} pl-8`}
              />
            </div>
            {hasActiveFilters && (
              <IconButton
                variant="danger"
                size="sm"
                label="Réinitialiser les filtres"
                onClick={resetAllFilters}
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </IconButton>
            )}
          </div>
        </div>

        {/* Boutons rapides résultat + Résumé dynamique */}
        <div className="pt-3 border-t border-[#222A36] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-1.5 font-mono">
            {(
              [
                { id: 'ALL', label: 'Tous' },
                { id: '1', label: '1 · Victoires' },
                { id: '0.5', label: '½ · Nulles' },
                { id: '0', label: '0 · Défaites' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setResultFilter(opt.id)}
                className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer transition-colors ${
                  resultFilter === opt.id
                    ? 'bg-[#E5A93C] text-[#07090C] border-[#E5A93C]'
                    : 'bg-[#0D1015] text-[#94A3B8] border-[#222A36] hover:text-[#F1F5F9]'
                }`}
              >
                {opt.label}
              </button>
            ))}
            {activeTournament && (
              <span className="ml-2 font-sans text-[#94A3B8] hidden sm:inline">
                · <strong className="text-[#F1F5F9]">{activeTournament.name}</strong>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-[#CBD5E1]">
            <span>
              Score{' '}
              <strong className="text-[#F1F5F9]">
                {summary.score} / {summary.count}
              </strong>
            </span>
            {!isFriendlyMode && (
              <>
                <span className="text-[#334155]">·</span>
                <span>
                  Perf{' '}
                  <strong className="text-[#E5A93C]">
                    {summary.perf || '—'}
                  </strong>
                </span>
                <span className="text-[#334155]">·</span>
                <span>
                  Bilan{' '}
                  <strong
                    className={
                      summary.netElo >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }
                  >
                    {summary.netElo >= 0
                      ? `+${summary.netElo.toFixed(1)}`
                      : summary.netElo.toFixed(1)}
                  </strong>
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Tableau / Liste des Parties */}
      <div className="ind-panel rounded-xl overflow-hidden">
        {filteredGames.length === 0 ? (
          <div className="p-12 text-center space-y-4">
            <Swords className="w-8 h-8 text-emerald-400 mx-auto opacity-80" />
            <p className="text-sm font-semibold text-[#F1F5F9]">
              Aucune partie enregistrée pour cette sélection.
            </p>
            <div className="flex justify-center">
              <IconButton
                variant="primary"
                size="lg"
                label="Ajouter une partie"
                onClick={() => {
                  setEditingGame(null);
                  setIsEntryModalOpen(true);
                }}
              >
                <Plus className="w-5 h-5" />
              </IconButton>
            </div>
          </div>
        ) : (
          <>
            {/* CARTES MOBILES (< 768px) */}
            <div className="md:hidden divide-y divide-[#222A36]">
              {filteredGames.map((g) => {
                const displayOppName = formatPlayerNameLastFirst(
                  g.opponentName,
                  g.opponentNameUncertain
                );
                const displayOppElo = formatEloDisplay(
                  g.opponentElo,
                  g.opponentEloUnknown
                );
                const isFree =
                  !g.tournamentId ||
                  g.tournamentId === FREE_GAME_TOURNAMENT_ID;

                return (
                  <div
                    key={g.id}
                    onClick={() => onSetInspectedGame(g)}
                    className="p-4 active:bg-[#181D27] cursor-pointer space-y-2 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <FederationFlag
                            code={g.opponentFederation || 'FRA'}
                            size="xs"
                          />
                          {g.opponentTitle !== 'None' && (
                            <span className="font-mono text-[10px] font-bold text-[#E5A93C]">
                              {g.opponentTitle}
                            </span>
                          )}
                          <span className="font-semibold text-sm text-[#F1F5F9] truncate">
                            {displayOppName}
                          </span>
                          <span className="font-mono text-xs font-bold text-[#94A3B8]">
                            ({displayOppElo})
                          </span>
                        </div>
                        <div className="text-[11px] text-[#94A3B8] mt-0.5 truncate">
                          {isFree
                            ? FREE_GAME_TOURNAMENT_NAME
                            : g.tournamentName}
                          {g.ecoCode ? ` · ${g.ecoCode}` : ''}
                        </div>
                      </div>

                      <span
                        className={`shrink-0 font-mono text-xs font-bold ${
                          g.playerScore === 1
                            ? 'text-emerald-400'
                            : g.playerScore === 0
                            ? 'text-rose-400'
                            : 'text-[#E5A93C]'
                        }`}
                      >
                        {g.playerScore === 1
                          ? '1 · Victoire'
                          : g.playerScore === 0.5
                          ? '½ · Nulle'
                          : '0 · Défaite'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1 text-[11px] font-mono tabular-nums">
                      <div className="flex flex-wrap items-center gap-1.5 text-[#94A3B8]">
                        <span className="inline-flex items-center gap-1 text-[#CBD5E1]">
                          <span
                            className={`w-2 h-2 rounded-xs border ${
                              g.playerColor === 'White'
                                ? 'bg-[#F1F5F9] border-[#CBD5E1]'
                                : 'bg-[#07090C] border-[#475569]'
                            }`}
                          />
                          {g.playerColor === 'White' ? 'Blancs' : 'Noirs'}
                        </span>
                        <span className="text-[#334155]">·</span>
                        <span>{g.datePlayed}</span>
                        <span className="text-[#334155]">·</span>
                        <span>{isFree ? 'Libre' : `R${g.round}`}</span>
                        {!isFriendlyMode && (
                          <>
                            <span className="text-[#334155]">·</span>
                            {g.opponentEloUnknown || g.opponentElo <= 0 ? (
                              <span className="text-[#64748B]">—</span>
                            ) : (
                              <span
                                className={`font-bold ${
                                  g.eloChange >= 0
                                    ? 'text-emerald-400'
                                    : 'text-rose-400'
                                }`}
                              >
                                {g.eloChange >= 0
                                  ? `+${g.eloChange.toFixed(1)}`
                                  : g.eloChange.toFixed(1)}
                              </span>
                            )}
                          </>
                        )}
                      </div>

                      <div
                        className="flex items-center gap-1 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <IconButton
                          variant="ghost"
                          size="xs"
                          label="Modifier la partie"
                          onClick={() => {
                            setEditingGame(g);
                            setIsEntryModalOpen(true);
                          }}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </IconButton>
                        <IconButton
                          variant="danger"
                          size="xs"
                          label="Supprimer la partie"
                          onClick={() => setGameToDelete(g)}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </IconButton>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* TABLEAU DESKTOP (>= 768px) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="ind-panel-header text-[11px] font-semibold text-[#94A3B8]">
                    <th className="py-3 px-4">Date &amp; Ronde</th>
                    <th className="py-3 px-4">Adversaire &amp; Ouverture</th>
                    <th className="py-3 px-4 text-right">Elo Adv.</th>
                    <th className="py-3 px-4">Couleur</th>
                    <th className="py-3 px-4 text-center">Résultat</th>
                    {!isFriendlyMode && (
                      <th className="py-3 px-4 text-right">Variation</th>
                    )}
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#222A36] text-xs">
                  {filteredGames.map((g) => {
                    const displayOppName = formatPlayerNameLastFirst(
                      g.opponentName,
                      g.opponentNameUncertain
                    );
                    const displayOppElo = formatEloDisplay(
                      g.opponentElo,
                      g.opponentEloUnknown
                    );
                    const isFree =
                      !g.tournamentId ||
                      g.tournamentId === FREE_GAME_TOURNAMENT_ID;

                    return (
                      <tr
                        key={g.id}
                        onClick={() => onSetInspectedGame(g)}
                        className="cursor-pointer transition-colors hover:bg-[#181D27]"
                      >
                        <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                          <div className="font-semibold text-[#F1F5F9]">
                            {g.datePlayed}
                          </div>
                          <div className="text-[11px] text-[#64748B]">
                            {isFree ? 'Libre' : `R${g.round}`} ·{' '}
                            {g.timeControl === 'Standard'
                              ? 'Classique'
                              : g.timeControl === 'Rapid'
                              ? 'Rapide'
                              : 'Blitz'}
                            {!isFriendlyMode && (() => {
                              const tourney = tournaments.find(
                                (t) => t.id === g.tournamentId
                              );
                              const fp = getFidePublicationPeriodFromDate(
                                tourney
                                  ? tourney.endDate || tourney.startDate
                                  : g.datePlayed
                              );
                              return fp ? (
                                <span className="text-[#E5A93C]">
                                  {' '}
                                  · FIDE {formatPeriodLabel(fp)}
                                </span>
                              ) : null;
                            })()}
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <div className="font-semibold text-[#F1F5F9] flex items-center gap-2">
                            <FederationFlag
                              code={g.opponentFederation || 'FRA'}
                              size="xs"
                            />
                            {g.opponentTitle !== 'None' && (
                              <span className="font-mono text-[10px] font-bold text-[#E5A93C]">
                                {g.opponentTitle}
                              </span>
                            )}
                            <span>{displayOppName}</span>
                          </div>
                          <div className="text-[11px] text-[#94A3B8] mt-0.5 flex flex-wrap items-center gap-1.5">
                            <span>
                              {isFree
                                ? FREE_GAME_TOURNAMENT_NAME
                                : g.tournamentName}
                            </span>
                            {(g.ecoCode || g.openingName) && (
                              <>
                                <span className="text-[#334155]">·</span>
                                <span className="font-mono text-[#E5A93C]">
                                  {g.ecoCode}
                                </span>
                                {g.openingName && (
                                  <span className="text-[#64748B] truncate max-w-[220px]">
                                    {g.openingName}
                                  </span>
                                )}
                              </>
                            )}
                            {g.movesCount > 0 && (
                              <>
                                <span className="text-[#334155]">·</span>
                                <span className="font-mono text-[#64748B]">
                                  {g.movesCount}c
                                </span>
                              </>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-[#F1F5F9]">
                          {displayOppElo === '?' ? (
                            <span className="text-[#E5A93C]">?</span>
                          ) : (
                            displayOppElo
                          )}
                        </td>

                        <td className="py-3 px-4 font-medium text-[#CBD5E1]">
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className={`w-2.5 h-2.5 rounded-xs border ${
                                g.playerColor === 'White'
                                  ? 'bg-[#F1F5F9] border-[#CBD5E1]'
                                  : 'bg-[#07090C] border-[#475569]'
                              }`}
                            />
                            {g.playerColor === 'White' ? 'Blancs' : 'Noirs'}
                          </span>
                        </td>

                        <td className="py-3 px-4 text-center font-mono font-bold">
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
                              ? '1 · Victoire'
                              : g.playerScore === 0.5
                              ? '½ · Nulle'
                              : '0 · Défaite'}
                          </span>
                        </td>

                        {!isFriendlyMode && (
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-bold">
                            {g.opponentEloUnknown || g.opponentElo <= 0 ? (
                              <span className="text-[#64748B]">—</span>
                            ) : (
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
                            )}
                          </td>
                        )}

                        <td
                          className="py-3 px-4 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1.5">
                            <IconButton
                              variant="surface"
                              size="sm"
                              label="Infos & Notation PGN"
                              onClick={() => onSetInspectedGame(g)}
                            >
                              <Info className="w-3.5 h-3.5" />
                            </IconButton>

                            <IconButton
                              variant="ghost"
                              size="sm"
                              label="Modifier la partie"
                              onClick={() => {
                                setEditingGame(g);
                                setIsEntryModalOpen(true);
                              }}
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </IconButton>

                            <IconButton
                              variant="danger"
                              size="sm"
                              label="Supprimer la partie"
                              onClick={() => setGameToDelete(g)}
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

      {/* MODALE DÉTAILS DE LA PARTIE & NOTATION PGN COPIABLE */}
      {inspectedGame && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/85 backdrop-blur-xs p-0 sm:p-4 overflow-y-auto">
          <div className="bg-[#12161E] border border-[#263040] rounded-t-2xl sm:rounded-xl max-w-3xl w-full p-4 sm:p-6 space-y-5 max-h-[92dvh] overflow-y-auto shadow-2xl pb-safe">
            <div className="flex items-start justify-between gap-4 border-b border-[#222A36] pb-4">
              <div>
                <div className="text-xs font-mono text-[#94A3B8]">
                  {inspectedGame.tournamentId === FREE_GAME_TOURNAMENT_ID
                    ? FREE_GAME_TOURNAMENT_NAME
                    : `${inspectedGame.tournamentName} · Ronde ${inspectedGame.round}`}{' '}
                  · {inspectedGame.datePlayed}
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-bold text-[#F1F5F9] mt-1 flex items-center gap-2 flex-wrap">
                  <FederationFlag
                    code={inspectedGame.opponentFederation || 'FRA'}
                    size="sm"
                  />
                  <span>
                    Contre{' '}
                    {formatPlayerNameLastFirst(
                      inspectedGame.opponentName,
                      inspectedGame.opponentNameUncertain
                    )}{' '}
                    (
                    {formatEloDisplay(
                      inspectedGame.opponentElo,
                      inspectedGame.opponentEloUnknown
                    )}
                    )
                  </span>
                </h2>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <IconButton
                  variant="surface"
                  size="md"
                  label="Modifier la partie"
                  onClick={() => {
                    const g = inspectedGame;
                    onSetInspectedGame(null);
                    setEditingGame(g);
                    setIsEntryModalOpen(true);
                  }}
                >
                  <Edit3 className="w-4 h-4" />
                </IconButton>
                <IconButton
                  variant="danger"
                  size="md"
                  label="Supprimer la partie"
                  onClick={() => setGameToDelete(inspectedGame)}
                >
                  <Trash2 className="w-4 h-4" />
                </IconButton>
                <IconButton
                  variant="ghost"
                  size="md"
                  label="Fermer"
                  onClick={() => onSetInspectedGame(null)}
                >
                  <X className="w-5 h-5" />
                </IconButton>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
              {/* Colonne gauche */}
              <div className="md:col-span-5 space-y-3">
                <div className="grid grid-cols-2 divide-x divide-y divide-[#222A36] bg-[#0D1015] border border-[#222A36] rounded-xl text-xs overflow-hidden">
                  <div className="p-3">
                    <div className="text-[#94A3B8] font-medium">Résultat</div>
                    <div
                      className={`text-sm font-mono font-bold mt-0.5 ${
                        inspectedGame.playerScore === 1
                          ? 'text-emerald-400'
                          : inspectedGame.playerScore === 0
                          ? 'text-rose-400'
                          : 'text-[#E5A93C]'
                      }`}
                    >
                      {inspectedGame.playerScore === 1
                        ? 'Victoire (1 pt)'
                        : inspectedGame.playerScore === 0.5
                        ? 'Nulle (½ pt)'
                        : 'Défaite (0 pt)'}
                    </div>
                  </div>

                  {!isFriendlyMode ? (
                    <div className="p-3">
                      <div className="text-[#94A3B8] font-medium">
                        Elo (K={inspectedGame.kFactorUsed})
                      </div>
                      <div
                        className={`text-sm font-mono font-bold mt-0.5 ${
                          inspectedGame.opponentEloUnknown ||
                          inspectedGame.opponentElo <= 0
                            ? 'text-[#64748B]'
                            : inspectedGame.eloChange >= 0
                            ? 'text-emerald-400'
                            : 'text-rose-400'
                        }`}
                      >
                        {inspectedGame.opponentEloUnknown ||
                        inspectedGame.opponentElo <= 0
                          ? 'Non calculé'
                          : `${
                              inspectedGame.eloChange >= 0
                                ? `+${inspectedGame.eloChange.toFixed(1)}`
                                : inspectedGame.eloChange.toFixed(1)
                            } pts`}
                      </div>
                    </div>
                  ) : (
                    <div className="p-3">
                      <div className="text-[#94A3B8] font-medium">Cadre</div>
                      <div className="text-sm font-semibold text-[#F1F5F9] mt-0.5">
                        Amical
                      </div>
                    </div>
                  )}

                  <div className="p-3">
                    <div className="text-[#94A3B8] font-medium">Couleur &amp; Cadence</div>
                    <div className="font-mono font-semibold text-[#F1F5F9] mt-0.5">
                      {inspectedGame.playerColor === 'White' ? 'Blancs' : 'Noirs'} ·{' '}
                      {inspectedGame.timeControl === 'Standard'
                        ? 'Std'
                        : inspectedGame.timeControl === 'Rapid'
                        ? 'Rapide'
                        : 'Blitz'}
                    </div>
                  </div>

                  <div className="p-3">
                    <div className="text-[#94A3B8] font-medium">Terminaison &amp; Coups</div>
                    <div className="font-mono font-semibold text-[#F1F5F9] mt-0.5">
                      {getTerminationLabelFr(inspectedGame.termination)}
                      {inspectedGame.movesCount > 0
                        ? ` · ${inspectedGame.movesCount}c`
                        : ''}
                    </div>
                  </div>
                </div>

                {/* Infos adversaire */}
                <div className="p-3.5 bg-[#0D1015] border border-[#222A36] rounded-xl space-y-2 text-xs">
                  <div className="font-semibold text-[#F1F5F9]">Adversaire</div>
                  <div className="space-y-1 text-[#94A3B8] font-mono">
                    <div>
                      Nom :{' '}
                      <strong className="text-[#F1F5F9]">
                        {formatPlayerNameLastFirst(
                          inspectedGame.opponentName,
                          inspectedGame.opponentNameUncertain
                        )}
                      </strong>
                    </div>
                    <div>
                      Elo :{' '}
                      <strong className="text-[#F1F5F9]">
                        {formatEloDisplay(
                          inspectedGame.opponentElo,
                          inspectedGame.opponentEloUnknown
                        )}
                      </strong>
                    </div>
                    {inspectedGame.opponentFideId && (
                      <div>ID FIDE : {inspectedGame.opponentFideId}</div>
                    )}
                    {inspectedGame.opponentFfeId && (
                      <div>ID FFE : {inspectedGame.opponentFfeId}</div>
                    )}
                    <div className="flex items-center gap-1.5">
                      <span>Fédération :</span>
                      <FederationFlag
                        code={inspectedGame.opponentFederation || 'FRA'}
                        size="xs"
                        showCode
                        showName
                      />
                    </div>
                  </div>
                  {findOpponentRecordId(inspectedGame) && (
                    <div className="pt-1">
                      <IconButton
                        variant="surface"
                        size="sm"
                        label="Ouvrir la fiche du joueur"
                        onClick={() => {
                          const oppId = findOpponentRecordId(inspectedGame);
                          if (oppId) {
                            onSetInspectedGame(null);
                            onSelectOpponentProfile(oppId);
                          }
                        }}
                      >
                        <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
                      </IconButton>
                    </div>
                  )}
                </div>

                {(inspectedGame.openingName || inspectedGame.ecoCode) && (
                  <div className="p-3 bg-[#0D1015] border border-[#222A36] rounded-xl text-xs">
                    <div className="font-medium text-[#94A3B8]">Ouverture</div>
                    <div className="font-semibold text-[#F1F5F9] mt-0.5">
                      {inspectedGame.ecoCode ? (
                        <span className="font-mono text-[#E5A93C] mr-1.5">
                          {inspectedGame.ecoCode}
                        </span>
                      ) : null}
                      {inspectedGame.openingName}
                    </div>
                  </div>
                )}

                {inspectedGame.keyMomentNote && (
                  <div className="p-3 bg-[#0D1015] border border-[#222A36] rounded-xl text-xs text-[#CBD5E1] leading-relaxed">
                    <div className="font-semibold text-[#F1F5F9] mb-1">
                      Notes personnelles
                    </div>
                    {inspectedGame.keyMomentNote}
                  </div>
                )}

                <a
                  href={
                    inspectedGame.chessComUrl && inspectedGame.chessComUrl.trim()
                      ? inspectedGame.chessComUrl.trim()
                      : 'https://www.chess.com/analysis'
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    if (inspectedGame.pgn) {
                      navigator.clipboard?.writeText(inspectedGame.pgn).catch(() => {});
                    }
                  }}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#E5A93C] hover:bg-[#EEB854] text-[#07090C] font-bold text-xs transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Analyser sur Chess.com (copie PGN auto)</span>
                </a>
              </div>

              {/* Colonne droite : Texte PGN */}
              <div className="md:col-span-7 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-semibold text-[#F1F5F9] flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-[#E5A93C]" />
                    Notation PGN
                  </div>
                  {inspectedGame.pgn && (
                    <IconButton
                      variant={
                        copiedPgnId === inspectedGame.id ? 'primary' : 'surface'
                      }
                      size="sm"
                      label={
                        copiedPgnId === inspectedGame.id
                          ? 'PGN copié !'
                          : 'Copier le PGN'
                      }
                      onClick={() => handleCopyPgnOnly(inspectedGame)}
                    >
                      {copiedPgnId === inspectedGame.id ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </IconButton>
                  )}
                </div>

                {inspectedGame.pgn ? (
                  <div className="space-y-2">
                    <textarea
                      readOnly
                      rows={12}
                      value={inspectedGame.pgn}
                      onClick={(e) =>
                        (e.target as HTMLTextAreaElement).select()
                      }
                      className="w-full p-3.5 ind-input rounded-xl font-mono text-xs text-[#F1F5F9] leading-relaxed select-all"
                    />
                    <p className="text-[11px] text-[#64748B]">
                      Cliquez dans la zone ou sur l’icône de copie pour copier l’intégralité des coups.
                    </p>
                  </div>
                ) : (
                  <div className="p-8 bg-[#0D1015] border border-dashed border-[#263040] rounded-xl text-center space-y-3">
                    <p className="text-sm font-semibold text-[#CBD5E1]">
                      Aucun PGN enregistré
                    </p>
                    <p className="text-xs text-[#64748B]">
                      Ajoutez le PGN de votre partie en modifiant cette fiche.
                    </p>
                    <div className="flex justify-center">
                      <IconButton
                        variant="surface"
                        size="md"
                        label="Coller un PGN pour cette partie"
                        onClick={() => {
                          const g = inspectedGame;
                          onSetInspectedGame(null);
                          setEditingGame(g);
                          setIsEntryModalOpen(true);
                        }}
                      >
                        <Edit3 className="w-4 h-4" />
                      </IconButton>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODALE UNIFIÉE DE SAISIE INTELLIGENTE DE PARTIE */}
      <SmartGameEntryModal
        isOpen={isEntryModalOpen}
        editingGame={editingGame}
        defaultTournamentId={selectedTournamentFilter || undefined}
        defaultRound={defaultRoundForNew}
        tournaments={tournaments}
        opponents={opponents}
        profile={profile}
        isFriendlyMode={isFriendlyMode}
        onClose={() => {
          setIsEntryModalOpen(false);
          setEditingGame(null);
        }}
        onSave={onSaveGame}
      />

      {/* MODALE DE CONFIRMATION DE SUPPRESSION D'UNE PARTIE (A2F strict pour parties classées FIDE) */}
      {isFriendlyMode ? (
        <ConfirmDeleteModal
          isOpen={Boolean(gameToDelete)}
          title="Supprimer cette partie amicale ?"
          subtitle="Vous êtes sur le point de supprimer définitivement cette partie de votre historique."
          itemName={
            gameToDelete
              ? `Contre ${formatPlayerNameLastFirst(
                  gameToDelete.opponentName,
                  gameToDelete.opponentNameUncertain
                )}`
              : ''
          }
          details={
            gameToDelete
              ? [
                  {
                    label: 'Cadre / Tournoi',
                    value:
                      gameToDelete.tournamentId === FREE_GAME_TOURNAMENT_ID
                        ? FREE_GAME_TOURNAMENT_NAME
                        : gameToDelete.tournamentName,
                  },
                  {
                    label: 'Date',
                    value: gameToDelete.datePlayed,
                  },
                  {
                    label: 'Mon résultat',
                    value:
                      gameToDelete.playerScore === 1
                        ? 'Victoire (1 pt)'
                        : gameToDelete.playerScore === 0.5
                        ? 'Nulle (½ pt)'
                        : 'Défaite (0 pt)',
                  },
                ]
              : []
          }
          onCancel={() => setGameToDelete(null)}
          onConfirm={async () => {
            if (!gameToDelete) return;
            if (inspectedGame?.id === gameToDelete.id) {
              onSetInspectedGame(null);
            }
            await onDeleteGame(gameToDelete.id);
            setGameToDelete(null);
          }}
        />
      ) : (
        <TwoFactorChallengeModal
          isOpen={Boolean(gameToDelete)}
          variant="danger"
          badgeLabel="Suppression protégée · Partie Classée FIDE"
          title="Supprimer cette partie classée ?"
          subtitle="La suppression d’une partie officielle impacte vos statistiques et historiques FIDE. Validation Microsoft Authenticator requise."
          itemLabel={
            gameToDelete
              ? `Contre ${formatPlayerNameLastFirst(
                  gameToDelete.opponentName,
                  gameToDelete.opponentNameUncertain
                )}`
              : undefined
          }
          details={
            gameToDelete
              ? [
                  {
                    label: 'Tournoi',
                    value:
                      gameToDelete.tournamentId === FREE_GAME_TOURNAMENT_ID
                        ? FREE_GAME_TOURNAMENT_NAME
                        : gameToDelete.tournamentName,
                  },
                  {
                    label: 'Date & Cadence',
                    value: `${gameToDelete.datePlayed} (${gameToDelete.timeControl})`,
                  },
                  {
                    label: 'Mon résultat',
                    value:
                      gameToDelete.playerScore === 1
                        ? 'Victoire (1 pt)'
                        : gameToDelete.playerScore === 0.5
                        ? 'Nulle (½ pt)'
                        : 'Défaite (0 pt)',
                  },
                  {
                    label: 'Variation Elo',
                    value:
                      gameToDelete.eloChange >= 0
                        ? `+${gameToDelete.eloChange.toFixed(1)}`
                        : gameToDelete.eloChange.toFixed(1),
                  },
                ]
              : []
          }
          requireCheckbox
          checkboxLabel="Je confirme vouloir supprimer définitivement cette partie classée."
          confirmLabel="Supprimer la partie (A2F)"
          twoFactorAuth={twoFactorAuth}
          accountName={accountName}
          onUpdateTwoFactorAuth={onUpdateTwoFactorAuth}
          onCancel={() => setGameToDelete(null)}
          onVerifiedConfirm={async () => {
            if (!gameToDelete) return;
            if (inspectedGame?.id === gameToDelete.id) {
              onSetInspectedGame(null);
            }
            await onDeleteGame(gameToDelete.id);
            setGameToDelete(null);
          }}
        />
      )}
    </div>
  );
};
