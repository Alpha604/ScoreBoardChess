import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  FileUp,
  HelpCircle,
  Minus,
  Plus,
  Search,
  Sparkles,
  Swords,
  X,
} from 'lucide-react';
import {
  FideGame,
  FideTitle,
  GameTermination,
  OpponentPlayer,
  PlayerColor,
  PlayerProfile,
  TimeControlCategory,
  Tournament,
} from '../types/fide';
import {
  calculateFideEloChange,
  calculateFideExpectedScore,
  ECO_OPENINGS_CATALOG,
  formatPeriodLabel,
  getFidePublicationPeriodFromDate,
  getResultFromPlayerScore,
  getTerminationLabelFr,
} from '../utils/fideMath';
import {
  formatPlayerNameLastFirst,
  FREE_GAME_TOURNAMENT_ID,
  FREE_GAME_TOURNAMENT_NAME,
  getOpponentEloForCadence,
  hasQuestionMarkInName,
  isOpponentEloUnknownForCadence,
  sortOpponentsAlphabetically,
} from '../utils/fideValidation';
import { POPULAR_FEDERATIONS } from '../utils/federationFlags';
import { countMovesFromPgn, parsePgnText } from '../utils/pgnParser';
import { FederationFlag } from './FederationFlag';
import { IconButton } from './IconButton';

