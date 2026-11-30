import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArchiveRestore,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Coffee,
  Database,
  Download,
  Eye,
  EyeOff,
  FileUp,
  Flame,
  HardDrive,
  KeyRound,
  Lock,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Swords,
  Trash2,
  Trophy,
  Unlock,
  UploadCloud,
  Users,
  X,
} from 'lucide-react';
import {
  DeletedVaultItem,
  FideLedgerDatabase,
  FriendlyLedgerDatabase,
  LedgerSyncStatus,
  LEGACY_JSONBIN_FIDE_BIN_ID,
  LEGACY_JSONBIN_FIDE_MASTER_KEY,
  LEGACY_JSONBIN_FRIENDLY_BIN_ID,
  LEGACY_JSONBIN_FRIENDLY_MASTER_KEY,
  LocalSnapshotItem,
  parseAndValidateBackupJson,
  ParsedBackupFile,
  PendingSyncState,
} from '../services/ledgerStorageService';
import {
  FideGame,
  OpponentPlayer,
  Tournament,
  TwoFactorAuthConfig,
} from '../types/fide';
import {
  formatPlayerNameLastFirst,
  getOpponentEloForCadence,
  isOpponentEloUnknownForCadence,
} from '../utils/fideValidation';
import { IconButton } from './IconButton';
import { MicrosoftAuthenticatorPanel } from './MicrosoftAuthenticatorPanel';
import { TwoFactorChallengeModal } from './TwoFactorChallengeModal';

interface SettingsSectionProps {
  firebaseUserEmail: string | null;
  firebaseUid: string;
  firebaseProjectId: string;
  firebaseDatabaseId: string;
  fideDb: FideLedgerDatabase;
  friendlyDb: FriendlyLedgerDatabase;
  fideStatus: LedgerSyncStatus;
  friendlyStatus: LedgerSyncStatus;
  pendingSync: PendingSyncState;
  lastBackupAt: string | null;
  isReadOnlyLock: boolean;
  deletedVault: DeletedVaultItem[];
  snapshots: LocalSnapshotItem[];
  onToggleReadOnlyLock: () => void;
  onExportBackupFile: (scope: 'fide' | 'friendly' | 'combined') => void;
  onImportBackupFile: (
    parsed: ParsedBackupFile,
    mode: 'merge' | 'replace'
  ) => Promise<void>;
  onSyncFideFromCloud: () => Promise<void>;
  onPushFideToCloud: () => Promise<void>;
  onSyncFriendlyFromCloud: () => Promise<void>;
  onPushFriendlyToCloud: () => Promise<void>;
  onMigrateFromLegacyJsonBin: (params: {
    fideBinId: string;
    fideMasterKey: string;
    friendlyBinId: string;
    friendlyMasterKey: string;
    mode: 'merge' | 'replace';
  }) => Promise<string>;
  onRestoreDeletedItem: (item: DeletedVaultItem) => Promise<void>;
  onRemoveDeletedItem: (id: string) => void;
  onClearDeletedVault: () => void;
  onCreateSnapshot: (ledger: 'fide' | 'friendly', reason: string) => void;
  onDeleteSnapshot: (id: string) => void;
  onRestoreFullSnapshot: (snapshot: LocalSnapshotItem) => Promise<void>;
  onRestoreSelectiveFromSnapshot: (
    snapshot: LocalSnapshotItem,
    part: 'tournaments' | 'games' | 'opponents'
  ) => Promise<void>;
  onRestoreSingleEntity: (
    ledger: 'fide' | 'friendly',
    entityType: 'tournament' | 'game' | 'opponent',
    entity: Tournament | FideGame | OpponentPlayer
  ) => Promise<void>;
  onUpdateTwoFactorAuth: (next: TwoFactorAuthConfig | undefined) => Promise<void>;
}

