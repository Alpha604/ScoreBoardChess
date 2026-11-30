import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Edit3,
  ExternalLink,
  FileText,
  Info,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Trophy,
  UserCheck,
  X,
} from 'lucide-react';
import {
  FideGame,
  FideTitle,
  OpponentPlayer,
  PlayerColor,
  PlayerProfile,
  TimeControlCategory,
  Tournament,
  TournamentFormat,
  TournamentStatus,
  TwoFactorAuthConfig,
} from '../types/fide';
import {
  calculateFideEloChange,
  calculateFidePerformanceRating,
  formatPeriodLabel,
  getFidePublicationPeriodFromDate,
} from '../utils/fideMath';
import {
  formatPlayerNameDisplay,
  formatPlayerNameLastFirst,
  hasQuestionMarkName,
} from '../utils/fideValidation';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { FederationFlag } from './FederationFlag';
import { IconButton } from './IconButton';
import { SmartGameEntryModal } from './SmartGameEntryModal';
import { TwoFactorChallengeModal } from './TwoFactorChallengeModal';
import { parsePgnText } from '../utils/pgnParser';

interface TournamentsSectionProps {
  tournaments: Tournament[];
  games: FideGame[];
  opponents: OpponentPlayer[];
  profile: PlayerProfile;
  onSaveTournament: (
    data: Omit<Tournament, 'id' | 'ownerId'>,
    existingId?: string,
    initialGames?: Omit<
      FideGame,
      'id' | 'ownerId' | 'tournamentId' | 'tournamentName'
    >[]
  ) => Promise<void>;
  onDeleteTournament: (id: string) => Promise<void>;
  onSaveGame: (
    data: Omit<FideGame, 'id' | 'ownerId'>,
    existingId?: string
  ) => Promise<void>;
  onDeleteGame: (id: string) => Promise<void>;
  onSelectOpponentProfile: (opponentId: string) => void;
  onOpenGameInViewer: (game: FideGame) => void;
  isFriendlyMode?: boolean;
  twoFactorAuth?: TwoFactorAuthConfig;
  accountName?: string;
  onUpdateTwoFactorAuth: (
    next: TwoFactorAuthConfig | undefined
  ) => Promise<void>;
}

interface DraftRoundGame {
  tempId: string;
  round: number;
  datePlayed: string;
  playerColor: PlayerColor;
  opponentId: string;
  opponentName: string;
  opponentNameUncertain: boolean;
  opponentFideId: string;
  opponentFfeId: string;
  opponentElo: number;
  opponentEloUnknown: boolean;
  opponentTitle: FideTitle;
  playerScore: 1 | 0.5 | 0;
  kFactor: 10 | 20 | 40;
  chessComUrl: string;
  pgn: string;
  notes: string;
}