const FIDE_TITLES: FideTitle[] = [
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

const TERMINATION_OPTIONS: GameTermination[] = [
  'Checkmate',
  'Resignation',
  'Time Forfeit',
  'Agreement',
  'Stalemate',
  'Threefold Repetition',
  'Insufficient Material',
];

interface SmartGameEntryModalProps {
  isOpen: boolean;
  editingGame?: FideGame | null;
  defaultTournamentId?: string;
  defaultRound?: number;
  tournaments: Tournament[];
  opponents: OpponentPlayer[];
  profile: PlayerProfile | null;
  isFriendlyMode?: boolean;
  onClose: () => void;
  onSave: (
    gameData: Omit<FideGame, 'id' | 'ownerId'>,
    existingId?: string
  ) => Promise<void>;
}

export const SmartGameEntryModal: React.FC<SmartGameEntryModalProps> = ({
  isOpen,
  editingGame = null,
  defaultTournamentId,
  defaultRound,
  tournaments,
  opponents,
  profile,
  isFriendlyMode = false,
  onClose,
  onSave,
}) => {
  const [tournamentId, setTournamentId] = useState(FREE_GAME_TOURNAMENT_ID);
  const [timeControl, setTimeControl] = useState<TimeControlCategory>('Standard');
  const [round, setRound] = useState(1);
  const [datePlayed, setDatePlayed] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [playerColor, setPlayerColor] = useState<PlayerColor>('White');
  const [playerElo, setPlayerElo] = useState(profile?.standardElo || 1800);

  // Adversaire
  const [opponentId, setOpponentId] = useState('');
  const [opponentSearch, setOpponentSearch] = useState('');
  const [showOpponentDropdown, setShowOpponentDropdown] = useState(false);
  const [opponentName, setOpponentName] = useState('');
  const [opponentNameUncertain, setOpponentNameUncertain] = useState(false);
  const [opponentFideId, setOpponentFideId] = useState('');
  const [opponentFfeId, setOpponentFfeId] = useState('');
  const [opponentTitle, setOpponentTitle] = useState<FideTitle>('None');
  const [opponentElo, setOpponentElo] = useState(1600);
  const [opponentEloUnknown, setOpponentEloUnknown] = useState(false);
  const [opponentFederation, setOpponentFederation] = useState('FRA');

  // Résultat & Elo
  const [myScore, setMyScore] = useState<0 | 0.5 | 1>(1);
  const [kFactorUsed, setKFactorUsed] = useState<10 | 20 | 40>(
    profile?.kFactor || 20
  );
  const [manualEloOverride, setManualEloOverride] = useState<string>('');

  // Ouverture, Terminaison, PGN & Notes
  const [ecoSearch, setEcoSearch] = useState('');
  const [showEcoDropdown, setShowEcoDropdown] = useState(false);
  const [ecoCode, setEcoCode] = useState('');
  const [openingName, setOpeningName] = useState('');
  const [termination, setTermination] = useState<GameTermination>('Resignation');
  const [movesCount, setMovesCount] = useState<number>(0);
  const [pgn, setPgn] = useState('');
  const [showPgnImportBox, setShowPgnImportBox] = useState(false);
  const [pgnFeedback, setPgnFeedback] = useState<string | null>(null);
  const [chessComUrl, setChessComUrl] = useState('');
  const [keyMomentNote, setKeyMomentNote] = useState('');

  const [formError, setFormError] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const sortedTournaments = useMemo(
    () => [...tournaments].sort((a, b) => b.startDate.localeCompare(a.startDate)),
    [tournaments]
  );

  const sortedOpponents = useMemo(
    () => sortOpponentsAlphabetically(opponents),
    [opponents]
  );

  const getProfileEloForCadence = (tc: TimeControlCategory) => {
    if (!profile) return 1500;
    if (tc === 'Rapid') return profile.rapidElo || profile.standardElo;
    if (tc === 'Blitz') return profile.blitzElo || profile.standardElo;
    return profile.standardElo;
  };

  // Initialisation à l'ouverture
  useEffect(() => {
    if (!isOpen) return;
    setFormError(null);
    setSaveNotice(null);
    setPgnFeedback(null);
    setShowOpponentDropdown(false);
    setShowEcoDropdown(false);

    if (editingGame) {
      setTournamentId(editingGame.tournamentId || FREE_GAME_TOURNAMENT_ID);
      setTimeControl(editingGame.timeControl || 'Standard');
      setRound(editingGame.round || 1);
      setDatePlayed(
        editingGame.datePlayed || new Date().toISOString().slice(0, 10)
      );
      setPlayerColor(editingGame.playerColor);
      setPlayerElo(editingGame.playerElo);
      setOpponentId(editingGame.opponentId || '');
      setOpponentName(editingGame.opponentName);
      setOpponentNameUncertain(
        Boolean(
          editingGame.opponentNameUncertain ||
            hasQuestionMarkInName(editingGame.opponentName)
        )
      );
      setOpponentFideId(editingGame.opponentFideId || '');
      setOpponentFfeId(editingGame.opponentFfeId || '');
      setOpponentTitle(editingGame.opponentTitle || 'None');
      const isUnk = Boolean(
        editingGame.opponentEloUnknown || editingGame.opponentElo <= 0
      );
      setOpponentEloUnknown(isUnk);
      setOpponentElo(isUnk ? 0 : editingGame.opponentElo);
      setOpponentFederation(editingGame.opponentFederation || 'FRA');
      setMyScore(editingGame.playerScore);
      setKFactorUsed(editingGame.kFactorUsed || profile?.kFactor || 20);
      setManualEloOverride('');
      setEcoCode(editingGame.ecoCode || '');
      setOpeningName(editingGame.openingName || '');
      setTermination(editingGame.termination || 'Resignation');
      setMovesCount(editingGame.movesCount || 0);
      setPgn(editingGame.pgn || '');
      setChessComUrl(editingGame.chessComUrl || '');
      setKeyMomentNote(editingGame.keyMomentNote || '');
      setShowPgnImportBox(Boolean(editingGame.pgn));
    } else {
      const initTourneyId =
        defaultTournamentId ||
        (isFriendlyMode
          ? FREE_GAME_TOURNAMENT_ID
          : sortedTournaments[0]?.id || FREE_GAME_TOURNAMENT_ID);
      const chosen = sortedTournaments.find((t) => t.id === initTourneyId);
      const tc = chosen ? chosen.timeControl : 'Standard';
      setTournamentId(initTourneyId);
      setTimeControl(tc);
      setRound(defaultRound || 1);
      setDatePlayed(
        chosen?.startDate || new Date().toISOString().slice(0, 10)
      );
      setPlayerColor('White');
      setPlayerElo(getProfileEloForCadence(tc));
      setOpponentId('');
      setOpponentSearch('');
      setOpponentName('');
      setOpponentNameUncertain(false);
      setOpponentFideId('');
      setOpponentFfeId('');
      setOpponentTitle('None');
      setOpponentElo(1600);
      setOpponentEloUnknown(false);
      setOpponentFederation('FRA');
      setMyScore(1);
      setKFactorUsed(profile?.kFactor || 20);
      setManualEloOverride('');
      setEcoCode('');
      setOpeningName('');
      setEcoSearch('');
      setTermination('Resignation');
      setMovesCount(0);
      setPgn('');
      setChessComUrl('');
      setKeyMomentNote('');
      setShowPgnImportBox(false);
    }
  }, [isOpen, editingGame, defaultTournamentId, defaultRound, isFriendlyMode]);

  if (!isOpen) return null;

  const selectedTournament =
    tournamentId && tournamentId !== FREE_GAME_TOURNAMENT_ID
      ? tournaments.find((t) => t.id === tournamentId)
      : undefined;

  const effectiveCadence: TimeControlCategory = selectedTournament
    ? selectedTournament.timeControl
    : timeControl;

  const filteredOpponents = sortedOpponents.filter((opp) => {
    const q = opponentSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      opp.name.toLowerCase().includes(q) ||
      opp.fideId.toLowerCase().includes(q) ||
      (opp.ffeId || '').toLowerCase().includes(q) ||
      (opp.club || '').toLowerCase().includes(q)
    );
  });

  const filteredEcoCatalog = ECO_OPENINGS_CATALOG.filter((item) => {
    const q = ecoSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      item.eco.toLowerCase().includes(q) ||
      item.name.toLowerCase().includes(q) ||
      item.moves.toLowerCase().includes(q)
    );
  });

  const handleSelectKnownOpponent = (opp: OpponentPlayer) => {
    const cadenceUnknown = isOpponentEloUnknownForCadence(opp, effectiveCadence);
    const cadenceElo = getOpponentEloForCadence(opp, effectiveCadence);
    setOpponentId(opp.id);
    setOpponentName(opp.name);
    setOpponentNameUncertain(
      Boolean(opp.isNameUncertain || hasQuestionMarkInName(opp.name))
    );
    setOpponentFideId(opp.fideId || '');
    setOpponentFfeId(opp.ffeId || '');
    setOpponentTitle(opp.title || 'None');
    setOpponentFederation(opp.federation || 'FRA');
    setOpponentEloUnknown(cadenceUnknown);
    setOpponentElo(cadenceUnknown ? 0 : cadenceElo);
    setOpponentSearch('');
    setShowOpponentDropdown(false);
  };

  const handleTournamentChange = (newTourneyId: string) => {
    setTournamentId(newTourneyId);
    const chosen = tournaments.find((t) => t.id === newTourneyId);
    const nextTc = chosen ? chosen.timeControl : timeControl;
    if (chosen) {
      setTimeControl(chosen.timeControl);
      setDatePlayed(chosen.startDate);
    }
    setPlayerElo(getProfileEloForCadence(nextTc));
    if (opponentId) {
      const linked = opponents.find((o) => o.id === opponentId);
      if (linked) {
        const unk = isOpponentEloUnknownForCadence(linked, nextTc);
        setOpponentEloUnknown(unk);
        setOpponentElo(unk ? 0 : getOpponentEloForCadence(linked, nextTc));
      }
    }
  };

  const handleApplyPgn = (raw: string, overrideColor?: PlayerColor) => {
    const parsed = parsePgnText(raw, profile?.displayName, overrideColor);
    if (!parsed.valid) {
      setPgnFeedback('Aucune balise ou coup PGN valide détecté.');
      return;
    }

    const nextColor = overrideColor || parsed.detectedPlayerColor;
    setPlayerColor(nextColor);
    if (parsed.opponentName) {
      setOpponentName(parsed.opponentName);
      setOpponentNameUncertain(hasQuestionMarkInName(parsed.opponentName));
      // Recherche d'une correspondance automatique dans le répertoire
      const foundOpp = opponents.find(
        (o) =>
          (parsed.opponentFideId && o.fideId === parsed.opponentFideId) ||
          formatPlayerNameLastFirst(o.name).toLowerCase() ===
            parsed.opponentName.toLowerCase()
      );
      if (foundOpp) {
        setOpponentId(foundOpp.id);
        setOpponentFideId(foundOpp.fideId || parsed.opponentFideId || '');
        setOpponentFfeId(foundOpp.ffeId || '');
        setOpponentTitle(foundOpp.title || 'None');
        setOpponentFederation(foundOpp.federation || 'FRA');
      } else {
        setOpponentId('');
        if (parsed.opponentFideId) setOpponentFideId(parsed.opponentFideId);
      }
    }

    if (parsed.opponentElo && parsed.opponentElo > 0) {
      setOpponentEloUnknown(false);
      setOpponentElo(parsed.opponentElo);
    }
    if (parsed.playerElo && parsed.playerElo > 0) {
      setPlayerElo(parsed.playerElo);
    }
    if (parsed.playerScore !== undefined) {
      setMyScore(parsed.playerScore);
    }
    if (parsed.datePlayed) setDatePlayed(parsed.datePlayed);
    if (parsed.round) setRound(parsed.round);
    if (parsed.ecoCode) setEcoCode(parsed.ecoCode);
    if (parsed.openingName) setOpeningName(parsed.openingName);
    if (parsed.termination) setTermination(parsed.termination);
    if (parsed.movesCount > 0) setMovesCount(parsed.movesCount);
    if (
      parsed.inferredTimeControl &&
      tournamentId === FREE_GAME_TOURNAMENT_ID
    ) {
      setTimeControl(parsed.inferredTimeControl);
    }

    setPgnFeedback(
      `PGN importé : ${parsed.movesCount} coups · ${
        nextColor === 'White' ? 'Blancs' : 'Noirs'
      }${parsed.ecoCode ? ` · ${parsed.ecoCode}` : ''}`
    );
  };

  const handleSwapColorsFromPgn = () => {
    const nextColor: PlayerColor = playerColor === 'White' ? 'Black' : 'White';
    if (pgn.trim()) {
      handleApplyPgn(pgn, nextColor);
    } else {
      setPlayerColor(nextColor);
    }
  };

  const handleLoadPgnFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      setPgn(content);
      setShowPgnImportBox(true);
      handleApplyPgn(content);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // Calculs FIDE en direct
  const expectedScore =
    isFriendlyMode || opponentEloUnknown || opponentElo <= 0
      ? null
      : calculateFideExpectedScore(playerElo, opponentElo);

  const deltaWin =
    isFriendlyMode || opponentEloUnknown || opponentElo <= 0
      ? 0
      : calculateFideEloChange(playerElo, opponentElo, 1, kFactorUsed);
  const deltaDraw =
    isFriendlyMode || opponentEloUnknown || opponentElo <= 0
      ? 0
      : calculateFideEloChange(playerElo, opponentElo, 0.5, kFactorUsed);
  const deltaLoss =
    isFriendlyMode || opponentEloUnknown || opponentElo <= 0
      ? 0
      : calculateFideEloChange(playerElo, opponentElo, 0, kFactorUsed);

  const autoEloDelta =
    isFriendlyMode || opponentEloUnknown || opponentElo <= 0
      ? 0
      : myScore === 1
      ? deltaWin
      : myScore === 0.5
      ? deltaDraw
      : deltaLoss;

  const parsedManualDelta =
    manualEloOverride.trim() !== '' && !Number.isNaN(Number(manualEloOverride))
      ? Math.round(Number(manualEloOverride) * 10) / 10
      : null;

  const effectiveEloDelta = isFriendlyMode
    ? 0
    : parsedManualDelta !== null
    ? parsedManualDelta
    : autoEloDelta;

  const computedResult = getResultFromPlayerScore(myScore, playerColor);
  const fidePublicationPeriod = getFidePublicationPeriodFromDate(datePlayed);

  const submitGame = async (andNextRound: boolean) => {
    setFormError(null);
    setSaveNotice(null);

    if (!opponentName.trim() && !opponentNameUncertain) {
      setFormError(
        'Renseignez le nom de l’adversaire ou cochez « Nom incertain (?) ».'
      );
      return;
    }

    const isFree =
      !tournamentId || tournamentId === FREE_GAME_TOURNAMENT_ID;
    const chosenTourney = isFree
      ? undefined
      : tournaments.find((t) => t.id === tournamentId);

    const finalTourneyId = chosenTourney
      ? chosenTourney.id
      : FREE_GAME_TOURNAMENT_ID;
    const finalTourneyName = chosenTourney
      ? chosenTourney.name
      : FREE_GAME_TOURNAMENT_NAME;

    const computedMoves =
      movesCount > 0 ? movesCount : pgn.trim() ? countMovesFromPgn(pgn) : 0;

    setIsSubmitting(true);
    try {
      await onSave(
        {
          tournamentId: finalTourneyId,
          tournamentName: finalTourneyName,
          round: Math.max(1, Number(round) || 1),
          datePlayed,
          timeControl: effectiveCadence,
          playerColor,
          playerElo: Number(playerElo) || 1500,
          opponentId: opponentId || undefined,
          opponentName: formatPlayerNameLastFirst(
            opponentName || (opponentNameUncertain ? 'INCONNU' : 'Adversaire'),
            opponentNameUncertain
          ),
          opponentNameUncertain,
          opponentFideId: opponentFideId.trim(),
          opponentFfeId: opponentFfeId.trim(),
          opponentTitle,
          opponentElo: opponentEloUnknown ? 0 : Math.max(0, Number(opponentElo) || 0),
          opponentEloUnknown,
          opponentFederation: opponentFederation.trim().toUpperCase() || 'FRA',
          result: computedResult,
          playerScore: myScore,
          eloChange: effectiveEloDelta,
          kFactorUsed,
          ecoCode: ecoCode.trim().toUpperCase(),
          openingName: openingName.trim(),
          movesCount: computedMoves,
          termination,
          pgn: pgn.trim(),
          chessComUrl: chessComUrl.trim() || undefined,
          keyMomentNote: keyMomentNote.trim(),
        },
        editingGame?.id
      );

      if (andNextRound && !editingGame) {
        setRound((r) => r + 1);
        setPlayerColor((c) => (c === 'White' ? 'Black' : 'White'));
        setOpponentId('');
        setOpponentName('');
        setOpponentNameUncertain(false);
        setOpponentFideId('');
        setOpponentFfeId('');
        setOpponentTitle('None');
        setOpponentElo(1600);
        setOpponentEloUnknown(false);
        setManualEloOverride('');
        setEcoCode('');
        setOpeningName('');
        setMovesCount(0);
        setPgn('');
        setChessComUrl('');
        setKeyMomentNote('');
        setPgnFeedback(null);
        setSaveNotice(`Ronde ${round} enregistrée. Prêt pour la ronde ${round + 1}.`);
      } else {
        onClose();
      }
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Impossible d’enregistrer la partie.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const inputClass =
    'w-full px-3 py-2 text-xs ind-input rounded-lg placeholder-[#64748B]';

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/85 backdrop-blur-xs p-0 sm:p-4 overflow-y-auto">
      <div className="bg-[#12161E] border border-[#263040] rounded-t-2xl sm:rounded-xl max-w-3xl w-full flex flex-col max-h-[94dvh] shadow-2xl overflow-hidden">
        {/* Header usiné */}
        <div className="px-5 py-3.5 ind-panel-header flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#0D1015] border border-[#263040] flex items-center justify-center shrink-0">
              <Swords className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-[#F1F5F9] truncate">
                {editingGame
                  ? 'Modifier la partie enregistrée'
                  : isFriendlyMode
                  ? 'Nouvelle partie amicale'
                  : 'Saisie rapide & complète de partie FIDE'}
              </h2>
              <p className="text-[11px] text-[#94A3B8] font-mono truncate">
                {!isFriendlyMode && fidePublicationPeriod
                  ? `Publication FIDE : ${formatPeriodLabel(fidePublicationPeriod)} · `
                  : ''}
                Import PGN 1-clic, recherche joueur & calcul Elo instantané
              </p>
            </div>
          </div>

          <IconButton
            label="Fermer"
            variant="ghost"
            size="sm"
            onClick={onClose}
          >
            <X className="w-4 h-4" />
          </IconButton>
        </div>

        {/* Corps scrollable */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto text-xs">
          {formError && (
            <div className="p-3 rounded-lg bg-rose-500/12 border border-rose-500/35 text-rose-200 font-medium">
              {formError}
            </div>
          )}

          {saveNotice && (
            <div className="p-3 rounded-lg bg-emerald-500/12 border border-emerald-500/35 text-emerald-200 font-medium flex items-center gap-2">
              <Check className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{saveNotice}</span>
            </div>
          )}

          {/* BLOC 0 : IMPORT PGN INTELLIGENT EN 1 CLIC */}
          <div className="rounded-xl bg-[#0D1015] border border-[#222A36] overflow-hidden">
            <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-[#181D27]/60">
              <button
                type="button"
                onClick={() => setShowPgnImportBox((v) => !v)}
                className="flex items-center gap-2 text-xs font-semibold text-[#E5A93C] cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>Import PGN automatique (Chess.com, Lichess, DGT)</span>
                {showPgnImportBox ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#12161E] border border-[#263040] hover:border-[#E5A93C]/50 text-[11px] font-semibold text-[#CBD5E1] cursor-pointer">
                  <FileUp className="w-3.5 h-3.5 text-[#E5A93C]" />
                  <span>Charger .pgn</span>
                  <input
                    type="file"
                    accept=".pgn,text/plain"
                    onChange={handleLoadPgnFile}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {showPgnImportBox && (
              <div className="p-3.5 space-y-2.5 border-t border-[#222A36]">
                <textarea
                  rows={4}
                  value={pgn}
                  onChange={(e) => {
                    const val = e.target.value;
                    setPgn(val);
                    const c = countMovesFromPgn(val);
                    if (c > 0) setMovesCount(c);
                  }}
                  placeholder='Collez votre PGN ici : [White "..."] [Black "..."] [WhiteElo "..."] [Result "..."] 1. e4 c5 ...'
                  className="w-full px-3 py-2 ind-input rounded-lg font-mono text-[11px] leading-relaxed"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleApplyPgn(pgn)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#05120D] font-bold text-[11px] cursor-pointer"
                    >
                      <ClipboardPaste className="w-3.5 h-3.5" />
                      <span>Analyser &amp; pré-remplir</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSwapColorsFromPgn}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#181D27] border border-[#263040] hover:border-[#E5A93C]/50 text-[#CBD5E1] font-semibold text-[11px] cursor-pointer"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5 text-[#E5A93C]" />
                      <span>Inverser Blancs / Noirs</span>
                    </button>
                  </div>
                  {pgnFeedback && (
                    <span className="text-[11px] font-mono text-emerald-400">
                      {pgnFeedback}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* BLOC 1 : CADRE, DATE & RONDE */}
          <div className="p-3.5 rounded-xl bg-[#0D1015] border border-[#222A36] grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-6">
              <label className="block font-semibold text-[#CBD5E1] mb-1">
                Tournoi ou cadre de la partie
              </label>
              <select
                value={tournamentId}
                onChange={(e) => handleTournamentChange(e.target.value)}
                className={`${inputClass} cursor-pointer`}
              >
                <option value={FREE_GAME_TOURNAMENT_ID}>
                  {FREE_GAME_TOURNAMENT_NAME}
                </option>
                {sortedTournaments.map((t) => (
                  <option key={t.id} value={t.id}>
                    [{t.startDate}] {t.name} ({t.timeControl})
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-3">
              <label className="block font-semibold text-[#CBD5E1] mb-1">
                Cadence
              </label>
              <select
                value={effectiveCadence}
                disabled={Boolean(selectedTournament)}
                onChange={(e) => {
                  const nextTc = e.target.value as TimeControlCategory;
                  setTimeControl(nextTc);
                  setPlayerElo(getProfileEloForCadence(nextTc));
                }}
                className={`${inputClass} cursor-pointer disabled:opacity-65`}
              >
                <option value="Standard">Classique (Std)</option>
                <option value="Rapid">Rapide</option>
                <option value="Blitz">Blitz</option>
              </select>
            </div>

            <div className="sm:col-span-3">
              <label className="block font-semibold text-[#CBD5E1] mb-1">
                Date &amp; Ronde
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={datePlayed}
                  onChange={(e) => setDatePlayed(e.target.value)}
                  className={`${inputClass} font-mono flex-1 min-w-0`}
                />
                <div className="flex items-center bg-[#07090C] border border-[#263040] rounded-lg shrink-0">
                  <button
                    type="button"
                    aria-label="Ronde précédente"
                    onClick={() => setRound((r) => Math.max(1, r - 1))}
                    className="p-2 text-[#94A3B8] hover:text-white cursor-pointer"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <span className="px-1.5 font-mono font-bold text-[#E5A93C]">
                    R{round}
                  </span>
                  <button
                    type="button"
                    aria-label="Ronde suivante"
                    onClick={() => setRound((r) => Math.min(99, r + 1))}
                    className="p-2 text-[#94A3B8] hover:text-white cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* BLOC 2 : ADVERSAIRE (RECHERCHE RAPIDE + CHAMPS) */}
          <div className="p-3.5 rounded-xl bg-[#0D1015] border border-[#222A36] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[#F1F5F9]">
                Adversaire &amp; Couleur jouée
              </span>
              <div className="flex items-center gap-3 text-[11px]">
                <label className="inline-flex items-center gap-1.5 text-[#E5A93C] font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={opponentNameUncertain}
                    onChange={(e) => setOpponentNameUncertain(e.target.checked)}
                    className="rounded border-[#263040] bg-[#07090C]"
                  />
                  Nom incertain (?)
                </label>
                <label className="inline-flex items-center gap-1.5 text-[#E5A93C] font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={opponentEloUnknown}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setOpponentEloUnknown(checked);
                      if (!checked && (!opponentElo || opponentElo <= 0)) {
                        setOpponentElo(1600);
                      }
                    }}
                    className="rounded border-[#263040] bg-[#07090C]"
                  />
                  <HelpCircle className="w-3.5 h-3.5" />
                  Elo inconnu (?)
                </label>
              </div>
            </div>

            {/* Combobox de recherche d'un joueur connu */}
            {sortedOpponents.length > 0 && (
              <div className="relative">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={opponentSearch}
                    onFocus={() => setShowOpponentDropdown(true)}
                    onChange={(e) => {
                      setOpponentSearch(e.target.value);
                      setShowOpponentDropdown(true);
                    }}
                    placeholder={`Rechercher parmi ${sortedOpponents.length} joueur(s) du répertoire (nom, FIDE, FFE, club)...`}
                    className={`${inputClass} pl-8 pr-8`}
                  />
                  {opponentSearch && (
                    <button
                      type="button"
                      onClick={() => setOpponentSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {showOpponentDropdown && (
                  <div className="absolute z-30 mt-1 w-full max-h-48 overflow-y-auto rounded-lg bg-[#12161E] border border-[#313C4E] shadow-2xl divide-y divide-[#222A36]">
                    {filteredOpponents.slice(0, 12).map((opp) => {
                      const unk = isOpponentEloUnknownForCadence(
                        opp,
                        effectiveCadence
                      );
                      const eloVal = getOpponentEloForCadence(
                        opp,
                        effectiveCadence
                      );
                      return (
                        <button
                          key={opp.id}
                          type="button"
                          onClick={() => handleSelectKnownOpponent(opp)}
                          className="w-full px-3 py-2 text-left hover:bg-[#181D27] flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <FederationFlag
                              code={opp.federation || 'FRA'}
                              size="xs"
                            />
                            {opp.title !== 'None' && (
                              <span className="font-mono text-[10px] font-bold text-[#E5A93C]">
                                {opp.title}
                              </span>
                            )}
                            <span className="font-semibold text-[#F1F5F9] truncate">
                              {formatPlayerNameLastFirst(opp.name)}
                            </span>
                            {opp.club && (
                              <span className="text-[10px] text-[#64748B] truncate hidden sm:inline">
                                · {opp.club}
                              </span>
                            )}
                          </div>
                          <span className="font-mono font-bold text-emerald-400 shrink-0">
                            {unk ? '?' : eloVal}
                          </span>
                        </button>
                      );
                    })}
                    {filteredOpponents.length === 0 && (
                      <div className="px-3 py-2.5 text-[11px] text-[#64748B]">
                        Aucun joueur trouvé — saisissez son nom ci-dessous pour le créer automatiquement.
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowOpponentDropdown(false)}
                      className="w-full px-3 py-1.5 text-[11px] font-semibold text-[#94A3B8] hover:text-white bg-[#0D1015] text-center cursor-pointer"
                    >
                      Fermer la liste
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-5">
                <label className="block font-semibold text-[#CBD5E1] mb-1">
                  NOM, Prénom adversaire *
                </label>
                <input
                  type="text"
                  value={opponentName}
                  onChange={(e) => {
                    setOpponentName(e.target.value);
                    if (opponentId) setOpponentId('');
                  }}
                  placeholder="Ex: DUPONT, Thomas"
                  className={`${inputClass} font-semibold`}
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-[#CBD5E1] mb-1">
                  Titre
                </label>
                <select
                  value={opponentTitle}
                  onChange={(e) => setOpponentTitle(e.target.value as FideTitle)}
                  className={`${inputClass} font-mono cursor-pointer`}
                >
                  {FIDE_TITLES.map((t) => (
                    <option key={t} value={t}>
                      {t === 'None' ? '—' : t}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-[#CBD5E1] mb-1">
                  Féd.
                </label>
                <input
                  type="text"
                  maxLength={4}
                  value={opponentFederation}
                  list="smart-fed-list"
                  onChange={(e) =>
                    setOpponentFederation(e.target.value.toUpperCase())
                  }
                  className={`${inputClass} font-mono uppercase`}
                />
                <datalist id="smart-fed-list">
                  {POPULAR_FEDERATIONS.map((f) => (
                    <option key={f.code} value={f.code}>
                      {f.name}
                    </option>
                  ))}
                </datalist>
              </div>

              <div className="sm:col-span-3">
                <label className="block font-semibold text-[#CBD5E1] mb-1">
                  Elo adversaire ({effectiveCadence === 'Standard' ? 'Std' : effectiveCadence === 'Rapid' ? 'Rap' : 'Blz'})
                </label>
                {opponentEloUnknown ? (
                  <div className="w-full px-3 py-2 rounded-lg bg-[#E5A93C]/12 border border-[#E5A93C]/35 text-[#E5A93C] font-mono font-bold text-center">
                    ? Inconnu
                  </div>
                ) : (
                  <input
                    type="number"
                    min={100}
                    max={3500}
                    value={opponentElo}
                    onChange={(e) => setOpponentElo(Number(e.target.value))}
                    className={`${inputClass} font-mono font-bold`}
                  />
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-4">
                <label className="block font-semibold text-[#CBD5E1] mb-1">
                  Ma couleur
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPlayerColor('White')}
                    className={`py-2 px-3 rounded-lg border font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      playerColor === 'White'
                        ? 'bg-[#F1F5F9] text-[#07090C] border-white'
                        : 'bg-[#07090C] text-[#94A3B8] border-[#263040]'
                    }`}
                  >
                    <span className="w-2.5 h-2.5 rounded-xs bg-white border border-slate-400" />
                    <span>Blancs</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlayerColor('Black')}
                    className={`py-2 px-3 rounded-lg border font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      playerColor === 'Black'
                        ? 'bg-[#E5A93C] text-[#07090C] border-[#F5CC7B]'
                        : 'bg-[#07090C] text-[#94A3B8] border-[#263040]'
                    }`}
                  >
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#07090C] border border-slate-500" />
                    <span>Noirs</span>
                  </button>
                </div>
              </div>

              <div className="sm:col-span-4">
                <label className="block font-semibold text-[#CBD5E1] mb-1">
                  ID FIDE adversaire
                </label>
                <input
                  type="text"
                  value={opponentFideId}
                  onChange={(e) =>
                    setOpponentFideId(e.target.value.replace(/\D/g, ''))
                  }
                  placeholder="Ex: 65104823"
                  className={`${inputClass} font-mono`}
                />
              </div>

              <div className="sm:col-span-4">
                <label className="block font-semibold text-[#CBD5E1] mb-1">
                  ID FFE adversaire
                </label>
                <input
                  type="text"
                  value={opponentFfeId}
                  onChange={(e) => setOpponentFfeId(e.target.value.toUpperCase())}
                  placeholder="Ex: K59412"
                  className={`${inputClass} font-mono uppercase`}
                />
              </div>
            </div>
          </div>

          {/* BLOC 3 : RÉSULTAT & TÉLÉMÉTRIE ELO EN DIRECT */}
          <div className="p-3.5 rounded-xl bg-[#0D1015] border border-[#222A36] space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-6">
                <label className="block font-semibold text-[#CBD5E1] mb-1">
                  Mon résultat
                </label>
                <div className="grid grid-cols-3 gap-1.5 font-mono">
                  <button
                    type="button"
                    onClick={() => setMyScore(1)}
                    className={`py-2 px-2 rounded-lg border font-bold cursor-pointer transition-colors ${
                      myScore === 1
                        ? 'bg-emerald-500 text-[#05120D] border-emerald-300'
                        : 'bg-[#07090C] text-[#94A3B8] border-[#263040]'
                    }`}
                  >
                    1 · Victoire
                  </button>
                  <button
                    type="button"
                    onClick={() => setMyScore(0.5)}
                    className={`py-2 px-2 rounded-lg border font-bold cursor-pointer transition-colors ${
                      myScore === 0.5
                        ? 'bg-[#E5A93C] text-[#07090C] border-[#F5CC7B]'
                        : 'bg-[#07090C] text-[#94A3B8] border-[#263040]'
                    }`}
                  >
                    ½ · Nulle
                  </button>
                  <button
                    type="button"
                    onClick={() => setMyScore(0)}
                    className={`py-2 px-2 rounded-lg border font-bold cursor-pointer transition-colors ${
                      myScore === 0
                        ? 'bg-rose-500 text-white border-rose-300'
                        : 'bg-[#07090C] text-[#94A3B8] border-[#263040]'
                    }`}
                  >
                    0 · Défaite
                  </button>
                </div>
              </div>

              {!isFriendlyMode && (
                <>
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-[#CBD5E1] mb-1">
                      Mon Elo
                    </label>
                    <input
                      type="number"
                      min={800}
                      max={3500}
                      value={playerElo}
                      onChange={(e) => setPlayerElo(Number(e.target.value))}
                      className={`${inputClass} font-mono font-bold`}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-[#CBD5E1] mb-1">
                      Coeff. K
                    </label>
                    <select
                      value={kFactorUsed}
                      onChange={(e) =>
                        setKFactorUsed(Number(e.target.value) as 10 | 20 | 40)
                      }
                      className={`${inputClass} font-mono cursor-pointer`}
                    >
                      <option value={40}>K=40</option>
                      <option value={20}>K=20</option>
                      <option value={10}>K=10</option>
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-[#CBD5E1] mb-1">
                      Δ Manuel
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      value={manualEloOverride}
                      onChange={(e) => setManualEloOverride(e.target.value)}
                      placeholder={
                        autoEloDelta >= 0
                          ? `+${autoEloDelta}`
                          : String(autoEloDelta)
                      }
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                </>
              )}
            </div>

            {!isFriendlyMode && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-[#222A36] font-mono tabular-nums text-[11px]">
                <div className="flex flex-wrap items-center gap-3 text-[#94A3B8]">
                  <span>
                    Espérance E(D) :{' '}
                    <strong className="text-[#F1F5F9]">
                      {expectedScore !== null
                        ? `${Math.round(expectedScore * 100)}%`
                        : 'Elo ?'}
                    </strong>
                  </span>
                  {expectedScore !== null && (
                    <>
                      <span className="text-[#334155]">·</span>
                      <span className="text-emerald-400">
                        V: {deltaWin >= 0 ? `+${deltaWin}` : deltaWin}
                      </span>
                      <span className="text-[#E5A93C]">
                        N: {deltaDraw >= 0 ? `+${deltaDraw}` : deltaDraw}
                      </span>
                      <span className="text-rose-400">
                        D: {deltaLoss >= 0 ? `+${deltaLoss}` : deltaLoss}
                      </span>
                    </>
                  )}
                </div>

                <div className="font-bold">
                  Impact retenu :{' '}
                  <span
                    className={
                      effectiveEloDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }
                  >
                    {effectiveEloDelta >= 0
                      ? `+${effectiveEloDelta.toFixed(1)}`
                      : effectiveEloDelta.toFixed(1)}{' '}
                    pts
                  </span>{' '}
                  <span className="text-[#64748B]">
                    (→ {Math.round(playerElo + effectiveEloDelta)})
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* BLOC 4 : OUVERTURE ECO, TERMINAISON, COUPS & LIENS */}
          <div className="p-3.5 rounded-xl bg-[#0D1015] border border-[#222A36] space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              {/* Sélecteur ECO / Ouverture */}
              <div className="sm:col-span-6 relative">
                <label className="block font-semibold text-[#CBD5E1] mb-1">
                  Ouverture &amp; Code ECO
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    maxLength={6}
                    value={ecoCode}
                    onChange={(e) => setEcoCode(e.target.value.toUpperCase())}
                    placeholder="B90"
                    className="w-16 px-2.5 py-2 text-xs font-mono font-bold uppercase ind-input rounded-lg text-center shrink-0"
                  />
                  <div className="relative flex-1">
                    <input
                      type="text"
                      value={openingName}
                      onFocus={() => {
                        setEcoSearch(openingName);
                        setShowEcoDropdown(true);
                      }}
                      onChange={(e) => {
                        setOpeningName(e.target.value);
                        setEcoSearch(e.target.value);
                        setShowEcoDropdown(true);
                      }}
                      placeholder="Ex: Sicilienne Najdorf, Italienne..."
                      className={inputClass}
                    />
                  </div>
                  <button
                    type="button"
                    aria-label="Catalogue ECO"
                    onClick={() => setShowEcoDropdown((v) => !v)}
                    className="p-2 rounded-lg bg-[#181D27] border border-[#263040] text-[#E5A93C] hover:border-[#E5A93C]/50 cursor-pointer shrink-0"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                  </button>
                </div>

                {showEcoDropdown && (
                  <div className="absolute z-30 mt-1 w-full max-h-48 overflow-y-auto rounded-lg bg-[#12161E] border border-[#313C4E] shadow-2xl divide-y divide-[#222A36]">
                    {filteredEcoCatalog.slice(0, 12).map((item) => (
                      <button
                        key={item.eco}
                        type="button"
                        onClick={() => {
                          setEcoCode(item.eco);
                          setOpeningName(item.name);
                          setShowEcoDropdown(false);
                        }}
                        className="w-full px-3 py-2 text-left hover:bg-[#181D27] cursor-pointer space-y-0.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#F1F5F9]">
                            {item.name}
                          </span>
                          <span className="font-mono font-bold text-[#E5A93C]">
                            {item.eco}
                          </span>
                        </div>
                        <div className="font-mono text-[10px] text-[#64748B]">
                          {item.moves}
                        </div>
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setShowEcoDropdown(false)}
                      className="w-full px-3 py-1.5 text-[11px] font-semibold text-[#94A3B8] hover:text-white bg-[#0D1015] text-center cursor-pointer"
                    >
                      Fermer le catalogue ECO
                    </button>
                  </div>
                )}
              </div>

              <div className="sm:col-span-4">
                <label className="block font-semibold text-[#CBD5E1] mb-1">
                  Terminaison officielle
                </label>
                <select
                  value={termination}
                  onChange={(e) =>
                    setTermination(e.target.value as GameTermination)
                  }
                  className={`${inputClass} cursor-pointer`}
                >
                  {TERMINATION_OPTIONS.map((t) => (
                    <option key={t} value={t}>
                      {getTerminationLabelFr(t)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-[#CBD5E1] mb-1">
                  Coups
                </label>
                <input
                  type="number"
                  min={0}
                  max={300}
                  value={movesCount || ''}
                  onChange={(e) => setMovesCount(Number(e.target.value) || 0)}
                  placeholder="38"
                  className={`${inputClass} font-mono text-center`}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-[#CBD5E1] mb-1">
                  Lien d’analyse (Chess.com / Lichess)
                </label>
                <input
                  type="url"
                  value={chessComUrl}
                  onChange={(e) => setChessComUrl(e.target.value)}
                  placeholder="https://www.chess.com/analysis/..."
                  className={`${inputClass} font-mono`}
                />
              </div>

              <div>
                <label className="block font-semibold text-[#CBD5E1] mb-1">
                  Moment clé / Note technique
                </label>
                <input
                  type="text"
                  value={keyMomentNote}
                  onChange={(e) => setKeyMomentNote(e.target.value)}
                  placeholder="Ex: Erreur en zeitnot au 37e coup..."
                  className={inputClass}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 bg-[#0D1015] border-t border-[#222A36] flex flex-wrap items-center justify-between gap-3 shrink-0 pb-safe">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg bg-[#181D27] border border-[#263040] text-xs font-semibold text-[#CBD5E1] hover:text-white cursor-pointer"
          >
            Annuler
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {!editingGame && (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => submitGame(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#181D27] border border-[#E5A93C]/45 hover:bg-[#1E2532] text-xs font-bold text-[#F5CC7B] cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Enregistrer &amp; Ronde {round + 1}</span>
              </button>
            )}

            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => submitGame(false)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#05120D] text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              <Check className="w-4 h-4" />
              <span>
                {isSubmitting
                  ? 'Enregistrement...'
                  : editingGame
                  ? 'Mettre à jour'
                  : 'Enregistrer la partie'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