export const SettingsSection: React.FC<SettingsSectionProps> = ({
  firebaseUserEmail,
  firebaseUid,
  firebaseProjectId,
  firebaseDatabaseId,
  fideDb,
  friendlyDb,
  fideStatus,
  friendlyStatus,
  pendingSync,
  lastBackupAt,
  isReadOnlyLock,
  deletedVault,
  snapshots,
  onToggleReadOnlyLock,
  onExportBackupFile,
  onImportBackupFile,
  onSyncFideFromCloud,
  onPushFideToCloud,
  onSyncFriendlyFromCloud,
  onPushFriendlyToCloud,
  onMigrateFromLegacyJsonBin,
  onRestoreDeletedItem,
  onRemoveDeletedItem,
  onClearDeletedVault,
  onCreateSnapshot,
  onDeleteSnapshot,
  onRestoreFullSnapshot,
  onRestoreSelectiveFromSnapshot,
  onRestoreSingleEntity,
  onUpdateTwoFactorAuth,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Assistant optionnel de migration depuis l'ancien JSONBin
  const [showLegacyMigration, setShowLegacyMigration] = useState(false);
  const [legacyFideBinId, setLegacyFideBinId] = useState(
    LEGACY_JSONBIN_FIDE_BIN_ID
  );
  const [legacyFideKey, setLegacyFideKey] = useState(
    LEGACY_JSONBIN_FIDE_MASTER_KEY
  );
  const [legacyFriendlyBinId, setLegacyFriendlyBinId] = useState(
    LEGACY_JSONBIN_FRIENDLY_BIN_ID
  );
  const [legacyFriendlyKey, setLegacyFriendlyKey] = useState(
    LEGACY_JSONBIN_FRIENDLY_MASTER_KEY
  );
  const [isMigratingLegacy, setIsMigratingLegacy] = useState(false);
  const [migrationError, setMigrationError] = useState<string | null>(null);

  const [selectedSnapshotId, setSelectedSnapshotId] = useState<string>('');
  const [inspectorLedger, setInspectorLedger] = useState<'fide' | 'friendly'>(
    'fide'
  );
  const [inspectorTab, setInspectorTab] = useState<
    'tournaments' | 'games' | 'opponents'
  >('games');
  const [restoringNotice, setRestoringNotice] = useState<string | null>(null);

  // Import JSON validé
  const [parsedImport, setParsedImport] = useState<{
    fileName: string;
    parsed: ParsedBackupFile;
  } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  // Challenge A2F pour toute action sensible dans Paramètres
  const [pending2faAction, setPending2faAction] = useState<{
    variant: 'danger' | 'primary';
    badgeLabel: string;
    title: string;
    subtitle: string;
    itemLabel: string;
    details: { label: string; value: string }[];
    requireCheckbox?: boolean;
    checkboxLabel?: string;
    confirmButtonLabel: string;
    successMessage: string;
    run: () => Promise<void> | void;
  } | null>(null);

  const fideSizeKb = useMemo(() => {
    try {
      return (new Blob([JSON.stringify(fideDb)]).size / 1024).toFixed(1);
    } catch {
      return '0.0';
    }
  }, [fideDb]);

  const friendlySizeKb = useMemo(() => {
    try {
      return (new Blob([JSON.stringify(friendlyDb)]).size / 1024).toFixed(1);
    } catch {
      return '0.0';
    }
  }, [friendlyDb]);

  const selectedSnapshot = useMemo(
    () => snapshots.find((s) => s.id === selectedSnapshotId) || null,
    [snapshots, selectedSnapshotId]
  );

  // Source inspectée dans l'explorateur de cache local
  const inspectedSource = useMemo(() => {
    if (selectedSnapshot) {
      return {
        ledger: selectedSnapshot.ledger,
        label: `Point de restauration du ${new Date(
          selectedSnapshot.createdAt
        ).toLocaleString('fr-FR')} (${selectedSnapshot.reason})`,
        tournaments: selectedSnapshot.payload.tournaments || [],
        games: selectedSnapshot.payload.games || [],
        opponents: selectedSnapshot.payload.opponents || [],
      };
    }
    if (inspectorLedger === 'fide') {
      return {
        ledger: 'fide' as const,
        label: 'Cache Local Actuel — Base Classée FIDE',
        tournaments: fideDb.tournaments || [],
        games: fideDb.games || [],
        opponents: fideDb.opponents || [],
      };
    }
    return {
      ledger: 'friendly' as const,
      label: 'Cache Local Actuel — Base Parties Amicales',
      tournaments: friendlyDb.tournaments || [],
      games: friendlyDb.games || [],
      opponents: friendlyDb.opponents || [],
    };
  }, [selectedSnapshot, inspectorLedger, fideDb, friendlyDb]);

  const handleSelectBackupFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError(null);
    try {
      const text = await file.text();
      const parsed = parseAndValidateBackupJson(text);
      setParsedImport({ fileName: file.name, parsed });
    } catch (err) {
      setParsedImport(null);
      setImportError(
        err instanceof Error
          ? err.message
          : 'Impossible de lire ce fichier de sauvegarde.'
      );
    }
  };

  const showNotice = (msg: string) => {
    setRestoringNotice(msg);
    setTimeout(() => setRestoringNotice(null), 5000);
  };

  const handleRunLegacyMigration = async (mode: 'merge' | 'replace') => {
    setMigrationError(null);
    setIsMigratingLegacy(true);
    try {
      const summary = await onMigrateFromLegacyJsonBin({
        fideBinId: legacyFideBinId.trim(),
        fideMasterKey: legacyFideKey.trim(),
        friendlyBinId: legacyFriendlyBinId.trim(),
        friendlyMasterKey: legacyFriendlyKey.trim(),
        mode,
      });
      showNotice(summary);
    } catch (err) {
      setMigrationError(
        err instanceof Error
          ? err.message
          : 'Erreur lors de la migration depuis l’ancien JSONBin.'
      );
    } finally {
      setIsMigratingLegacy(false);
    }
  };

  const renderStatusBadge = (status: LedgerSyncStatus) => {
    if (status.state === 'syncing') {
      return (
        <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold text-[#E5A93C]">
          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
          Synchro...
        </span>
      );
    }
    if (status.state === 'error') {
      return (
        <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold text-rose-400">
          <AlertTriangle className="w-3.5 h-3.5" />
          Erreur Firestore
        </span>
      );
    }
    if (status.state === 'synced') {
      return (
        <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold text-emerald-400">
          <CheckCircle2 className="w-3.5 h-3.5" />
          Temps réel actif
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold text-[#94A3B8]">
        <HardDrive className="w-3.5 h-3.5" />
        Cache prêt
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* En-tête de la page Paramètres */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#222A36] pb-4">
        <div>
          <h1 className="font-display text-2xl sm:text-[26px] font-bold uppercase tracking-tight text-[#F1F5F9]">
            Paramètres, Firebase Firestore & Sécurité
          </h1>
          <p className="text-xs text-[#94A3B8] mt-1">
            Synchronisation temps réel Cloud Firestore multi-appareils, coffre-fort anti-perte et import/export .JSON.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 text-xs font-mono text-emerald-400 shrink-0">
          <Flame className="w-4 h-4 text-[#E5A93C]" />
          <span>{firebaseUserEmail || firebaseUid}</span>
        </div>
      </div>

      {restoringNotice && (
        <div className="p-4 bg-[#181D27] border border-emerald-500/40 rounded-xl flex items-center justify-between gap-3 text-xs font-semibold text-emerald-300">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{restoringNotice}</span>
          </div>
          <IconButton
            label="Fermer"
            variant="ghost"
            size="xs"
            onClick={() => setRestoringNotice(null)}
          >
            <X className="w-3.5 h-3.5" />
          </IconButton>
        </div>
      )}

      {/* BOUCLIER DE SÉCURITÉ, EXPORT & IMPORT .JSON */}
      <div className="bg-[#12161E] border border-[#222A36] rounded-xl p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#222A36] pb-4">
          <div className="space-y-1">
            <div className="text-[11px] font-mono font-semibold text-emerald-400 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" />
              Coffre-fort & Protection Anti-Fausse Manip
            </div>
            <h2 className="font-display text-lg font-semibold text-[#F1F5F9]">
              État de sécurité de vos données
            </h2>
            <p className="text-xs text-[#94A3B8]">
              Snapshots automatiques avant suppression, file de secours hors-ligne, verrou lecture seule et sauvegarde/import JSON vérifié.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleReadOnlyLock}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                isReadOnlyLock
                  ? 'bg-[#E5A93C]/15 border-[#E5A93C]/45 text-[#E5A93C]'
                  : 'bg-[#181D27] hover:bg-[#222A36] border-[#263040] text-[#CBD5E1]'
              }`}
            >
              {isReadOnlyLock ? (
                <>
                  <Lock className="w-3.5 h-3.5" />
                  <span>Lecture seule active</span>
                </>
              ) : (
                <>
                  <Unlock className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Verrouiller en lecture seule</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                onExportBackupFile('combined');
                showNotice(
                  'Sauvegarde complète (.JSON FIDE + Amical) téléchargée avec succès.'
                );
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Sauvegarde complète (.JSON)</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#181D27] hover:bg-[#222A36] border border-[#263040] text-xs font-bold text-[#F1F5F9] transition-colors cursor-pointer"
            >
              <FileUp className="w-3.5 h-3.5 text-[#E5A93C]" />
              <span>Importer un .JSON</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleSelectBackupFile}
              className="hidden"
            />
          </div>
        </div>

        {/* 4 Indicateurs de santé de sauvegarde en bandeau hairline */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#222A36] bg-[#0D1015] border border-[#222A36] rounded-xl overflow-hidden text-xs">
          <div className="p-3.5 sm:p-4">
            <div className="text-[11px] text-[#64748B] font-medium">
              Protection A2F Microsoft
            </div>
            <div
              className={`font-mono font-bold mt-1 ${
                fideDb.profile.twoFactorAuth?.enabled
                  ? 'text-emerald-400'
                  : 'text-[#E5A93C]'
              }`}
            >
              {fideDb.profile.twoFactorAuth?.enabled
                ? 'Active sur connexion & suppressions'
                : 'Non configurée'}
            </div>
          </div>

          <div className="p-3.5 sm:p-4">
            <div className="text-[11px] text-[#64748B] font-medium">
              Synchronisation Firebase
            </div>
            <div
              className={`font-mono font-bold mt-1 ${
                pendingSync.fide.pending || pendingSync.friendly.pending
                  ? 'text-[#E5A93C]'
                  : 'text-emerald-400'
              }`}
            >
              {pendingSync.fide.pending || pendingSync.friendly.pending
                ? 'Envois en attente (cache sûr)'
                : 'Temps réel synchronisé'}
            </div>
          </div>

          <div className="p-3.5 sm:p-4">
            <div className="text-[11px] text-[#64748B] font-medium">
              Points de restauration auto
            </div>
            <div className="font-mono font-bold text-[#F1F5F9] mt-1">
              {snapshots.length} / 25 sauvegardés
            </div>
          </div>

          <div className="p-3.5 sm:p-4">
            <div className="text-[11px] text-[#64748B] font-medium">
              Dernier export fichier .JSON
            </div>
            <div
              className={`font-mono font-bold mt-1 ${
                lastBackupAt ? 'text-emerald-400' : 'text-[#E5A93C]'
              }`}
            >
              {lastBackupAt
                ? new Date(lastBackupAt).toLocaleDateString('fr-FR')
                : 'Aucun export encore'}
            </div>
          </div>
        </div>

        {importError && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-between gap-2 text-xs text-rose-200">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{importError}</span>
            </div>
            <button
              type="button"
              onClick={() => setImportError(null)}
              className="text-rose-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {parsedImport && (
          <div className="p-4 rounded-xl bg-[#0D1015] border border-emerald-500/40 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold text-emerald-400 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  Fichier vérifié : {parsedImport.fileName}
                </div>
                <div className="text-[#94A3B8] font-mono mt-1">
                  {parsedImport.parsed.kind === 'combined'
                    ? `Sauvegarde complète — FIDE (${parsedImport.parsed.summary.fideTournaments} tournois, ${parsedImport.parsed.summary.fideGames} parties, ${parsedImport.parsed.summary.fideRatings} mois) + Amical (${parsedImport.parsed.summary.friendlyGames} parties)`
                    : parsedImport.parsed.kind === 'fide'
                    ? `Base Classée FIDE — ${parsedImport.parsed.summary.tournaments} tournoi(s), ${parsedImport.parsed.summary.games} partie(s), ${parsedImport.parsed.summary.opponents} joueur(s), ${parsedImport.parsed.summary.ratings} mois`
                    : `Base Parties Amicales — ${parsedImport.parsed.summary.tournaments} session(s), ${parsedImport.parsed.summary.games} partie(s), ${parsedImport.parsed.summary.opponents} joueur(s)`}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setParsedImport(null)}
                className="text-[#94A3B8] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={async () => {
                  const target = parsedImport.parsed;
                  await onImportBackupFile(target, 'merge');
                  setParsedImport(null);
                  showNotice(
                    'Fusion sans perte terminée vers Firebase : les nouveaux éléments ont été ajoutés.'
                  );
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Fusionner dans Firebase sans rien supprimer</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const target = parsedImport;
                  setPending2faAction({
                    variant: 'danger',
                    badgeLabel: 'Restauration intégrale · Import JSON',
                    title: 'Remplacer la base Firebase actuelle par ce fichier .JSON ?',
                    subtitle:
                      'Un point de sauvegarde automatique sera créé juste avant le remplacement. Cette opération remplace la base ciblée après code A2F.',
                    itemLabel: target.fileName,
                    details: [
                      {
                        label: 'Type détecté',
                        value:
                          target.parsed.kind === 'combined'
                            ? 'Complet (FIDE + Amical)'
                            : target.parsed.kind === 'fide'
                            ? 'Base Classée FIDE'
                            : 'Base Parties Amicales',
                      },
                    ],
                    requireCheckbox: true,
                    checkboxLabel:
                      'Je confirme vouloir remplacer les données Firebase actuelles par ce fichier de sauvegarde.',
                    confirmButtonLabel: 'Remplacer avec A2F',
                    successMessage: `Sauvegarde "${target.fileName}" restaurée dans Firebase.`,
                    run: async () => {
                      await onImportBackupFile(target.parsed, 'replace');
                      setParsedImport(null);
                    },
                  });
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-200 font-bold cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Remplacer intégralement (A2F)</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* SECTION 0 : SÉCURITÉ A2F MICROSOFT AUTHENTICATOR */}
      <MicrosoftAuthenticatorPanel
        twoFactorAuth={fideDb.profile.twoFactorAuth}
        accountName={fideDb.profile.displayName}
        onUpdateTwoFactorAuth={onUpdateTwoFactorAuth}
      />

      {/* SECTION 1 : STATUT DES 2 BASES FIREBASE CLOUD FIRESTORE */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Carte Firestore FIDE */}
        <div className="bg-[#12161E] border border-[#222A36] rounded-xl p-5 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold text-emerald-400">
                <Trophy className="w-3.5 h-3.5 shrink-0" />
                Cloud Firestore · Base Classée FIDE
              </div>
              <h2 className="text-sm sm:text-base font-bold text-[#F1F5F9] font-mono break-all">
                {fideStatus.targetLabel}
              </h2>
              <div className="text-[11px] font-mono text-[#64748B] truncate">
                Projet : {firebaseProjectId} · DB : {firebaseDatabaseId}
              </div>
            </div>
            {renderStatusBadge(fideStatus)}
          </div>

          {fideStatus.lastError && (
            <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs text-rose-300 font-mono break-words">
              Dernière erreur : {fideStatus.lastError}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-[#222A36] bg-[#0D1015] border border-[#222A36] rounded-xl overflow-hidden font-mono text-center">
            <div className="p-3">
              <div className="text-[11px] font-sans text-[#64748B]">Tournois</div>
              <div className="text-lg font-bold text-[#F1F5F9] mt-0.5 tabular-nums">
                {fideDb.tournaments.length}
              </div>
            </div>
            <div className="p-3">
              <div className="text-[11px] font-sans text-[#64748B]">Interclubs</div>
              <div className="text-lg font-bold text-[#E5A93C] mt-0.5 tabular-nums">
                {fideDb.interclubMatches?.length || 0}
              </div>
            </div>
            <div className="p-3">
              <div className="text-[11px] font-sans text-[#64748B]">Parties</div>
              <div className="text-lg font-bold text-[#F1F5F9] mt-0.5 tabular-nums">
                {fideDb.games.length}
              </div>
            </div>
            <div className="p-3">
              <div className="text-[11px] font-sans text-[#64748B]">Joueurs</div>
              <div className="text-lg font-bold text-[#F1F5F9] mt-0.5 tabular-nums">
                {fideDb.opponents.length}
              </div>
            </div>
            <div className="p-3">
              <div className="text-[11px] font-sans text-[#64748B]">Mois Elo</div>
              <div className="text-lg font-bold text-[#F1F5F9] mt-0.5 tabular-nums">
                {fideDb.ratingHistory.length}
              </div>
            </div>
            <div className="p-3">
              <div className="text-[11px] font-sans text-[#64748B]">Syncs</div>
              <div className="text-xs font-bold text-emerald-400 mt-1.5 tabular-nums">
                {fideStatus.readsCount}L · {fideStatus.writesCount}E
              </div>
            </div>
          </div>

          <div className="text-xs text-[#94A3B8] flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#222A36]">
            <span>
              Synchro :{' '}
              <strong className="font-mono text-[#F1F5F9]">
                {fideStatus.lastSyncedAt
                  ? new Date(fideStatus.lastSyncedAt).toLocaleString('fr-FR')
                  : fideDb.updatedAt
                  ? new Date(fideDb.updatedAt).toLocaleString('fr-FR')
                  : 'En attente'}
              </strong>
            </span>
            <span className="font-mono text-[#64748B]">{fideSizeKb} Ko</span>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <IconButton
              label="Relire depuis Cloud Firestore"
              variant="surface"
              size="md"
              disabled={fideStatus.state === 'syncing'}
              onClick={onSyncFideFromCloud}
            >
              <RefreshCw
                className={`w-4 h-4 ${
                  fideStatus.state === 'syncing' ? 'animate-spin' : ''
                }`}
              />
            </IconButton>
            <IconButton
              label="Forcer l'envoi du cache local vers Firebase Firestore (A2F)"
              variant="primary"
              size="md"
              disabled={fideStatus.state === 'syncing'}
              onClick={() =>
                setPending2faAction({
                  variant: 'primary',
                  badgeLabel: 'Écriture Firebase · Base FIDE',
                  title: 'Synchroniser tout le cache local FIDE vers Firestore ?',
                  subtitle:
                    'Toutes les collections Firestore (profil, tournois, parties, adversaires, historique Elo) seront alignées avec votre cache local.',
                  itemLabel: `${fideDb.tournaments.length} tournois · ${fideDb.games.length} parties · ${fideDb.opponents.length} joueurs`,
                  details: [
                    { label: 'Compte UID', value: firebaseUid },
                    {
                      label: 'Contenu local',
                      value: `${fideDb.games.length} parties / ${fideDb.ratingHistory.length} mois`,
                    },
                  ],
                  confirmButtonLabel: 'Envoyer vers Firebase (A2F)',
                  successMessage:
                    'Cache local FIDE synchronisé vers Cloud Firestore.',
                  run: onPushFideToCloud,
                })
              }
            >
              <UploadCloud className="w-4 h-4" />
            </IconButton>
            <IconButton
              label="Exporter la base FIDE en .JSON"
              variant="surface"
              size="md"
              onClick={() => {
                onExportBackupFile('fide');
                showNotice('Export .JSON de la base Classée FIDE téléchargé.');
              }}
            >
              <Download className="w-4 h-4" />
            </IconButton>
          </div>
        </div>

        {/* Carte Firestore Amical */}
        <div className="bg-[#12161E] border border-[#222A36] rounded-xl p-5 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold text-[#E5A93C]">
                <Coffee className="w-3.5 h-3.5 shrink-0" />
                Cloud Firestore · Base Parties Amicales
              </div>
              <h2 className="text-sm sm:text-base font-bold text-[#F1F5F9] font-mono break-all">
                {friendlyStatus.targetLabel}
              </h2>
              <div className="text-[11px] font-mono text-[#64748B] truncate">
                Collections isolées : friendlyTournaments · friendlyGames · friendlyOpponents
              </div>
            </div>
            {renderStatusBadge(friendlyStatus)}
          </div>

          {friendlyStatus.lastError && (
            <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs text-rose-300 font-mono break-words">
              Dernière erreur : {friendlyStatus.lastError}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#222A36] bg-[#0D1015] border border-[#222A36] rounded-xl overflow-hidden font-mono text-center">
            <div className="p-3">
              <div className="text-[11px] font-sans text-[#64748B]">Sessions</div>
              <div className="text-lg font-bold text-[#F1F5F9] mt-0.5 tabular-nums">
                {friendlyDb.tournaments.length}
              </div>
            </div>
            <div className="p-3">
              <div className="text-[11px] font-sans text-[#64748B]">Parties</div>
              <div className="text-lg font-bold text-[#F1F5F9] mt-0.5 tabular-nums">
                {friendlyDb.games.length}
              </div>
            </div>
            <div className="p-3">
              <div className="text-[11px] font-sans text-[#64748B]">Joueurs</div>
              <div className="text-lg font-bold text-[#F1F5F9] mt-0.5 tabular-nums">
                {friendlyDb.opponents.length}
              </div>
            </div>
            <div className="p-3">
              <div className="text-[11px] font-sans text-[#64748B]">Syncs</div>
              <div className="text-xs font-bold text-[#E5A93C] mt-1.5 tabular-nums">
                {friendlyStatus.readsCount}L · {friendlyStatus.writesCount}E
              </div>
            </div>
          </div>

          <div className="text-xs text-[#94A3B8] flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#222A36]">
            <span>
              Synchro :{' '}
              <strong className="font-mono text-[#F1F5F9]">
                {friendlyStatus.lastSyncedAt
                  ? new Date(friendlyStatus.lastSyncedAt).toLocaleString('fr-FR')
                  : friendlyDb.updatedAt
                  ? new Date(friendlyDb.updatedAt).toLocaleString('fr-FR')
                  : 'En attente'}
              </strong>
            </span>
            <span className="font-mono text-[#64748B]">{friendlySizeKb} Ko</span>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <IconButton
              label="Relire depuis Firestore Amical"
              variant="surface"
              size="md"
              disabled={friendlyStatus.state === 'syncing'}
              onClick={onSyncFriendlyFromCloud}
            >
              <RefreshCw
                className={`w-4 h-4 ${
                  friendlyStatus.state === 'syncing' ? 'animate-spin' : ''
                }`}
              />
            </IconButton>
            <IconButton
              label="Forcer l'envoi du cache amical vers Firestore (A2F)"
              variant="gold"
              size="md"
              disabled={friendlyStatus.state === 'syncing'}
              onClick={() =>
                setPending2faAction({
                  variant: 'primary',
                  badgeLabel: 'Écriture Firebase · Base Amicale',
                  title: 'Synchroniser le cache amical vers Cloud Firestore ?',
                  subtitle:
                    'Les collections amicales sur Firestore seront alignées avec votre cache local actuel.',
                  itemLabel: `${friendlyDb.tournaments.length} sessions · ${friendlyDb.games.length} parties · ${friendlyDb.opponents.length} joueurs`,
                  details: [{ label: 'Compte UID', value: firebaseUid }],
                  confirmButtonLabel: 'Envoyer vers Firebase (A2F)',
                  successMessage:
                    'Cache local amical synchronisé vers Cloud Firestore.',
                  run: onPushFriendlyToCloud,
                })
              }
            >
              <UploadCloud className="w-4 h-4" />
            </IconButton>
            <IconButton
              label="Exporter la base Amicale en .JSON"
              variant="surface"
              size="md"
              onClick={() => {
                onExportBackupFile('friendly');
                showNotice('Export .JSON des Parties Amicales téléchargé.');
              }}
            >
              <Download className="w-4 h-4" />
            </IconButton>
          </div>
        </div>
      </div>

      {/* SECTION 2 : CORBEILLE DE SECOURS LOCALE */}
      <div className="bg-[#12161E] border border-[#222A36] rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-3 border-b border-[#222A36] pb-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[#F1F5F9] flex items-center gap-2">
              <ArchiveRestore className="w-4 h-4 text-[#E5A93C]" />
              Corbeille Locale ({deletedVault.length})
            </h2>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              Copie locale automatique de vos suppressions pour restauration en 1 clic vers Firebase.
            </p>
          </div>
          {deletedVault.length > 0 && (
            <IconButton
              label="Vider définitivement la corbeille locale (A2F)"
              variant="danger"
              size="sm"
              onClick={() =>
                setPending2faAction({
                  variant: 'danger',
                  badgeLabel: 'Suppression définitive · Corbeille',
                  title: 'Vider définitivement la corbeille locale ?',
                  subtitle:
                    'Tous les éléments supprimés conservés en secours local seront effacés définitivement après validation A2F.',
                  itemLabel: `${deletedVault.length} élément(s) dans la corbeille`,
                  details: [
                    {
                      label: 'Contenu',
                      value: `${deletedVault.length} élément(s) récupérables`,
                    },
                  ],
                  requireCheckbox: true,
                  checkboxLabel:
                    'Je comprends que ces copies de secours locales seront effacées définitivement.',
                  confirmButtonLabel: 'Vider avec A2F',
                  successMessage: 'Corbeille locale vidée.',
                  run: () => onClearDeletedVault(),
                })
              }
            >
              <Trash2 className="w-4 h-4" />
            </IconButton>
          )}
        </div>

        {deletedVault.length === 0 ? (
          <div className="p-6 text-center bg-[#0D1015] rounded-xl border border-[#222A36] text-xs text-[#64748B]">
            Aucun élément supprimé récemment.
          </div>
        ) : (
          <div className="divide-y divide-[#222A36] border border-[#222A36] rounded-xl overflow-hidden">
            {deletedVault.map((item) => {
              const isFide = item.ledger === 'fide';
              const typeLabel =
                item.itemType === 'tournament'
                  ? 'Tournoi'
                  : item.itemType === 'game'
                  ? 'Partie'
                  : item.itemType === 'opponent'
                  ? 'Joueur'
                  : item.itemType === 'interclub'
                  ? 'Interclub'
                  : 'Relevé Elo';

              return (
                <div
                  key={item.id}
                  className="p-4 bg-[#0D1015] hover:bg-[#181D27] flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                      <span
                        className={
                          isFide
                            ? 'text-emerald-400 font-bold'
                            : 'text-[#E5A93C] font-bold'
                        }
                      >
                        {isFide ? 'Base FIDE' : 'Base Amicale'}
                      </span>
                      <span className="text-[#475569]">·</span>
                      <span className="text-[#F1F5F9]">{typeLabel}</span>
                      <span className="text-[#475569]">·</span>
                      <span className="text-[#64748B]">
                        {new Date(item.deletedAt).toLocaleString('fr-FR')}
                      </span>
                    </div>
                    <div className="font-semibold text-[#F1F5F9] text-sm">
                      {item.label}
                    </div>
                    <div className="text-xs text-[#94A3B8]">{item.details}</div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <IconButton
                      label="Restaurer cette donnée dans Firebase"
                      variant="primary"
                      size="sm"
                      onClick={async () => {
                        await onRestoreDeletedItem(item);
                        showNotice(
                          `"${item.label}" a été restauré avec succès dans Firebase (${
                            isFide ? 'Classée FIDE' : 'Parties Amicales'
                          }).`
                        );
                      }}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </IconButton>
                    <IconButton
                      label="Retirer de la corbeille"
                      variant="ghost"
                      size="sm"
                      onClick={() => onRemoveDeletedItem(item.id)}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </IconButton>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* SECTION 3 : EXPLORATEUR DU CACHE LOCAL & POINTS DE RESTAURATION SÉLECTIVE */}
      <div className="bg-[#12161E] border border-[#222A36] rounded-xl p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#222A36] pb-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[#F1F5F9] flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-emerald-400" />
              Cache Local & Points de Restauration
            </h2>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              Créez des points de sauvegarde locaux ou restaurez sélectivement un tournoi, une partie ou un joueur vers Firebase.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <IconButton
              label="Créer un point de sauvegarde Base Classée FIDE"
              variant="primary"
              size="md"
              onClick={() => {
                onCreateSnapshot(
                  'fide',
                  'Sauvegarde manuelle Base Classée FIDE'
                );
                showNotice(
                  'Point de restauration local créé pour la Base Classée FIDE.'
                );
              }}
            >
              <Save className="w-4 h-4" />
            </IconButton>
            <IconButton
              label="Créer un point de sauvegarde Base Amicale"
              variant="gold"
              size="md"
              onClick={() => {
                onCreateSnapshot(
                  'friendly',
                  'Sauvegarde manuelle Base Amicale'
                );
                showNotice(
                  'Point de restauration local créé pour la Base Parties Amicales.'
                );
              }}
            >
              <Save className="w-4 h-4" />
            </IconButton>
          </div>
        </div>

        {snapshots.length > 0 && (
          <div className="space-y-3">
            <div className="text-[11px] font-mono font-semibold text-[#64748B] flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#E5A93C]" />
              Points de restauration ({snapshots.length})
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {snapshots.map((snap) => {
                const isSelected = selectedSnapshotId === snap.id;
                const isFide = snap.ledger === 'fide';
                return (
                  <div
                    key={snap.id}
                    className={`p-4 rounded-xl border transition-all flex flex-col justify-between gap-3 ${
                      isSelected
                        ? 'bg-[#181D27] border-[#E5A93C]/50'
                        : 'bg-[#0D1015] border-[#222A36]'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                        <span
                          className={
                            isFide
                              ? 'text-emerald-400 font-bold'
                              : 'text-[#E5A93C] font-bold'
                          }
                        >
                          {isFide ? 'Base Classée FIDE' : 'Base Amicale'}
                        </span>
                        <span className="text-[#64748B]">
                          {new Date(snap.createdAt).toLocaleString('fr-FR')}
                        </span>
                      </div>
                      <div className="font-semibold text-[#F1F5F9] text-sm">
                        {snap.reason}
                      </div>
                      <div className="text-xs font-mono text-[#94A3B8]">
                        {snap.summary}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-[#222A36]">
                      <IconButton
                        label={
                          isSelected
                            ? 'Fermer l’inspection'
                            : 'Inspecter ce point de sauvegarde'
                        }
                        variant={isSelected ? 'active' : 'surface'}
                        size="sm"
                        onClick={() =>
                          setSelectedSnapshotId(isSelected ? '' : snap.id)
                        }
                      >
                        {isSelected ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </IconButton>

                      <IconButton
                        label="Tout restaurer depuis ce snapshot (A2F)"
                        variant="primary"
                        size="sm"
                        onClick={() =>
                          setPending2faAction({
                            variant: 'danger',
                            badgeLabel: 'Restauration Snapshot · Protégée A2F',
                            title: 'Restaurer intégralement ce point de sauvegarde ?',
                            subtitle:
                              'Un snapshot automatique de l’état actuel sera créé juste avant la restauration, puis votre base Firebase sera restaurée à cet instant.',
                            itemLabel: snap.reason,
                            details: [
                              {
                                label: 'Date du snapshot',
                                value: new Date(snap.createdAt).toLocaleString(
                                  'fr-FR'
                                ),
                              },
                              { label: 'Contenu', value: snap.summary },
                            ],
                            requireCheckbox: true,
                            checkboxLabel:
                              'Je confirme vouloir restaurer ma base Firebase à ce point de sauvegarde.',
                            confirmButtonLabel: 'Restaurer avec A2F',
                            successMessage: `Point de restauration du ${new Date(
                              snap.createdAt
                            ).toLocaleString('fr-FR')} restauré intégralement.`,
                            run: () => onRestoreFullSnapshot(snap),
                          })
                        }
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </IconButton>

                      <IconButton
                        label="Supprimer ce point de sauvegarde"
                        variant="danger"
                        size="sm"
                        className="ml-auto"
                        onClick={() => {
                          if (selectedSnapshotId === snap.id) {
                            setSelectedSnapshotId('');
                          }
                          onDeleteSnapshot(snap.id);
                        }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </IconButton>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Inspecteur granulaire du cache local */}
        <div className="p-4 bg-[#0D1015] border border-[#222A36] rounded-xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-mono font-semibold text-emerald-400">
                Inspecteur de contenu local
              </div>
              <div className="text-sm font-semibold text-[#F1F5F9] mt-0.5">
                {inspectedSource.label}
              </div>
            </div>

            {!selectedSnapshot && (
              <div className="flex items-center gap-1.5">
                <IconButton
                  label="Inspecter le cache FIDE"
                  variant={inspectorLedger === 'fide' ? 'active' : 'surface'}
                  size="sm"
                  onClick={() => setInspectorLedger('fide')}
                >
                  <Trophy className="w-3.5 h-3.5" />
                </IconButton>
                <IconButton
                  label="Inspecter le cache Amical"
                  variant={inspectorLedger === 'friendly' ? 'gold' : 'surface'}
                  size="sm"
                  onClick={() => setInspectorLedger('friendly')}
                >
                  <Coffee className="w-3.5 h-3.5" />
                </IconButton>
              </div>
            )}
          </div>

          {selectedSnapshot && (
            <div className="flex flex-wrap items-center gap-2 p-3 bg-[#07090C] border border-[#263040] rounded-xl text-xs">
              <span className="font-semibold text-[#94A3B8] mr-1">
                Restauration ciblée :
              </span>
              <IconButton
                label={`Restaurer uniquement les Tournois (${inspectedSource.tournaments.length}) (A2F)`}
                variant="surface"
                size="sm"
                badge={inspectedSource.tournaments.length}
                onClick={() =>
                  setPending2faAction({
                    variant: 'primary',
                    badgeLabel: 'Restauration sélective · Tournois',
                    title: 'Restaurer uniquement les tournois de ce snapshot ?',
                    subtitle:
                      'Un snapshot de secours de vos données actuelles sera créé avant d’appliquer la restauration.',
                    itemLabel: `${inspectedSource.tournaments.length} tournoi(s)`,
                    details: [
                      {
                        label: 'Snapshot source',
                        value: new Date(
                          selectedSnapshot.createdAt
                        ).toLocaleString('fr-FR'),
                      },
                    ],
                    confirmButtonLabel: 'Restaurer Tournois (A2F)',
                    successMessage:
                      'Les tournois de ce point de sauvegarde ont été restaurés.',
                    run: () =>
                      onRestoreSelectiveFromSnapshot(
                        selectedSnapshot,
                        'tournaments'
                      ),
                  })
                }
              >
                <Trophy className="w-3.5 h-3.5" />
              </IconButton>
              <IconButton
                label={`Restaurer uniquement les Parties (${inspectedSource.games.length}) (A2F)`}
                variant="surface"
                size="sm"
                badge={inspectedSource.games.length}
                onClick={() =>
                  setPending2faAction({
                    variant: 'primary',
                    badgeLabel: 'Restauration sélective · Parties',
                    title: 'Restaurer uniquement les parties de ce snapshot ?',
                    subtitle:
                      'Un snapshot de secours de vos données actuelles sera créé avant d’appliquer la restauration.',
                    itemLabel: `${inspectedSource.games.length} partie(s)`,
                    details: [
                      {
                        label: 'Snapshot source',
                        value: new Date(
                          selectedSnapshot.createdAt
                        ).toLocaleString('fr-FR'),
                      },
                    ],
                    confirmButtonLabel: 'Restaurer Parties (A2F)',
                    successMessage:
                      'Les parties de ce point de sauvegarde ont été restaurées.',
                    run: () =>
                      onRestoreSelectiveFromSnapshot(selectedSnapshot, 'games'),
                  })
                }
              >
                <Swords className="w-3.5 h-3.5" />
              </IconButton>
              <IconButton
                label={`Restaurer uniquement les Joueurs (${inspectedSource.opponents.length}) (A2F)`}
                variant="surface"
                size="sm"
                badge={inspectedSource.opponents.length}
                onClick={() =>
                  setPending2faAction({
                    variant: 'primary',
                    badgeLabel: 'Restauration sélective · Joueurs',
                    title: 'Restaurer uniquement les joueurs de ce snapshot ?',
                    subtitle:
                      'Un snapshot de secours de vos données actuelles sera créé avant d’appliquer la restauration.',
                    itemLabel: `${inspectedSource.opponents.length} joueur(s)`,
                    details: [
                      {
                        label: 'Snapshot source',
                        value: new Date(
                          selectedSnapshot.createdAt
                        ).toLocaleString('fr-FR'),
                      },
                    ],
                    confirmButtonLabel: 'Restaurer Joueurs (A2F)',
                    successMessage:
                      'Les joueurs de ce point de sauvegarde ont été restaurés.',
                    run: () =>
                      onRestoreSelectiveFromSnapshot(
                        selectedSnapshot,
                        'opponents'
                      ),
                  })
                }
              >
                <Users className="w-3.5 h-3.5" />
              </IconButton>
            </div>
          )}

          {/* Onglets : Parties / Tournois / Joueurs du cache */}
          <div className="flex items-center gap-2">
            <IconButton
              label={`Parties en cache (${inspectedSource.games.length})`}
              variant={inspectorTab === 'games' ? 'active' : 'surface'}
              size="sm"
              badge={inspectedSource.games.length}
              onClick={() => setInspectorTab('games')}
            >
              <Swords className="w-3.5 h-3.5" />
            </IconButton>
            <IconButton
              label={`Tournois en cache (${inspectedSource.tournaments.length})`}
              variant={inspectorTab === 'tournaments' ? 'active' : 'surface'}
              size="sm"
              badge={inspectedSource.tournaments.length}
              onClick={() => setInspectorTab('tournaments')}
            >
              <Trophy className="w-3.5 h-3.5" />
            </IconButton>
            <IconButton
              label={`Joueurs en cache (${inspectedSource.opponents.length})`}
              variant={inspectorTab === 'opponents' ? 'active' : 'surface'}
              size="sm"
              badge={inspectedSource.opponents.length}
              onClick={() => setInspectorTab('opponents')}
            >
              <Users className="w-3.5 h-3.5" />
            </IconButton>
          </div>

          <div className="max-h-72 overflow-y-auto divide-y divide-[#222A36] bg-[#07090C] border border-[#222A36] rounded-xl">
            {inspectorTab === 'games' &&
              (inspectedSource.games.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#64748B]">
                  Aucune partie dans ce cache.
                </div>
              ) : (
                inspectedSource.games.map((g) => (
                  <div
                    key={g.id}
                    className="p-3.5 flex items-center justify-between gap-3 text-xs hover:bg-[#181D27]"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-[#F1F5F9]">
                        Ronde {g.round} vs{' '}
                        {formatPlayerNameLastFirst(g.opponentName)}
                      </span>
                      <span className="text-[#64748B] ml-2 font-mono">
                        {g.tournamentName} · {g.datePlayed}
                      </span>
                    </div>
                    <IconButton
                      label="Restaurer / synchroniser cette partie"
                      variant="surface"
                      size="xs"
                      onClick={async () => {
                        await onRestoreSingleEntity(
                          inspectedSource.ledger,
                          'game',
                          g
                        );
                        showNotice(
                          `La partie contre ${formatPlayerNameLastFirst(
                            g.opponentName
                          )} a été restaurée / ré-appliquée.`
                        );
                      }}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </IconButton>
                  </div>
                ))
              ))}

            {inspectorTab === 'tournaments' &&
              (inspectedSource.tournaments.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#64748B]">
                  Aucun tournoi dans ce cache.
                </div>
              ) : (
                inspectedSource.tournaments.map((t) => (
                  <div
                    key={t.id}
                    className="p-3.5 flex items-center justify-between gap-3 text-xs hover:bg-[#181D27]"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-[#F1F5F9]">{t.name}</span>
                      <span className="text-[#64748B] ml-2 font-mono">
                        {t.location} · {t.startDate}
                      </span>
                    </div>
                    <IconButton
                      label="Restaurer ce tournoi"
                      variant="surface"
                      size="xs"
                      onClick={async () => {
                        await onRestoreSingleEntity(
                          inspectedSource.ledger,
                          'tournament',
                          t
                        );
                        showNotice(
                          `Le tournoi "${t.name}" a été restauré / ré-appliqué.`
                        );
                      }}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </IconButton>
                  </div>
                ))
              ))}

            {inspectorTab === 'opponents' &&
              (inspectedSource.opponents.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#64748B]">
                  Aucun joueur dans ce cache.
                </div>
              ) : (
                inspectedSource.opponents.map((o) => (
                  <div
                    key={o.id}
                    className="p-3.5 flex items-center justify-between gap-3 text-xs hover:bg-[#181D27]"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-[#F1F5F9]">
                        {formatPlayerNameLastFirst(o.name)}
                      </span>
                      <span className="font-mono text-[#94A3B8] ml-2">
                        Std{' '}
                        {isOpponentEloUnknownForCadence(o, 'Standard')
                          ? '?'
                          : getOpponentEloForCadence(o, 'Standard')}{' '}
                        · Rap{' '}
                        {isOpponentEloUnknownForCadence(o, 'Rapid')
                          ? '?'
                          : getOpponentEloForCadence(o, 'Rapid')}{' '}
                        · Blz{' '}
                        {isOpponentEloUnknownForCadence(o, 'Blitz')
                          ? '?'
                          : getOpponentEloForCadence(o, 'Blitz')}
                      </span>
                    </div>
                    <IconButton
                      label="Restaurer ce joueur"
                      variant="surface"
                      size="xs"
                      onClick={async () => {
                        await onRestoreSingleEntity(
                          inspectedSource.ledger,
                          'opponent',
                          o
                        );
                        showNotice(
                          `Le joueur "${formatPlayerNameLastFirst(
                            o.name
                          )}" a été restauré.`
                        );
                      }}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </IconButton>
                  </div>
                ))
              ))}
          </div>
        </div>
      </div>

      {/* SECTION 4 : ASSISTANT OPTIONNEL DE MIGRATION DEPUIS L'ANCIEN JSONBIN */}
      <div className="bg-[#12161E] border border-[#222A36] rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-[#F1F5F9] flex items-center gap-2">
              <Database className="w-4 h-4 text-[#E5A93C]" />
              Migration ponctuelle depuis l’ancien JSONBin vers Firebase
            </h2>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              Récupérez en 1 clic vos anciennes parties, tournois, joueurs et relevés Elo stockés sur JSONBin pour les transférer vers Cloud Firestore.
            </p>
          </div>
          <IconButton
            label={
              showLegacyMigration
                ? 'Masquer l’assistant de migration'
                : 'Ouvrir l’assistant de migration JSONBin'
            }
            variant="surface"
            size="sm"
            onClick={() => setShowLegacyMigration((prev) => !prev)}
          >
            {showLegacyMigration ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </IconButton>
        </div>

        {showLegacyMigration && (
          <div className="space-y-4 pt-3 border-t border-[#222A36]">
            {migrationError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 font-mono">
                {migrationError}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="p-4 bg-[#0D1015] border border-[#222A36] rounded-xl space-y-3">
                <div className="text-[11px] font-mono font-semibold text-emerald-400">
                  Ancien JSONBin #1 (Classé FIDE)
                </div>
                <div>
                  <label className="block font-semibold text-[#CBD5E1] mb-1">
                    ID du Bin Classé
                  </label>
                  <input
                    type="text"
                    value={legacyFideBinId}
                    onChange={(e) => setLegacyFideBinId(e.target.value)}
                    className="w-full px-3 py-2 bg-[#07090C] border border-[#263040] rounded-xl font-mono text-xs text-[#F1F5F9] focus:outline-none focus:border-[#E5A93C]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#CBD5E1] mb-1">
                    X-Master-Key
                  </label>
                  <div className="relative">
                    <KeyRound className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      value={legacyFideKey}
                      onChange={(e) => setLegacyFideKey(e.target.value)}
                      className="w-full pl-8 pr-3 py-2 bg-[#07090C] border border-[#263040] rounded-xl font-mono text-xs text-[#F1F5F9] focus:outline-none focus:border-[#E5A93C]"
                    />
                  </div>
                </div>
              </div>

              <div className="p-4 bg-[#0D1015] border border-[#222A36] rounded-xl space-y-3">
                <div className="text-[11px] font-mono font-semibold text-[#E5A93C]">
                  Ancien JSONBin #2 (Parties Amicales)
                </div>
                <div>
                  <label className="block font-semibold text-[#CBD5E1] mb-1">
                    ID du Bin Amical
                  </label>
                  <input
                    type="text"
                    value={legacyFriendlyBinId}
                    onChange={(e) => setLegacyFriendlyBinId(e.target.value)}
                    className="w-full px-3 py-2 bg-[#07090C] border border-[#263040] rounded-xl font-mono text-xs text-[#F1F5F9] focus:outline-none focus:border-[#E5A93C]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#CBD5E1] mb-1">
                    X-Master-Key Amical
                  </label>
                  <div className="relative">
                    <KeyRound className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      value={legacyFriendlyKey}
                      onChange={(e) => setLegacyFriendlyKey(e.target.value)}
                      className="w-full pl-8 pr-3 py-2 bg-[#07090C] border border-[#263040] rounded-xl font-mono text-xs text-[#F1F5F9] focus:outline-none focus:border-[#E5A93C]"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="button"
                disabled={isMigratingLegacy}
                onClick={() => handleRunLegacyMigration('merge')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <UploadCloud className="w-4 h-4" />
                <span>
                  {isMigratingLegacy
                    ? 'Migration vers Firestore en cours...'
                    : 'Importer & fusionner depuis JSONBin vers Firebase'}
                </span>
              </button>

              <button
                type="button"
                disabled={isMigratingLegacy}
                onClick={() =>
                  setPending2faAction({
                    variant: 'danger',
                    badgeLabel: 'Migration intégrale · JSONBin → Firebase',
                    title: 'Remplacer toute la base Firebase par les anciens JSONBin ?',
                    subtitle:
                      'Un snapshot automatique de votre base Firebase actuelle sera créé avant le remplacement.',
                    itemLabel: `Bin FIDE ${legacyFideBinId} + Bin Amical ${legacyFriendlyBinId}`,
                    details: [
                      { label: 'Bin #1 FIDE', value: legacyFideBinId },
                      { label: 'Bin #2 Amical', value: legacyFriendlyBinId },
                    ],
                    requireCheckbox: true,
                    checkboxLabel:
                      'Je confirme vouloir remplacer mes données Firebase actuelles par le contenu des anciens JSONBin.',
                    confirmButtonLabel: 'Migrer & Remplacer (A2F)',
                    successMessage:
                      'Migration complète depuis JSONBin vers Cloud Firestore terminée.',
                    run: () => handleRunLegacyMigration('replace'),
                  })
                }
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-200 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Importer en remplaçant tout (A2F)</span>
              </button>
            </div>
          </div>
        )}
      </div>

      <TwoFactorChallengeModal
        isOpen={Boolean(pending2faAction)}
        variant={pending2faAction?.variant || 'primary'}
        badgeLabel={pending2faAction?.badgeLabel || 'Action sensible · A2F'}
        title={pending2faAction?.title || ''}
        subtitle={pending2faAction?.subtitle || ''}
        itemLabel={pending2faAction?.itemLabel || ''}
        details={pending2faAction?.details}
        requireCheckbox={pending2faAction?.requireCheckbox}
        checkboxLabel={pending2faAction?.checkboxLabel}
        confirmLabel={pending2faAction?.confirmButtonLabel}
        twoFactorAuth={fideDb.profile.twoFactorAuth}
        accountName={fideDb.profile.displayName}
        onUpdateTwoFactorAuth={onUpdateTwoFactorAuth}
        onCancel={() => setPending2faAction(null)}
        onVerifiedConfirm={async () => {
          if (!pending2faAction) return;
          const act = pending2faAction;
          await act.run();
          setPending2faAction(null);
          showNotice(act.successMessage);
        }}
      />
    </div>
  );
};