export const TournamentsSection: React.FC<TournamentsSectionProps> = ({
  tournaments,
  games,
  opponents,
  profile,
  onSaveTournament,
  onDeleteTournament,
  onSaveGame,
  onDeleteGame,
  onSelectOpponentProfile,
  onOpenGameInViewer,
  isFriendlyMode = false,
  twoFactorAuth,
  accountName = 'Joueur FIDE',
  onUpdateTwoFactorAuth,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [cadenceFilter, setCadenceFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [selectedTournamentFilterId, setSelectedTournamentFilterId] = useState<string>('');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');

  // Modale de détails complets d'un tournoi
  const [inspectedTournamentId, setInspectedTournamentId] = useState<string | null>(
    null
  );

  // Modale de confirmation de suppression (3s)
  const [tournamentToDelete, setTournamentToDelete] = useState<Tournament | null>(
    null
  );
  const [gameToDelete, setGameToDelete] = useState<FideGame | null>(null);

  // Modale de création / édition de tournoi
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);

  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [federation, setFederation] = useState('FRA');
  const [fideTournamentId, setFideTournamentId] = useState('');
  const [startDate, setStartDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [endDate, setEndDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [timeControl, setTimeControl] =
    useState<TimeControlCategory>('Standard');
  const [timeControlDetails, setTimeControlDetails] =
    useState('90m + 30s/coup');
  const [format, setFormat] = useState<TournamentFormat>('Swiss');
  const [totalRounds, setTotalRounds] = useState(9);
  const [totalPlayers, setTotalPlayers] = useState(120);
  const [finalStanding, setFinalStanding] = useState(15);
  const [status, setStatus] = useState<TournamentStatus>('completed');
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [pausedNotes, setPausedNotes] = useState<string>('');
  const [pausedFields, setPausedFields] = useState<string[]>(['Rondes & Appariements']);
  const [normTarget, setNormTarget] = useState('');
  const [notes, setNotes] = useState('');
  const [manualPerformance, setManualPerformance] = useState('');
  const [manualEloDelta, setManualEloDelta] = useState('');
  const [modalStep, setModalStep] = useState<1 | 2 | 3 | 4>(1);
  const [canConfirmSave, setCanConfirmSave] = useState(false);

  // Sécurité anti-sauvegarde automatique : empêche tout double-clic ou validation involontaire à l'étape 4
  useEffect(() => {
    if (modalStep === 4) {
      setCanConfirmSave(false);
      const timer = setTimeout(() => {
        setCanConfirmSave(true);
      }, 350);
      return () => clearTimeout(timer);
    } else {
      setCanConfirmSave(false);
    }
  }, [modalStep]);

  // Rondes saisies directement lors de la création d'un tournoi
  const [draftGames, setDraftGames] = useState<DraftRoundGame[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Ajout rapide d'une ronde via SmartGameEntryModal
  const [smartRoundTournament, setSmartRoundTournament] = useState<
    (Tournament & { games: FideGame[] }) | null
  >(null);

  // Liste des joueurs classée par ordre alphabétique "NOM, Prénom"
  const sortedOpponents = useMemo(() => {
    return [...opponents].sort((a, b) =>
      formatPlayerNameLastFirst(a.name).localeCompare(
        formatPlayerNameLastFirst(b.name),
        'fr',
        { sensitivity: 'base' }
      )
    );
  }, [opponents]);

  const getPlayerEloForCadence = (tc: TimeControlCategory) => {
    if (tc === 'Rapid') return profile.rapidElo;
    if (tc === 'Blitz') return profile.blitzElo;
    return profile.standardElo;
  };

  const getOpponentEloForCadence = (
    opp: OpponentPlayer,
    tc: TimeControlCategory
  ) => {
    if (isOpponentEloUnknownForCadence(opp, tc)) return 0;
    if (tc === 'Rapid') return Number(opp.rapidElo) || 0;
    if (tc === 'Blitz') return Number(opp.blitzElo) || 0;
    return Number(opp.standardElo) || Number(opp.elo) || 0;
  };

  const isOpponentEloUnknownForCadence = (
    opp: OpponentPlayer,
    tc: TimeControlCategory
  ) => {
    if (opp.isEloUnknown) return true;
    if (tc === 'Rapid') {
      return (
        Boolean(opp.isRapidEloUnknown) ||
        opp.rapidElo === undefined ||
        opp.rapidElo === null ||
        Number(opp.rapidElo) <= 0
      );
    }
    if (tc === 'Blitz') {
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
  };

  const enrichedTournaments = useMemo(() => {
    return tournaments
      .map((t) => {
        const tGames = games
          .filter((g) => g.tournamentId === t.id)
          .sort((a, b) => a.round - b.round);

        const gamesScore = tGames.reduce((acc, g) => acc + g.playerScore, 0);
        const gamesEloDelta = isFriendlyMode
          ? 0
          : Math.round(
              tGames.reduce((acc, g) => acc + g.eloChange, 0) * 10
            ) / 10;

        const knownEloGames = tGames.filter((g) => !g.opponentEloUnknown);
        const gamesPerf = calculateFidePerformanceRating(
          knownEloGames.map((g) => ({
            opponentElo: g.opponentElo,
            playerScore: g.playerScore,
          }))
        );

        const wins = tGames.filter((g) => g.playerScore === 1).length;
        const draws = tGames.filter((g) => g.playerScore === 0.5).length;
        const losses = tGames.filter((g) => g.playerScore === 0).length;

        const effectiveScore = gamesScore;
        const hasManualPerf =
          t.manualPerformance !== undefined &&
          t.manualPerformance !== null &&
          Number(t.manualPerformance) > 0;
        const hasManualEloDelta =
          !isFriendlyMode &&
          t.manualEloDelta !== undefined &&
          t.manualEloDelta !== null &&
          !Number.isNaN(Number(t.manualEloDelta));

        const effectiveEloDelta = isFriendlyMode
          ? 0
          : hasManualEloDelta
          ? Math.round(Number(t.manualEloDelta) * 10) / 10
          : gamesEloDelta;
        const effectivePerf = hasManualPerf
          ? Math.round(Number(t.manualPerformance))
          : gamesPerf;

        return {
          ...t,
          games: tGames,
          wins,
          draws,
          losses,
          effectiveScore,
          effectiveEloDelta,
          effectivePerf,
          hasManualPerf,
          hasManualEloDelta,
        };
      })
      .sort((a, b) => b.startDate.localeCompare(a.startDate));
  }, [tournaments, games, isFriendlyMode]);

  const filteredTournaments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = enrichedTournaments.filter((t) => {
      if (selectedTournamentFilterId && t.id !== selectedTournamentFilterId) {
        return false;
      }
      if (cadenceFilter !== 'ALL' && t.timeControl !== cadenceFilter) {
        return false;
      }
      if (statusFilter !== 'ALL') {
        if (statusFilter === 'paused' && !(t.status === 'paused' || t.isPaused)) {
          return false;
        }
        if (statusFilter === 'upcoming' && (t.status !== 'upcoming' || t.isPaused)) {
          return false;
        }
        if (statusFilter === 'ongoing' && t.status !== 'ongoing') {
          return false;
        }
        if (statusFilter === 'completed' && t.status !== 'completed') {
          return false;
        }
      }
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.location.toLowerCase().includes(q) ||
        (t.normTarget || '').toLowerCase().includes(q)
      );
    });

    return list.sort((a, b) => {
      if (sortOrder === 'desc') {
        return b.startDate.localeCompare(a.startDate);
      } else {
        return a.startDate.localeCompare(b.startDate);
      }
    });
  }, [enrichedTournaments, searchQuery, cadenceFilter, statusFilter, selectedTournamentFilterId, sortOrder]);

  const inspectedTournament = useMemo(
    () =>
      enrichedTournaments.find((t) => t.id === inspectedTournamentId) || null,
    [enrichedTournaments, inspectedTournamentId]
  );

  const openCreateModal = () => {
    setEditingId(undefined);
    setName('');
    setLocation('');
    setFederation('FRA');
    setFideTournamentId('');
    const today = new Date().toISOString().slice(0, 10);
    setStartDate(today);
    setEndDate(today);
    setTimeControl('Standard');
    setTimeControlDetails('90m + 30s/coup');
    setFormat('Swiss');
    setTotalRounds(7);
    setTotalPlayers(80);
    setFinalStanding(10);
    setStatus('completed');
    setIsPaused(false);
    setPausedNotes('');
    setPausedFields(['Rondes & Appariements']);
    setNormTarget('');
    setNotes('');
    setManualPerformance('');
    setManualEloDelta('');
    setDraftGames([]);
    setModalStep(1);
    setIsModalOpen(true);
  };

  const openEditModal = (t: Tournament) => {
    setEditingId(t.id);
    setName(t.name);
    setLocation(t.location);
    setFederation('FRA');
    setFideTournamentId('');
    setStartDate(t.startDate);
    setEndDate(t.endDate);
    setTimeControl(t.timeControl);
    setTimeControlDetails(t.timeControlDetails);
    setFormat(t.format);
    setTotalRounds(t.totalRounds);
    setTotalPlayers(t.totalPlayers || 60);
    setFinalStanding(t.finalRank || 1);
    const paused = Boolean(t.isPaused || t.status === 'paused');
    setStatus(t.status || 'completed');
    setIsPaused(paused);
    setPausedNotes(t.pausedNotes || '');
    setPausedFields(t.pausedFields || ['Rondes & Appariements']);
    setNormTarget(t.normTarget || '');
    setNotes(t.notes);
    setManualPerformance(
      t.manualPerformance !== undefined &&
        t.manualPerformance !== null &&
        Number(t.manualPerformance) > 0
        ? String(t.manualPerformance)
        : ''
    );
    setManualEloDelta(
      t.manualEloDelta !== undefined &&
        t.manualEloDelta !== null &&
        !Number.isNaN(Number(t.manualEloDelta))
        ? String(t.manualEloDelta)
        : ''
    );
    setDraftGames([]);
    setModalStep(1);
    setIsModalOpen(true);
  };

  const handleTogglePauseTournament = async (t: Tournament) => {
    const nextPaused = !(t.isPaused || t.status === 'paused');
    const nextStatus: TournamentStatus = nextPaused
      ? 'paused'
      : t.status === 'paused'
      ? 'upcoming'
      : t.status;
    await onSaveTournament(
      {
        name: t.name,
        location: t.location,
        startDate: t.startDate,
        endDate: t.endDate,
        timeControl: t.timeControl,
        timeControlDetails: t.timeControlDetails,
        format: t.format,
        totalRounds: t.totalRounds,
        totalPlayers: t.totalPlayers,
        finalRank: t.finalRank,
        startingElo: t.startingElo,
        status: nextStatus,
        isPaused: nextPaused,
        pausedNotes: nextPaused ? (t.pausedNotes || 'Tournoi et calendrier en pause') : '',
        pausedFields: nextPaused ? (t.pausedFields || ['Rondes & Appariements']) : [],
        normTarget: t.normTarget,
        notes: t.notes,
        manualPerformance: t.manualPerformance,
        manualEloDelta: t.manualEloDelta,
      },
      t.id
    );
  };

  const addDraftRound = () => {
    const nextRound = draftGames.length + 1;
    setDraftGames((prev) => [
      ...prev,
      {
        tempId: `draft-${Date.now()}-${nextRound}`,
        round: nextRound,
        datePlayed: startDate,
        playerColor: nextRound % 2 === 1 ? 'White' : 'Black',
        opponentId: '',
        opponentName: '',
        opponentNameUncertain: false,
        opponentFideId: '',
        opponentFfeId: '',
        opponentElo: 1600,
        opponentEloUnknown: false,
        opponentTitle: 'None',
        playerScore: 1,
        kFactor: 20,
        chessComUrl: '',
        pgn: '',
        notes: '',
      },
    ]);
  };

  const updateDraftRound = (
    tempId: string,
    patch: Partial<DraftRoundGame>
  ) => {
    setDraftGames((prev) =>
      prev.map((row) => (row.tempId === tempId ? { ...row, ...patch } : row))
    );
  };

  const removeDraftRound = (tempId: string) => {
    setDraftGames((prev) => prev.filter((r) => r.tempId !== tempId));
  };

  const handleSelectOpponentForDraft = (
    tempId: string,
    opponentId: string
  ) => {
    const found = opponents.find((o) => o.id === opponentId);
    if (!found) {
      updateDraftRound(tempId, { opponentId: '' });
      return;
    }
    const uncertain = Boolean(
      found.isNameUncertain || hasQuestionMarkName(found.name)
    );
    updateDraftRound(tempId, {
      opponentId: found.id,
      opponentName: formatPlayerNameLastFirst(found.name),
      opponentNameUncertain: uncertain,
      opponentFideId: found.fideId,
      opponentFfeId: found.ffeId,
      opponentElo: getOpponentEloForCadence(found, timeControl),
      opponentEloUnknown: isOpponentEloUnknownForCadence(found, timeControl),
      opponentTitle: found.title,
    });
  };

  const handleFideOrFfeLookupInDraft = (
    tempId: string,
    field: 'fideId' | 'ffeId',
    value: string
  ) => {
    const clean = value.trim();
    if (field === 'fideId') {
      updateDraftRound(tempId, { opponentFideId: clean });
      const match = opponents.find((o) => o.fideId && o.fideId === clean);
      if (match) {
        updateDraftRound(tempId, {
          opponentId: match.id,
          opponentName: formatPlayerNameLastFirst(match.name),
          opponentNameUncertain: Boolean(
            match.isNameUncertain || hasQuestionMarkName(match.name)
          ),
          opponentFfeId: match.ffeId,
          opponentElo: getOpponentEloForCadence(match, timeControl),
          opponentEloUnknown: isOpponentEloUnknownForCadence(match, timeControl),
          opponentTitle: match.title,
        });
      }
    } else {
      updateDraftRound(tempId, { opponentFfeId: clean.toUpperCase() });
      const match = opponents.find(
        (o) => o.ffeId && o.ffeId.toUpperCase() === clean.toUpperCase()
      );
      if (match) {
        updateDraftRound(tempId, {
          opponentId: match.id,
          opponentName: formatPlayerNameLastFirst(match.name),
          opponentNameUncertain: Boolean(
            match.isNameUncertain || hasQuestionMarkName(match.name)
          ),
          opponentFideId: match.fideId,
          opponentElo: getOpponentEloForCadence(match, timeControl),
          opponentEloUnknown: isOpponentEloUnknownForCadence(match, timeControl),
          opponentTitle: match.title,
        });
      }
    }
  };

  const handleExplicitSaveTournament = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (modalStep !== 4) return;
    if (!name.trim()) return;
    setIsSubmitting(true);

    try {
      const playerElo = getPlayerEloForCadence(timeControl);
      const validDrafts = draftGames.filter((d) => d.opponentName.trim());

      const initialGamesToSave: Omit<
        FideGame,
        'id' | 'ownerId' | 'tournamentId' | 'tournamentName'
      >[] = validDrafts.map((d) => {
        const eloChange =
          isFriendlyMode || d.opponentEloUnknown
            ? 0
            : calculateFideEloChange(
                playerElo,
                d.opponentElo,
                d.playerScore,
                d.kFactor
              );
        const result =
          d.playerScore === 1
            ? d.playerColor === 'White'
              ? '1-0'
              : '0-1'
            : d.playerScore === 0
            ? d.playerColor === 'White'
              ? '0-1'
              : '1-0'
            : '1/2-1/2';
        const uncertain =
          d.opponentNameUncertain || hasQuestionMarkName(d.opponentName);
        return {
          round: d.round,
          datePlayed: d.datePlayed || startDate,
          timeControl,
          playerColor: d.playerColor,
          playerElo,
          opponentId: d.opponentId || undefined,
          opponentName: formatPlayerNameLastFirst(d.opponentName),
          opponentNameUncertain: uncertain,
          opponentFideId: d.opponentFideId,
          opponentFfeId: d.opponentFfeId,
          opponentElo: d.opponentEloUnknown ? 0 : Number(d.opponentElo) || 1500,
          opponentEloUnknown: d.opponentEloUnknown,
          opponentTitle: d.opponentTitle,
          opponentFederation: 'FRA',
          result,
          playerScore: d.playerScore,
          termination: 'Agreement',
          kFactorUsed: d.kFactor,
          eloChange,
          ecoCode: 'C50',
          openingName: 'Ouverture',
          movesCount: 35,
          chessComUrl: d.chessComUrl.trim() || undefined,
          pgn: d.pgn.trim(),
          keyMomentNote: d.notes || '',
        };
      });

      const parsedManualPerf =
        manualPerformance.trim() !== '' &&
        Number.isFinite(Number(manualPerformance)) &&
        Number(manualPerformance) > 0
          ? Math.round(Number(manualPerformance))
          : undefined;
      const parsedManualDelta =
        !isFriendlyMode &&
        manualEloDelta.trim() !== '' &&
        Number.isFinite(Number(manualEloDelta))
          ? Math.round(Number(manualEloDelta) * 10) / 10
          : undefined;

      await onSaveTournament(
        {
          name: name.trim(),
          location: location.trim() || 'France',
          startDate,
          endDate,
          timeControl,
          timeControlDetails,
          format,
          totalRounds: Number(totalRounds) || Math.max(validDrafts.length, 1),
          totalPlayers: Number(totalPlayers) || 0,
          finalRank: Number(finalStanding) || 0,
          startingElo: playerElo,
          status: isPaused ? 'paused' : status,
          isPaused,
          pausedNotes: isPaused ? pausedNotes : '',
          pausedFields: isPaused ? pausedFields : [],
          normTarget: normTarget.trim(),
          notes,
          manualPerformance: parsedManualPerf,
          manualEloDelta: parsedManualDelta,
        },
        editingId,
        initialGamesToSave
      );

      setIsModalOpen(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  const inputClass =
    'w-full px-3 py-2 text-xs bg-[#07090C] border border-[#263040] rounded-lg text-[#F1F5F9] placeholder-[#64748B] focus:outline-none focus:border-[#E5A93C] transition-colors';

  return (
    <div className="space-y-6">
      {/* En-tête de la section */}
      <div className="flex items-center justify-between gap-4 border-b border-[#222A36] pb-4">
        <div>
          <h1 className="font-display text-2xl sm:text-[26px] font-semibold tracking-tight text-[#F1F5F9]">
            {isFriendlyMode
              ? 'Sessions & Tournois Amicaux'
              : 'Mes Tournois Officiels'}
          </h1>
          <p className="text-xs text-[#94A3B8] mt-1">
            {isFriendlyMode
              ? 'Regroupez vos soirées club ou tournois amicaux (sans impact Elo).'
              : 'Consultez vos tournois homologués, performances et rondes jouées.'}
          </p>
        </div>

        <IconButton
          variant="primary"
          size="lg"
          label={
            isFriendlyMode
              ? 'Créer une session amicale'
              : 'Enregistrer un nouveau tournoi'
          }
          onClick={openCreateModal}
        >
          <Plus className="w-5 h-5" />
        </IconButton>
      </div>

      {/* Filtres des tournois */}
      <div className="bg-[#12161E] border border-[#222A36] rounded-xl p-4 sm:p-5 space-y-3.5">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-5">
            <label className="block text-[11px] font-medium text-[#94A3B8] mb-1.5">
              Filtrer par tournoi
            </label>
            <select
              value={selectedTournamentFilterId}
              onChange={(e) => setSelectedTournamentFilterId(e.target.value)}
              className={`${inputClass} cursor-pointer`}
            >
              <option value="">
                Tous les tournois ({enrichedTournaments.length})
              </option>
              {enrichedTournaments.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.startDate} · {t.name} ({t.location}) ·{' '}
                  {t.timeControl === 'Standard' ? 'Classique' : t.timeControl}
                  {t.isPaused || t.status === 'paused' ? ' [En pause]' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4">
            <label className="block text-[11px] font-medium text-[#94A3B8] mb-1.5">
              Recherche libre
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Nom, ville, objectif..."
                className={`${inputClass} pl-8.5`}
              />
            </div>
          </div>

          <div className="md:col-span-3">
            <label className="block text-[11px] font-medium text-[#94A3B8] mb-1.5">
              Statut
            </label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className={`${inputClass} cursor-pointer`}
            >
              <option value="ALL">Tous les statuts</option>
              <option value="paused">
                En pause (
                {
                  enrichedTournaments.filter(
                    (t) => t.isPaused || t.status === 'paused'
                  ).length
                }
                )
              </option>
              <option value="upcoming">
                À venir (
                {
                  enrichedTournaments.filter(
                    (t) => t.status === 'upcoming' && !t.isPaused
                  ).length
                }
                )
              </option>
              <option value="ongoing">
                En cours (
                {
                  enrichedTournaments.filter((t) => t.status === 'ongoing')
                    .length
                }
                )
              </option>
              <option value="completed">
                Terminés (
                {
                  enrichedTournaments.filter(
                    (t) => t.status === 'completed' && !t.isPaused
                  ).length
                }
                )
              </option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#222A36] text-xs">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] font-semibold text-[#94A3B8] mr-1">
              Cadence :
            </span>
            {(['ALL', 'Standard', 'Rapid', 'Blitz'] as const).map((cad) => {
              const active = cadenceFilter === cad;
              return (
                <button
                  key={cad}
                  type="button"
                  onClick={() => setCadenceFilter(cad)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#E5A93C]/15 text-[#FCD34D] border-[#E5A93C]/40'
                      : 'bg-[#181D27] text-[#94A3B8] border-[#263040] hover:text-[#F1F5F9]'
                  }`}
                >
                  {cad === 'ALL'
                    ? 'Toutes'
                    : cad === 'Standard'
                    ? 'Classique'
                    : cad === 'Rapid'
                    ? 'Rapide'
                    : 'Blitz'}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))
              }
              className="px-2.5 py-1 rounded-lg text-[11px] font-mono text-[#94A3B8] bg-[#181D27] border border-[#263040] hover:text-[#F1F5F9] cursor-pointer"
            >
              Tri : {sortOrder === 'desc' ? 'Récents ↓' : 'Anciens ↑'}
            </button>

            {(selectedTournamentFilterId ||
              statusFilter !== 'ALL' ||
              cadenceFilter !== 'ALL' ||
              searchQuery) && (
              <IconButton
                variant="danger"
                size="xs"
                label="Réinitialiser tous les filtres"
                onClick={() => {
                  setSelectedTournamentFilterId('');
                  setStatusFilter('ALL');
                  setCadenceFilter('ALL');
                  setSearchQuery('');
                }}
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </IconButton>
            )}
          </div>
        </div>
      </div>

      {/* Tableau des tournois */}
      {filteredTournaments.length === 0 ? (
        <div className="bg-[#12161E] border border-[#222A36] rounded-xl p-12 text-center space-y-4">
          <Trophy className="w-8 h-8 text-[#E5A93C] mx-auto opacity-80" />
          <p className="text-sm font-semibold text-[#F1F5F9]">
            Aucun tournoi enregistré.
          </p>
          <div className="flex justify-center">
            <IconButton
              variant="primary"
              size="lg"
              label="Ajouter un tournoi"
              onClick={openCreateModal}
            >
              <Plus className="w-5 h-5" />
            </IconButton>
          </div>
        </div>
      ) : (
        <div className="bg-[#12161E] border border-[#222A36] rounded-xl overflow-hidden">
          {/* Vue Mobile : Cartes tactiles */}
          <div className="md:hidden divide-y divide-[#222A36]">
            {filteredTournaments.map((t) => {
              const paused = Boolean(t.isPaused || t.status === 'paused');
              return (
                <div
                  key={t.id}
                  onClick={() => setInspectedTournamentId(t.id)}
                  className="p-4 space-y-3 active:bg-[#181D27] transition-colors cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-[#F1F5F9] flex items-center gap-2 flex-wrap">
                        <span className="truncate">{t.name}</span>
                        {paused && (
                          <span className="text-[10px] font-mono text-[#E5A93C]">
                            [Pause]
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#94A3B8] mt-0.5 font-mono truncate">
                        {t.location} · {t.startDate} → {t.endDate}
                        {!isFriendlyMode && (
                          <span className="text-[#E5A93C]">
                            {' '}
                            · FIDE{' '}
                            {formatPeriodLabel(
                              getFidePublicationPeriodFromDate(
                                t.endDate || t.startDate
                              )
                            )}
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-lg bg-[#181D27] border border-[#263040] text-[10px] font-mono font-bold text-[#CBD5E1] shrink-0">
                      {t.timeControl === 'Standard'
                        ? 'Classique'
                        : t.timeControl === 'Rapid'
                        ? 'Rapide'
                        : 'Blitz'}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 divide-x divide-[#222A36] bg-[#0D1015] border border-[#222A36] rounded-xl text-xs font-mono tabular-nums overflow-hidden">
                    <div className="p-2.5">
                      <div className="text-[10px] font-sans text-[#64748B]">Score</div>
                      <div className="font-bold text-[#F1F5F9] mt-0.5">
                        {t.effectiveScore}/{t.games.length || t.totalRounds}
                      </div>
                    </div>
                    <div className="p-2.5">
                      <div className="text-[10px] font-sans text-[#64748B]">
                        Perf{t.hasManualPerf ? ' · saisie' : ''}
                      </div>
                      <div className="font-bold text-[#E5A93C] mt-0.5">
                        {t.effectivePerf || '—'}
                      </div>
                    </div>
                    {!isFriendlyMode ? (
                      <div className="p-2.5">
                        <div className="text-[10px] font-sans text-[#64748B]">
                          Elo{t.hasManualEloDelta ? ' · saisi' : ''}
                        </div>
                        <div
                          className={`font-bold mt-0.5 ${
                            t.effectiveEloDelta >= 0
                              ? 'text-emerald-400'
                              : 'text-rose-400'
                          }`}
                        >
                          {t.effectiveEloDelta >= 0
                            ? `+${t.effectiveEloDelta.toFixed(1)}`
                            : t.effectiveEloDelta.toFixed(1)}
                        </div>
                      </div>
                    ) : (
                      <div className="p-2.5">
                        <div className="text-[10px] font-sans text-[#64748B]">Place</div>
                        <div className="font-bold text-[#E5A93C] mt-0.5">
                          {t.finalRank ? `${t.finalRank}e` : '—'}
                        </div>
                      </div>
                    )}
                  </div>

                  <div
                    className="flex items-center justify-between gap-2 pt-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="text-[11px] font-mono text-[#64748B]">
                      {t.finalRank
                        ? `Rang ${t.finalRank}e / ${t.totalPlayers || '?'}`
                        : `${t.games.length} ronde(s)`}
                    </div>
                    <div className="inline-flex items-center gap-1.5">
                      <IconButton
                        variant="surface"
                        size="sm"
                        label={`Détails et rondes (${t.games.length})`}
                        badge={t.games.length}
                        onClick={() => setInspectedTournamentId(t.id)}
                      >
                        <Info className="w-3.5 h-3.5" />
                      </IconButton>
                      <IconButton
                        variant={paused ? 'gold' : 'ghost'}
                        size="sm"
                        label={paused ? 'Reprendre' : 'Mettre en pause'}
                        onClick={() => handleTogglePauseTournament(t)}
                      >
                        {paused ? (
                          <Play className="w-3.5 h-3.5" />
                        ) : (
                          <Pause className="w-3.5 h-3.5" />
                        )}
                      </IconButton>
                      <IconButton
                        variant="ghost"
                        size="sm"
                        label="Modifier ce tournoi"
                        onClick={() => openEditModal(t)}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </IconButton>
                      <IconButton
                        variant="danger"
                        size="sm"
                        label="Supprimer ce tournoi"
                        onClick={() => setTournamentToDelete(t)}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </IconButton>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Vue Desktop : Tableau complet */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="ind-panel-header text-[11px] font-semibold text-[#94A3B8]">
                  <th className="py-3 px-4">Tournoi & Lieu</th>
                  <th className="py-3 px-4">Cadence</th>
                  <th className="py-3 px-4 text-center">Score</th>
                  <th className="py-3 px-4 text-center">Classement</th>
                  <th className="py-3 px-4 text-right">Perf.</th>
                  {!isFriendlyMode && (
                    <th className="py-3 px-4 text-right">Elo Gagné</th>
                  )}
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#222A36] text-xs">
                {filteredTournaments.map((t) => {
                  const paused = Boolean(t.isPaused || t.status === 'paused');
                  return (
                    <tr
                      key={t.id}
                      onClick={() => setInspectedTournamentId(t.id)}
                      className="hover:bg-[#181D27] transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-[#F1F5F9] flex items-center gap-2">
                          <span>{t.name}</span>
                          {paused && (
                            <span className="text-[10px] font-mono text-[#E5A93C]">
                              [Pause]
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#94A3B8] mt-0.5 font-mono">
                          {t.location} · {t.startDate} → {t.endDate}
                          {!isFriendlyMode && (
                            <span className="text-[#E5A93C]">
                              {' '}
                              · Liste FIDE :{' '}
                              {formatPeriodLabel(
                                getFidePublicationPeriodFromDate(
                                  t.endDate || t.startDate
                                )
                              )}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-[#CBD5E1]">
                          {t.timeControl === 'Standard'
                            ? 'Classique'
                            : t.timeControl === 'Rapid'
                            ? 'Rapide'
                            : 'Blitz'}
                        </div>
                        <div className="text-[11px] text-[#64748B] font-mono mt-0.5">
                          {t.timeControlDetails}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-center font-mono">
                        <div className="font-bold text-[#F1F5F9]">
                          {t.effectiveScore} / {t.games.length || t.totalRounds}
                        </div>
                        <div className="text-[11px] text-[#64748B]">
                          +{t.wins} ={t.draws} -{t.losses}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-center font-mono font-bold text-[#E5A93C]">
                        {t.finalRank
                          ? `${t.finalRank}e / ${t.totalPlayers || '?'}`
                          : '—'}
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono font-bold text-[#F1F5F9]">
                        <div>{t.effectivePerf || '—'}</div>
                        {t.hasManualPerf && (
                          <div className="text-[10px] font-sans font-normal text-[#E5A93C]">
                            saisie
                          </div>
                        )}
                      </td>

                      {!isFriendlyMode && (
                        <td className="py-3.5 px-4 text-right font-mono font-bold">
                          <div
                            className={
                              t.effectiveEloDelta >= 0
                                ? 'text-emerald-400'
                                : 'text-rose-400'
                            }
                          >
                            {t.effectiveEloDelta >= 0
                              ? `+${t.effectiveEloDelta.toFixed(1)}`
                              : t.effectiveEloDelta.toFixed(1)}
                          </div>
                          {t.hasManualEloDelta && (
                            <div className="text-[10px] font-sans font-normal text-[#E5A93C]">
                              saisi
                            </div>
                          )}
                        </td>
                      )}

                      <td
                        className="py-3.5 px-4 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          <IconButton
                            variant="surface"
                            size="sm"
                            label={`Détails et rondes (${t.games.length})`}
                            badge={t.games.length}
                            onClick={() => setInspectedTournamentId(t.id)}
                          >
                            <Info className="w-3.5 h-3.5" />
                          </IconButton>
                          <IconButton
                            variant={paused ? 'gold' : 'ghost'}
                            size="sm"
                            label={
                              paused
                                ? 'Reprendre ce tournoi'
                                : 'Mettre ce tournoi en pause'
                            }
                            onClick={() => handleTogglePauseTournament(t)}
                          >
                            {paused ? (
                              <Play className="w-3.5 h-3.5" />
                            ) : (
                              <Pause className="w-3.5 h-3.5" />
                            )}
                          </IconButton>
                          <IconButton
                            variant="ghost"
                            size="sm"
                            label="Modifier ce tournoi"
                            onClick={() => openEditModal(t)}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </IconButton>
                          <IconButton
                            variant="danger"
                            size="sm"
                            label="Supprimer ce tournoi"
                            onClick={() => setTournamentToDelete(t)}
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
        </div>
      )}

      {/* MODALE COMPLÈTE D'INFORMATION SUR LE TOURNOI & SES PARTIES */}
      {inspectedTournament && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-xs p-0 sm:p-4 overflow-y-auto">
          <div className="bg-[#12161E] border border-[#263040] rounded-t-3xl sm:rounded-xl max-w-5xl w-full p-4 sm:p-6 space-y-5 sm:space-y-6 max-h-[92dvh] overflow-y-auto shadow-2xl">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#222A36] pb-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-mono text-[#94A3B8]">
                  <span className="font-bold text-emerald-400">
                    {inspectedTournament.timeControl === 'Standard'
                      ? 'Classique'
                      : inspectedTournament.timeControl === 'Rapid'
                      ? 'Rapide'
                      : 'Blitz'}
                  </span>
                  <span className="text-[#475569]">·</span>
                  <span>
                    {inspectedTournament.timeControlDetails} ·{' '}
                    {inspectedTournament.format}
                  </span>
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#F1F5F9] mt-1">
                  {inspectedTournament.name}
                </h2>
                <p className="text-xs text-[#94A3B8] mt-0.5">
                  {inspectedTournament.location} · Du{' '}
                  {inspectedTournament.startDate} au{' '}
                  {inspectedTournament.endDate}
                  {!isFriendlyMode && (
                    <span className="text-[#E5A93C] font-mono">
                      {' '}
                      · Liste FIDE :{' '}
                      {formatPeriodLabel(
                        getFidePublicationPeriodFromDate(
                          inspectedTournament.endDate ||
                            inspectedTournament.startDate
                        )
                      )}
                    </span>
                  )}
                  {inspectedTournament.normTarget &&
                    ` · Objectif : ${inspectedTournament.normTarget}`}
                </p>
              </div>

              <div className="flex items-center gap-1.5">
                <IconButton
                  variant="primary"
                  size="md"
                  label="Ajouter une ronde (Saisie intelligente & PGN)"
                  onClick={() => setSmartRoundTournament(inspectedTournament)}
                >
                  <Plus className="w-4 h-4" />
                </IconButton>
                <IconButton
                  variant="surface"
                  size="md"
                  label="Modifier ce tournoi"
                  onClick={() => openEditModal(inspectedTournament)}
                >
                  <Edit3 className="w-4 h-4" />
                </IconButton>
                <IconButton
                  variant="danger"
                  size="md"
                  label="Supprimer ce tournoi"
                  onClick={() => setTournamentToDelete(inspectedTournament)}
                >
                  <Trash2 className="w-4 h-4" />
                </IconButton>
                <IconButton
                  variant="ghost"
                  size="md"
                  label="Fermer"
                  onClick={() => setInspectedTournamentId(null)}
                >
                  <X className="w-5 h-5" />
                </IconButton>
              </div>
            </div>

            {/* Bandeau KPI du tournoi sans cartes imbriquées */}
            <div
              className={`grid grid-cols-2 ${
                isFriendlyMode ? 'sm:grid-cols-3' : 'sm:grid-cols-4'
              } divide-y sm:divide-y-0 sm:divide-x divide-[#222A36] bg-[#0D1015] border border-[#222A36] rounded-xl overflow-hidden font-mono`}
            >
              <div className="p-3.5 sm:p-4">
                <div className="text-[11px] font-sans font-medium text-[#94A3B8]">
                  Score Final
                </div>
                <div className="text-xl font-bold text-[#F1F5F9] mt-1">
                  {inspectedTournament.effectiveScore} /{' '}
                  {inspectedTournament.games.length ||
                    inspectedTournament.totalRounds}
                </div>
                <div className="text-xs text-[#64748B] mt-0.5">
                  +{inspectedTournament.wins}V · ={inspectedTournament.draws}N · -
                  {inspectedTournament.losses}D
                </div>
              </div>

              <div className="p-3.5 sm:p-4">
                <div className="text-[11px] font-sans font-medium text-[#94A3B8]">
                  Classement Final
                </div>
                <div className="text-xl font-bold text-[#E5A93C] mt-1">
                  {inspectedTournament.finalRank
                    ? `${inspectedTournament.finalRank}e`
                    : '—'}
                </div>
                <div className="text-xs font-sans text-[#64748B] mt-0.5">
                  sur {inspectedTournament.totalPlayers || '?'} joueurs
                </div>
              </div>

              <div className="p-3.5 sm:p-4">
                <div className="text-[11px] font-sans font-medium text-[#94A3B8]">
                  Performance
                </div>
                <div className="text-xl font-bold text-[#F1F5F9] mt-1">
                  {inspectedTournament.effectivePerf || '—'}
                </div>
                <div className="text-xs font-sans text-[#64748B] mt-0.5">
                  {inspectedTournament.hasManualPerf
                    ? 'Saisie manuellement'
                    : 'Calculée sur les rondes'}
                </div>
              </div>

              {!isFriendlyMode && (
                <div className="p-3.5 sm:p-4">
                  <div className="text-[11px] font-sans font-medium text-[#94A3B8]">
                    Bilan Elo
                  </div>
                  <div
                    className={`text-xl font-bold mt-1 ${
                      inspectedTournament.effectiveEloDelta >= 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {inspectedTournament.effectiveEloDelta >= 0
                      ? `+${inspectedTournament.effectiveEloDelta.toFixed(1)}`
                      : inspectedTournament.effectiveEloDelta.toFixed(1)}
                  </div>
                  <div className="text-xs font-sans text-[#64748B] mt-0.5">
                    {inspectedTournament.hasManualEloDelta
                      ? 'Saisi manuellement'
                      : 'Points gagnés / perdus'}
                  </div>
                </div>
              )}
            </div>

            {inspectedTournament.notes && (
              <div className="p-3.5 bg-[#0D1015] border border-[#222A36] rounded-xl text-xs text-[#CBD5E1]">
                <strong className="text-[#F1F5F9]">Notes :</strong>{' '}
                {inspectedTournament.notes}
              </div>
            )}

            {/* Ajout rapide désormais géré par SmartGameEntryModal */}

            {/* Liste des rondes du tournoi */}
            <div className="space-y-3">
              <h3 className="text-xs font-semibold text-[#94A3B8]">
                Rondes jouées ({inspectedTournament.games.length})
              </h3>

              {inspectedTournament.games.length === 0 ? (
                <div className="p-8 bg-[#0D1015] border border-[#222A36] rounded-xl text-center text-xs text-[#64748B]">
                  Aucune ronde détaillée pour ce tournoi.
                </div>
              ) : (
                <>
                  {/* Rondes Mobile */}
                  <div className="md:hidden divide-y divide-[#222A36] border border-[#222A36] rounded-xl bg-[#0D1015] overflow-hidden">
                    {inspectedTournament.games.map((g) => {
                      const matchedOpponent = opponents.find(
                        (o) =>
                          (g.opponentId && o.id === g.opponentId) ||
                          (g.opponentFideId && o.fideId === g.opponentFideId) ||
                          formatPlayerNameLastFirst(o.name).toLowerCase() ===
                            formatPlayerNameLastFirst(g.opponentName).toLowerCase()
                      );
                      const uncertain = Boolean(
                        g.opponentNameUncertain ||
                          matchedOpponent?.isNameUncertain ||
                          hasQuestionMarkName(g.opponentName)
                      );
                      const eloUnknown = Boolean(g.opponentEloUnknown);
                      return (
                        <div
                          key={g.id}
                          className="p-3.5 space-y-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-mono font-bold text-[#94A3B8]">
                                R{g.round}
                              </span>
                              <FederationFlag
                                code={
                                  matchedOpponent?.federation ||
                                  g.opponentFederation ||
                                  'FRA'
                                }
                                size="xs"
                              />
                              <span className="font-semibold text-[#F1F5F9] truncate">
                                {formatPlayerNameLastFirst(g.opponentName)}
                                {uncertain ? ' (?)' : ''}
                              </span>
                            </div>
                            <span className="font-mono font-bold text-[#F1F5F9] shrink-0">
                              {eloUnknown ? '?' : g.opponentElo}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 font-mono">
                              <span className="text-[#94A3B8]">
                                {g.playerColor === 'White' ? 'Blancs' : 'Noirs'}
                              </span>
                              <span
                                className={`font-bold ${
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
                              {!isFriendlyMode && (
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
                            </div>
                            <div className="inline-flex items-center gap-1">
                              <IconButton
                                variant="surface"
                                size="xs"
                                label="Voir PGN & Détails"
                                onClick={() => {
                                  setInspectedTournamentId(null);
                                  onOpenGameInViewer(g);
                                }}
                              >
                                <FileText className="w-3.5 h-3.5" />
                              </IconButton>
                              <IconButton
                                variant="danger"
                                size="xs"
                                label="Supprimer cette partie"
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

                  {/* Rondes Desktop */}
                  <div className="hidden md:block overflow-x-auto border border-[#222A36] rounded-xl bg-[#0D1015]">
                    <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="ind-panel-header text-[11px] font-semibold text-[#94A3B8]">
                        <th className="py-2.5 px-4">Ronde</th>
                        <th className="py-2.5 px-4">Adversaire</th>
                        <th className="py-2.5 px-4 text-right">Son Elo</th>
                        <th className="py-2.5 px-4">Couleur</th>
                        <th className="py-2.5 px-4 text-center">Résultat</th>
                        {!isFriendlyMode && (
                          <th className="py-2.5 px-4 text-right">Elo</th>
                        )}
                        <th className="py-2.5 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#222A36] text-xs">
                      {inspectedTournament.games.map((g) => {
                        const matchedOpponent = opponents.find(
                          (o) =>
                            (g.opponentId && o.id === g.opponentId) ||
                            (g.opponentFideId &&
                              o.fideId === g.opponentFideId) ||
                            formatPlayerNameLastFirst(o.name).toLowerCase() ===
                              formatPlayerNameLastFirst(
                                g.opponentName
                              ).toLowerCase()
                        );
                        const uncertain = Boolean(
                          g.opponentNameUncertain ||
                            matchedOpponent?.isNameUncertain ||
                            hasQuestionMarkName(g.opponentName)
                        );
                        const eloUnknown = Boolean(g.opponentEloUnknown);

                        return (
                          <tr key={g.id} className="hover:bg-[#181D27]">
                            <td className="py-2.5 px-4 font-mono font-bold text-[#F1F5F9]">
                              R{g.round}
                            </td>
                            <td className="py-2.5 px-4">
                              <button
                                type="button"
                                onClick={() => {
                                  if (matchedOpponent) {
                                    setInspectedTournamentId(null);
                                    onSelectOpponentProfile(matchedOpponent.id);
                                  }
                                }}
                                className="font-semibold text-[#F1F5F9] hover:text-[#E5A93C] text-left flex items-center gap-2 cursor-pointer"
                              >
                                <FederationFlag
                                  code={
                                    matchedOpponent?.federation ||
                                    g.opponentFederation ||
                                    'FRA'
                                  }
                                  size="xs"
                                />
                                {g.opponentTitle !== 'None' && (
                                  <span className="text-[10px] font-mono font-bold text-[#E5A93C]">
                                    {g.opponentTitle}
                                  </span>
                                )}
                                <span>
                                  {formatPlayerNameLastFirst(g.opponentName)}
                                </span>
                                {uncertain && (
                                  <span className="text-[10px] font-mono font-bold text-[#E5A93C]">
                                    (?)
                                  </span>
                                )}
                              </button>
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono font-bold text-[#F1F5F9]">
                              {eloUnknown ? (
                                <span className="text-[#E5A93C]">?</span>
                              ) : (
                                g.opponentElo
                              )}
                            </td>
                            <td className="py-2.5 px-4 text-[#CBD5E1]">
                              {g.playerColor === 'White' ? 'Blancs' : 'Noirs'}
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
                                  ? '1 · Victoire'
                                  : g.playerScore === 0.5
                                  ? '½ · Nulle'
                                  : '0 · Défaite'}
                              </span>
                            </td>
                            {!isFriendlyMode && (
                              <td className="py-2.5 px-4 text-right font-mono font-bold">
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
                            )}
                            <td className="py-2.5 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <IconButton
                                  variant="surface"
                                  size="xs"
                                  label="Voir PGN & Détails"
                                  onClick={() => {
                                    setInspectedTournamentId(null);
                                    onOpenGameInViewer(g);
                                  }}
                                >
                                  <FileText className="w-3.5 h-3.5" />
                                </IconButton>
                                {g.chessComUrl && (
                                  <a
                                    href={g.chessComUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    aria-label="Analyser sur Chess.com"
                                    data-tooltip="Analyser sur Chess.com"
                                    className="w-7 h-7 rounded-lg bg-[#181D27] border border-[#263040] text-[#94A3B8] hover:text-white inline-flex items-center justify-center"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </a>
                                )}
                                <IconButton
                                  variant="danger"
                                  size="xs"
                                  label="Supprimer cette partie"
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
          </div>
        </div>
      )}

      {/* Modal Créer / Modifier un Tournoi */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-xs p-0 sm:p-4 overflow-y-auto">
          <div className="bg-[#12161E] border border-[#263040] rounded-t-3xl sm:rounded-xl max-w-4xl w-full p-4 sm:p-6 space-y-5 sm:my-8 max-h-[92dvh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#222A36] pb-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#F1F5F9]">
                  {editingId
                    ? 'Modifier les informations du tournoi'
                    : isFriendlyMode
                    ? 'Créer une session ou un tournoi amical'
                    : 'Enregistrer un nouveau tournoi'}
                </h2>
                <p className="text-xs text-[#94A3B8] mt-0.5">
                  Assistant en 4 étapes · Validation manuelle finale
                </p>
              </div>
              <IconButton
                variant="ghost"
                size="sm"
                label="Fermer"
                onClick={() => setIsModalOpen(false)}
              >
                <X className="w-4 h-4" />
              </IconButton>
            </div>

            {/* Stepper à 4 étapes */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { step: 1, title: 'Cadre & Cadence' },
                { step: 2, title: 'Statut & Pause' },
                { step: 3, title: `Rondes (${draftGames.length})` },
                { step: 4, title: 'Vérification' },
              ].map((s) => (
                <button
                  key={s.step}
                  type="button"
                  onClick={() => setModalStep(s.step as 1 | 2 | 3 | 4)}
                  className={`py-2 px-3 rounded-xl text-left border transition-all cursor-pointer ${
                    modalStep === s.step
                      ? 'bg-[#E5A93C]/15 text-[#FCD34D] border-[#E5A93C]/45'
                      : modalStep > s.step
                      ? 'bg-[#181D27] text-[#CBD5E1] border-[#263040]'
                      : 'bg-[#0D1015] text-[#64748B] border-[#222A36]'
                  }`}
                >
                  <div className="text-[10px] font-mono font-semibold opacity-80">
                    Étape {s.step}
                  </div>
                  <div className="text-xs font-semibold truncate">{s.title}</div>
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                }
              }}
              className="space-y-6 text-xs"
            >
              {/* ÉTAPE 1 : INFOS GÉNÉRALES & CADENCE */}
              {modalStep === 1 && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-[#94A3B8] mb-1">
                        Nom du tournoi / de la session *
                      </label>
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Ex: Open International de parties classiques"
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-[#94A3B8] mb-1">
                        Lieu / Ville *
                      </label>
                      <input
                        type="text"
                        required
                        value={location}
                        onChange={(e) => setLocation(e.target.value)}
                        placeholder="Ex: Paris, FRA"
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-[#94A3B8] mb-1">
                        Cadence de jeu *
                      </label>
                      <select
                        value={timeControl}
                        onChange={(e) => {
                          const tc = e.target.value as TimeControlCategory;
                          setTimeControl(tc);
                          if (tc === 'Standard') setTimeControlDetails('90m + 30s/coup');
                          if (tc === 'Rapid') setTimeControlDetails('15m + 5s/coup');
                          if (tc === 'Blitz') setTimeControlDetails('3m + 2s/coup');
                        }}
                        className={inputClass}
                      >
                        <option value="Standard">Classique (Standard)</option>
                        <option value="Rapid">Rapide</option>
                        <option value="Blitz">Blitz</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-semibold text-[#94A3B8] mb-1">
                        Précision de cadence
                      </label>
                      <input
                        type="text"
                        value={timeControlDetails}
                        onChange={(e) => setTimeControlDetails(e.target.value)}
                        placeholder="90m + 30s/coup"
                        className={`${inputClass} font-mono`}
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-[#94A3B8] mb-1">
                        Format
                      </label>
                      <select
                        value={format}
                        onChange={(e) =>
                          setFormat(e.target.value as TournamentFormat)
                        }
                        className={inputClass}
                      >
                        <option value="Swiss">Système Suisse</option>
                        <option value="Round Robin">Toutes rondes</option>
                        <option value="Team">Interclubs / Par équipes</option>
                        <option value="Knockout">Élimination directe</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-semibold text-[#94A3B8] mb-1">
                        Date de début
                      </label>
                      <input
                        type="date"
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className={`${inputClass} font-mono`}
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-[#94A3B8] mb-1">
                        Date de fin
                      </label>
                      <input
                        type="date"
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        className={`${inputClass} font-mono`}
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-[#94A3B8] mb-1">
                        Nombre de rondes prévues
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={totalRounds}
                        onChange={(e) => setTotalRounds(Number(e.target.value))}
                        className={`${inputClass} font-mono`}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* ÉTAPE 2 : STATUT, GESTION DE LA PAUSE & OBJECTIFS */}
              {modalStep === 2 && (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block font-semibold text-[#94A3B8] mb-1">
                        Statut général du tournoi
                      </label>
                      <select
                        value={status}
                        onChange={(e) => {
                          const nextSt = e.target.value as TournamentStatus;
                          setStatus(nextSt);
                          if (nextSt === 'paused') {
                            setIsPaused(true);
                          } else if (
                            nextSt === 'ongoing' ||
                            nextSt === 'completed'
                          ) {
                            setIsPaused(false);
                          }
                        }}
                        className={inputClass}
                      >
                        <option value="upcoming">À venir (non débuté)</option>
                        <option value="paused">En pause</option>
                        <option value="ongoing">En cours</option>
                        <option value="completed">Terminé</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-semibold text-[#94A3B8] mb-1">
                        Participants estimés
                      </label>
                      <input
                        type="number"
                        min={2}
                        value={totalPlayers}
                        onChange={(e) =>
                          setTotalPlayers(Number(e.target.value))
                        }
                        className={`${inputClass} font-mono`}
                      />
                    </div>
                  </div>

                  {/* Bloc spécial Pause */}
                  <div
                    className={`p-4 rounded-xl border transition-all ${
                      isPaused || status === 'paused'
                        ? 'bg-[#E5A93C]/10 border-[#E5A93C]/40 text-[#F1F5F9]'
                        : 'bg-[#181D27] border-[#222A36] text-[#CBD5E1]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3 mb-2">
                      <div className="flex items-center gap-2">
                        <Pause className="w-4 h-4 text-[#E5A93C]" />
                        <span className="font-semibold text-xs text-[#F1F5F9]">
                          Mise en Pause (Standby)
                        </span>
                      </div>
                      <label className="inline-flex items-center gap-2 font-semibold cursor-pointer text-xs">
                        <input
                          type="checkbox"
                          checked={isPaused}
                          onChange={(e) => {
                            const val = e.target.checked;
                            setIsPaused(val);
                            if (val && status !== 'paused') {
                              setStatus('paused');
                            } else if (!val && status === 'paused') {
                              setStatus('upcoming');
                            }
                          }}
                        />
                        <span>
                          {isPaused ? 'Pause active' : 'Activer la pause'}
                        </span>
                      </label>
                    </div>

                    {isPaused && (
                      <div className="space-y-3 pt-3 border-t border-[#E5A93C]/25">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {[
                            'Rondes & Appariements officiels',
                            'Horaires et salle de jeu',
                            'Grille de départ / Elo des inscrits',
                            'Confirmation de participation',
                          ].map((field) => {
                            const checked = pausedFields.includes(field);
                            return (
                              <label
                                key={field}
                                className={`flex items-center gap-2 p-2.5 rounded-lg border text-xs cursor-pointer ${
                                  checked
                                    ? 'bg-[#E5A93C]/15 border-[#E5A93C]/50 text-[#F1F5F9]'
                                    : 'bg-[#07090C] border-[#222A36] text-[#94A3B8]'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setPausedFields([...pausedFields, field]);
                                    } else {
                                      setPausedFields(
                                        pausedFields.filter((f) => f !== field)
                                      );
                                    }
                                  }}
                                />
                                <span>{field}</span>
                              </label>
                            );
                          })}
                        </div>

                        <input
                          type="text"
                          value={pausedNotes}
                          onChange={(e) => setPausedNotes(e.target.value)}
                          placeholder="Motif de la mise en pause..."
                          className={`${inputClass} bg-[#07090C]`}
                        />
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block font-semibold text-[#94A3B8] mb-1">
                        Objectif du tournoi
                      </label>
                      <input
                        type="text"
                        value={normTarget}
                        onChange={(e) => setNormTarget(e.target.value)}
                        placeholder="Ex: Viser 5/7 ou Top 10"
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-[#94A3B8] mb-1">
                        Classement final (Place)
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={finalStanding}
                        onChange={(e) =>
                          setFinalStanding(Number(e.target.value))
                        }
                        className={`${inputClass} font-mono`}
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-[#94A3B8] mb-1">
                        Notes et préparation
                      </label>
                      <input
                        type="text"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Ex: Préparation sur la Caro-Kann..."
                        className={inputClass}
                      />
                    </div>
                  </div>

                  {/* Bloc saisie manuelle de la Performance et de l'Elo gagné */}
                  <div className="p-4 rounded-xl bg-[#181D27] border border-[#222A36] space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-[#F1F5F9]">
                          Performance & Bilan Elo (saisie manuelle optionnelle)
                        </div>
                        <p className="text-[11px] text-[#94A3B8] mt-0.5">
                          Laissez vide pour calculer automatiquement à partir des rondes enregistrées.
                        </p>
                      </div>
                    </div>

                    <div
                      className={`grid grid-cols-1 ${
                        isFriendlyMode ? '' : 'sm:grid-cols-2'
                      } gap-4`}
                    >
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="font-semibold text-[#94A3B8]">
                            Performance réalisée (Elo)
                          </label>
                          {manualPerformance.trim() !== '' && (
                            <button
                              type="button"
                              onClick={() => setManualPerformance('')}
                              className="text-[11px] text-[#E5A93C] hover:underline cursor-pointer"
                            >
                              Auto
                            </button>
                          )}
                        </div>
                        <input
                          type="number"
                          min={400}
                          max={3800}
                          step={1}
                          value={manualPerformance}
                          onChange={(e) => setManualPerformance(e.target.value)}
                          placeholder="Auto (ex: 1842)"
                          className={`${inputClass} bg-[#07090C] font-mono`}
                        />
                      </div>

                      {!isFriendlyMode && (
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="font-semibold text-[#94A3B8]">
                              Elo gagné / perdu (pts)
                            </label>
                            {manualEloDelta.trim() !== '' && (
                              <button
                                type="button"
                                onClick={() => setManualEloDelta('')}
                                className="text-[11px] text-[#E5A93C] hover:underline cursor-pointer"
                              >
                                Auto
                              </button>
                            )}
                          </div>
                          <input
                            type="number"
                            min={-500}
                            max={500}
                            step="0.1"
                            value={manualEloDelta}
                            onChange={(e) => setManualEloDelta(e.target.value)}
                            placeholder="Auto (ex: +18.4 ou -12.5)"
                            className={`${inputClass} bg-[#07090C] font-mono`}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* ÉTAPE 3 : RONDES & PARTIES DU TOURNOI */}
              {modalStep === 3 && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2 p-3.5 bg-[#181D27] border border-[#222A36] rounded-xl">
                    <div>
                      <h3 className="text-xs font-semibold text-[#F1F5F9]">
                        {editingId
                          ? 'Rondes du tournoi'
                          : `Rondes à enregistrer (${draftGames.length})`}
                      </h3>
                      <p className="text-xs text-[#94A3B8]">
                        {editingId
                          ? 'Modifiables depuis la fiche détaillée du tournoi.'
                          : 'Ajoutez vos parties avec le résultat (1 Victoire, 2 Nulle, 3 Défaite).'}
                      </p>
                    </div>

                    {!editingId && (
                      <IconButton
                        variant="primary"
                        size="md"
                        label="Ajouter une ronde"
                        onClick={addDraftRound}
                      >
                        <Plus className="w-4 h-4" />
                      </IconButton>
                    )}
                  </div>

                  {editingId ? (
                    <div className="p-6 bg-[#181D27] border border-[#222A36] rounded-xl text-center space-y-2">
                      <p className="text-xs font-semibold text-[#F1F5F9]">
                        Tournoi en cours de modification
                      </p>
                      <p className="text-xs text-[#94A3B8]">
                        Passez à l'étape 4 pour vérifier puis sauvegarder vos modifications.
                      </p>
                    </div>
                  ) : draftGames.length === 0 ? (
                    <div className="p-8 bg-[#181D27]/50 border border-dashed border-[#263040] rounded-xl text-center space-y-3">
                      <p className="text-xs font-semibold text-[#CBD5E1]">
                        Aucune ronde ajoutée pour l'instant.
                      </p>
                      <div className="flex justify-center">
                        <IconButton
                          variant="surface"
                          size="lg"
                          label="Ajouter la 1re ronde"
                          onClick={addDraftRound}
                        >
                          <Plus className="w-5 h-5" />
                        </IconButton>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {draftGames.map((dg) => (
                        <div
                          key={dg.tempId}
                          className="p-4 bg-[#181D27] border border-[#222A36] rounded-xl space-y-3"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono font-bold text-[#F1F5F9]">
                              Ronde #{dg.round}
                            </span>
                            <IconButton
                              variant="danger"
                              size="xs"
                              label="Retirer cette ronde"
                              onClick={() => removeDraftRound(dg.tempId)}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </IconButton>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                            <div className="lg:col-span-2">
                              <label className="block text-[11px] font-semibold text-[#94A3B8] mb-1 flex items-center gap-1">
                                <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
                                Adversaire connu (A-Z)
                              </label>
                              <select
                                value={dg.opponentId}
                                onChange={(e) =>
                                  handleSelectOpponentForDraft(
                                    dg.tempId,
                                    e.target.value
                                  )
                                }
                                className={`${inputClass} bg-[#07090C]`}
                              >
                                <option value="">-- Nouveau joueur --</option>
                                {sortedOpponents.map((opp) => (
                                  <option key={opp.id} value={opp.id}>
                                    {formatPlayerNameDisplay(
                                      opp.name,
                                      opp.isNameUncertain
                                    )}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="lg:col-span-2">
                              <div className="flex items-center justify-between mb-1">
                                <label className="text-[11px] font-semibold text-[#94A3B8]">
                                  NOM, Prénom *
                                </label>
                                <label className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#E5A93C] cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={dg.opponentNameUncertain}
                                    onChange={(e) =>
                                      updateDraftRound(dg.tempId, {
                                        opponentNameUncertain: e.target.checked,
                                      })
                                    }
                                  />
                                  Incertain (?)
                                </label>
                              </div>
                              <input
                                type="text"
                                value={dg.opponentName}
                                onChange={(e) =>
                                  updateDraftRound(dg.tempId, {
                                    opponentName: e.target.value,
                                  })
                                }
                                placeholder="NOM, Prénom"
                                className={`${inputClass} bg-[#07090C]`}
                              />
                            </div>

                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <label className="text-[11px] font-semibold text-[#94A3B8]">
                                  Son Elo
                                </label>
                                <label className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#94A3B8] cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={dg.opponentEloUnknown}
                                    onChange={(e) =>
                                      updateDraftRound(dg.tempId, {
                                        opponentEloUnknown: e.target.checked,
                                      })
                                    }
                                  />
                                  ?
                                </label>
                              </div>
                              {dg.opponentEloUnknown ? (
                                <div className="w-full px-2.5 py-2 font-mono font-bold bg-[#07090C] border border-[#263040] rounded-xl text-[#E5A93C] text-center">
                                  ?
                                </div>
                              ) : (
                                <input
                                  type="number"
                                  value={dg.opponentElo}
                                  onChange={(e) =>
                                    updateDraftRound(dg.tempId, {
                                      opponentElo: Number(e.target.value),
                                    })
                                  }
                                  className={`${inputClass} bg-[#07090C] font-mono`}
                                />
                              )}
                            </div>

                            <div>
                              <label className="block text-[11px] font-semibold text-[#94A3B8] mb-1">
                                Ma Couleur
                              </label>
                              <select
                                value={dg.playerColor}
                                onChange={(e) =>
                                  updateDraftRound(dg.tempId, {
                                    playerColor: e.target.value as PlayerColor,
                                  })
                                }
                                className={`${inputClass} bg-[#07090C]`}
                              >
                                <option value="White">Blancs</option>
                                <option value="Black">Noirs</option>
                              </select>
                            </div>

                            <div className="lg:col-span-3">
                              <label className="block text-[11px] font-semibold text-[#94A3B8] mb-1">
                                Mon Résultat
                              </label>
                              <div className="grid grid-cols-3 gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateDraftRound(dg.tempId, {
                                      playerScore: 1,
                                    })
                                  }
                                  className={`py-1.5 px-2 rounded-lg font-bold text-[11px] border cursor-pointer ${
                                    dg.playerScore === 1
                                      ? 'bg-emerald-500 text-[#06130E] border-emerald-400'
                                      : 'bg-[#07090C] text-emerald-400 border-[#263040]'
                                  }`}
                                >
                                  1 · Victoire
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateDraftRound(dg.tempId, {
                                      playerScore: 0.5,
                                    })
                                  }
                                  className={`py-1.5 px-2 rounded-lg font-bold text-[11px] border cursor-pointer ${
                                    dg.playerScore === 0.5
                                      ? 'bg-[#E5A93C] text-[#141007] border-[#FCD34D]'
                                      : 'bg-[#07090C] text-[#E5A93C] border-[#263040]'
                                  }`}
                                >
                                  2 · Nulle
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateDraftRound(dg.tempId, {
                                      playerScore: 0,
                                    })
                                  }
                                  className={`py-1.5 px-2 rounded-lg font-bold text-[11px] border cursor-pointer ${
                                    dg.playerScore === 0
                                      ? 'bg-rose-500 text-white border-rose-400'
                                      : 'bg-[#07090C] text-rose-400 border-[#263040]'
                                  }`}
                                >
                                  3 · Défaite
                                </button>
                              </div>
                            </div>

                            <div className="lg:col-span-3">
                              <label className="block text-[11px] font-semibold text-[#94A3B8] mb-1">
                                Lien Chess.com
                              </label>
                              <input
                                type="url"
                                value={dg.chessComUrl}
                                onChange={(e) =>
                                  updateDraftRound(dg.tempId, {
                                    chessComUrl: e.target.value,
                                  })
                                }
                                placeholder="https://www.chess.com/analysis/..."
                                className={`${inputClass} bg-[#07090C]`}
                              />
                            </div>

                            <div className="lg:col-span-6">
                              <div className="flex items-center justify-between mb-1">
                                <label className="text-[11px] font-semibold text-[#94A3B8]">
                                  PGN (coller pour auto-remplir adversaire, couleur, score)
                                </label>
                              </div>
                              <textarea
                                rows={2}
                                value={dg.pgn}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  const parsed = parsePgnText(raw, profile?.displayName);
                                  const patch: Partial<DraftRoundGame> = { pgn: raw };
                                  if (parsed.valid || parsed.opponentName) {
                                    if (parsed.opponentName && !dg.opponentName) {
                                      patch.opponentName = parsed.opponentName;
                                    }
                                    if (parsed.opponentElo && parsed.opponentElo > 0) {
                                      patch.opponentElo = parsed.opponentElo;
                                      patch.opponentEloUnknown = false;
                                    }
                                    if (parsed.detectedPlayerColor) {
                                      patch.playerColor = parsed.detectedPlayerColor;
                                    }
                                    if (parsed.playerScore !== undefined) {
                                      patch.playerScore = parsed.playerScore;
                                    }
                                  }
                                  updateDraftRound(dg.tempId, patch);
                                }}
                                placeholder="[White ...] 1. e4 c5 ..."
                                className={`${inputClass} bg-[#07090C] font-mono`}
                              />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* ÉTAPE 4 : RÉCAPITULATIF & CONFIRMATION */}
              {modalStep === 4 && (
                <div className="space-y-4">
                  <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-[#F1F5F9] text-xs flex items-start gap-2.5">
                    <Info className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <div className="font-bold text-emerald-300">
                        Vérification finale avant enregistrement
                      </div>
                      <p className="text-[11px] text-[#CBD5E1] leading-relaxed">
                        Aucune modification n'est enregistrée automatiquement. Relisez les informations puis cliquez sur le bouton de validation vert en bas à droite.
                      </p>
                    </div>
                  </div>

                  <div className="p-4 bg-[#181D27] border border-[#222A36] rounded-xl space-y-3">
                    <h3 className="text-xs font-semibold text-[#F1F5F9]">
                      Récapitulatif des paramètres
                    </h3>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <span className="text-[#94A3B8]">Nom :</span>{' '}
                        <strong className="text-[#F1F5F9]">
                          {name || 'Sans titre'}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#94A3B8]">Lieu :</span>{' '}
                        <strong className="text-[#F1F5F9]">
                          {location || 'Non précisé'}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#94A3B8]">Cadence :</span>{' '}
                        <strong className="text-[#F1F5F9]">
                          {timeControl} ({timeControlDetails})
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#94A3B8]">Format :</span>{' '}
                        <strong className="text-[#F1F5F9]">{format}</strong>
                      </div>
                      <div>
                        <span className="text-[#94A3B8]">Dates :</span>{' '}
                        <strong className="font-mono text-[#F1F5F9]">
                          {startDate} → {endDate}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#94A3B8]">Statut :</span>{' '}
                        <strong className="text-[#E5A93C]">
                          {isPaused || status === 'paused'
                            ? 'En pause'
                            : status === 'upcoming'
                            ? 'À venir'
                            : status === 'ongoing'
                            ? 'En cours'
                            : 'Terminé'}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#94A3B8]">Performance :</span>{' '}
                        <strong className="font-mono text-[#F1F5F9]">
                          {manualPerformance.trim() !== '' &&
                          Number(manualPerformance) > 0
                            ? `${Math.round(Number(manualPerformance))} (saisie)`
                            : 'Calcul automatique'}
                        </strong>
                      </div>
                      {!isFriendlyMode && (
                        <div>
                          <span className="text-[#94A3B8]">Elo gagné :</span>{' '}
                          <strong
                            className={`font-mono ${
                              manualEloDelta.trim() !== '' &&
                              Number.isFinite(Number(manualEloDelta))
                                ? Number(manualEloDelta) >= 0
                                  ? 'text-emerald-400'
                                  : 'text-rose-400'
                                : 'text-[#F1F5F9]'
                            }`}
                          >
                            {manualEloDelta.trim() !== '' &&
                            Number.isFinite(Number(manualEloDelta))
                              ? `${Number(manualEloDelta) >= 0 ? '+' : ''}${(
                                  Math.round(Number(manualEloDelta) * 10) / 10
                                ).toFixed(1)} (saisi)`
                              : 'Calcul automatique'}
                          </strong>
                        </div>
                      )}
                    </div>

                    {(isPaused || status === 'paused') && (
                      <div className="p-3 bg-[#E5A93C]/10 border border-[#E5A93C]/30 rounded-lg text-xs text-[#F1F5F9] space-y-1">
                        <div className="font-bold text-[#E5A93C]">
                          Détails de la pause :
                        </div>
                        <div>
                          Éléments suspendus :{' '}
                          {pausedFields.join(', ') || 'Tournoi global'}
                        </div>
                        {pausedNotes && <div>Motif : « {pausedNotes} »</div>}
                      </div>
                    )}

                    {!editingId && (
                      <div className="text-xs text-[#94A3B8]">
                        Rondes associées à créer :{' '}
                        <strong className="font-mono text-[#F1F5F9]">
                          {draftGames.length}
                        </strong>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Pied du modal avec Icônes Uniquement */}
              <div className="flex items-center justify-between pt-4 border-t border-[#222A36]">
                <div>
                  {modalStep > 1 && (
                    <IconButton
                      variant="surface"
                      size="md"
                      label="Étape précédente"
                      onClick={() =>
                        setModalStep((prev) =>
                          prev > 1 ? ((prev - 1) as any) : 1
                        )
                      }
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </IconButton>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <IconButton
                    variant="ghost"
                    size="md"
                    label="Annuler"
                    onClick={() => setIsModalOpen(false)}
                  >
                    <X className="w-4 h-4" />
                  </IconButton>

                  {modalStep < 4 ? (
                    <IconButton
                      variant="surface"
                      size="md"
                      label="Étape suivante"
                      onClick={() =>
                        setModalStep((prev) =>
                          prev < 4 ? ((prev + 1) as any) : 4
                        )
                      }
                    >
                      <ArrowRight className="w-4 h-4" />
                    </IconButton>
                  ) : (
                    <IconButton
                      variant="primary"
                      size="lg"
                      label={
                        isSubmitting
                          ? 'Enregistrement en cours...'
                          : editingId
                          ? 'Confirmer les modifications'
                          : 'Confirmer et enregistrer le tournoi'
                      }
                      disabled={isSubmitting || !canConfirmSave}
                      onClick={() => handleExplicitSaveTournament()}
                    >
                      <Check className="w-5 h-5" />
                    </IconButton>
                  )}
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODALE DE SUPPRESSION D'UN TOURNOI (A2F strict pour tournois classés) */}
      {isFriendlyMode ? (
        <ConfirmDeleteModal
          isOpen={Boolean(tournamentToDelete)}
          title="Supprimer cette session amicale et toutes ses parties ?"
          subtitle="Cette action supprimera la session ainsi que toutes les parties qui y sont rattachées."
          itemName={tournamentToDelete ? tournamentToDelete.name : ''}
          details={
            tournamentToDelete
              ? [
                  {
                    label: 'Lieu & Dates',
                    value: `${tournamentToDelete.location} (${tournamentToDelete.startDate} → ${tournamentToDelete.endDate})`,
                  },
                  {
                    label: 'Cadence',
                    value: `${tournamentToDelete.timeControl} (${tournamentToDelete.timeControlDetails})`,
                  },
                ]
              : []
          }
          onCancel={() => setTournamentToDelete(null)}
          onConfirm={async () => {
            if (!tournamentToDelete) return;
            const id = tournamentToDelete.id;
            if (inspectedTournamentId === id) setInspectedTournamentId(null);
            await onDeleteTournament(id);
            setTournamentToDelete(null);
          }}
        />
      ) : (
        <TwoFactorChallengeModal
          isOpen={Boolean(tournamentToDelete)}
          variant="danger"
          badgeLabel="Suppression protégée · Tournoi Classé FIDE"
          title="Supprimer ce tournoi et toutes ses parties ?"
          subtitle="Cette suppression critique effacera le tournoi ainsi que toutes les parties classées rattachées. Code Microsoft Authenticator obligatoire."
          itemLabel={tournamentToDelete ? tournamentToDelete.name : undefined}
          details={
            tournamentToDelete
              ? [
                  {
                    label: 'Lieu & Dates',
                    value: `${tournamentToDelete.location} (${tournamentToDelete.startDate} → ${tournamentToDelete.endDate})`,
                  },
                  {
                    label: 'Cadence',
                    value: `${tournamentToDelete.timeControl} (${tournamentToDelete.timeControlDetails})`,
                  },
                  {
                    label: 'Parties liées',
                    value: `${
                      games.filter((g) => g.tournamentId === tournamentToDelete.id)
                        .length
                    } partie(s)`,
                  },
                ]
              : []
          }
          requireCheckbox
          checkboxLabel="Je confirme vouloir supprimer ce tournoi et l’ensemble de ses parties rattachées."
          confirmLabel="Supprimer le tournoi (A2F)"
          twoFactorAuth={twoFactorAuth}
          accountName={accountName}
          onUpdateTwoFactorAuth={onUpdateTwoFactorAuth}
          onCancel={() => setTournamentToDelete(null)}
          onVerifiedConfirm={async () => {
            if (!tournamentToDelete) return;
            const id = tournamentToDelete.id;
            if (inspectedTournamentId === id) setInspectedTournamentId(null);
            await onDeleteTournament(id);
            setTournamentToDelete(null);
          }}
        />
      )}

      {/* MODALE DE SUPPRESSION D'UNE PARTIE DANS LE TOURNOI (A2F strict pour parties classées) */}
      {isFriendlyMode ? (
        <ConfirmDeleteModal
          isOpen={Boolean(gameToDelete)}
          title="Supprimer cette ronde ?"
          subtitle="Vous êtes sur le point de supprimer cette partie amicale."
          itemName={
            gameToDelete
              ? `Ronde ${gameToDelete.round} vs ${formatPlayerNameDisplay(
                  gameToDelete.opponentName,
                  gameToDelete.opponentNameUncertain
                )}`
              : ''
          }
          details={
            gameToDelete
              ? [
                  { label: 'Session', value: gameToDelete.tournamentName },
                  { label: 'Date', value: gameToDelete.datePlayed },
                ]
              : []
          }
          onCancel={() => setGameToDelete(null)}
          onConfirm={async () => {
            if (!gameToDelete) return;
            await onDeleteGame(gameToDelete.id);
            setGameToDelete(null);
          }}
        />
      ) : (
        <TwoFactorChallengeModal
          isOpen={Boolean(gameToDelete)}
          variant="danger"
          badgeLabel="Suppression protégée · Ronde Classée FIDE"
          title="Supprimer cette ronde classée ?"
          subtitle="La suppression de cette partie nécessite votre code Microsoft Authenticator."
          itemLabel={
            gameToDelete
              ? `Ronde ${gameToDelete.round} vs ${formatPlayerNameDisplay(
                  gameToDelete.opponentName,
                  gameToDelete.opponentNameUncertain
                )}`
              : undefined
          }
          details={
            gameToDelete
              ? [
                  { label: 'Tournoi', value: gameToDelete.tournamentName },
                  { label: 'Date', value: gameToDelete.datePlayed },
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
          checkboxLabel="Je confirme vouloir supprimer définitivement cette ronde classée."
          confirmLabel="Supprimer la ronde (A2F)"
          twoFactorAuth={twoFactorAuth}
          accountName={accountName}
          onUpdateTwoFactorAuth={onUpdateTwoFactorAuth}
          onCancel={() => setGameToDelete(null)}
          onVerifiedConfirm={async () => {
            if (!gameToDelete) return;
            await onDeleteGame(gameToDelete.id);
            setGameToDelete(null);
          }}
        />
      )}

      {/* MODALE UNIFIÉE : AJOUT INTELLIGENT D'UNE RONDE AU TOURNOI */}
      <SmartGameEntryModal
        isOpen={Boolean(smartRoundTournament)}
        defaultTournamentId={smartRoundTournament?.id}
        defaultRound={(smartRoundTournament?.games.length || 0) + 1}
        tournaments={tournaments}
        opponents={opponents}
        profile={profile}
        isFriendlyMode={isFriendlyMode}
        onClose={() => setSmartRoundTournament(null)}
        onSave={onSaveGame}
      />
    </div>
  );
};
