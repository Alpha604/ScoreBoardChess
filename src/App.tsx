/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  AlertCircle,
  ArrowUpRight,
  Coffee,
  Crown,
  Database,
  Download,
  Flame,
  LayoutDashboard,
  Lock,
  LogOut,
  MoreHorizontal,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Swords,
  TrendingUp,
  Trophy,
  Unlock,
  UploadCloud,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import firebaseConfig from '../firebase-applet-config.json';
import { EloEvolutionChart } from './components/EloEvolutionChart';
import { FederationFlag } from './components/FederationFlag';
import { FriendlySection } from './components/FriendlySection';
import { GamesSection } from './components/GamesSection';
import { IconButton } from './components/IconButton';
import { LoginSection } from './components/LoginSection';
import { PlayersSection } from './components/PlayersSection';
import { ProfileModal } from './components/ProfileModal';
import { SettingsSection } from './components/SettingsSection';
import { StatisticsSection } from './components/StatisticsSection';
import { TournamentsSection } from './components/TournamentsSection';
import { TwoFactorChallengeModal } from './components/TwoFactorChallengeModal';
import { auth } from './firebase';
import {
  createEmptyKnownSets,
  FirestoreKnownSets,
  subscribeToUserLedgers,
  syncFideLedgerToFirestore,
  syncFriendlyLedgerToFirestore,
} from './services/firebaseLedgerService';
import {
  addDeletedItemToVault,
  clearDeletedVault,
  clearTwoFactorVerified,
  createAutoSnapshotIfSignificant,
  createEmptyDatabase,
  createEmptyFriendlyDatabase,
  createLocalSnapshot,
  deduplicateOpponents,
  DeletedVaultItem,
  deleteLocalSnapshot,
  detectSuspiciousFideDataDrop,
  detectSuspiciousFriendlyDataDrop,
  fetchLegacyJsonBinForMigration,
  FideLedgerDatabase,
  FriendlyLedgerDatabase,
  getDeletedVaultItems,
  getLastBackupExportAt,
  getLocalSnapshots,
  getPendingSyncState,
  getReadOnlyLockState,
  isTwoFactorVerifiedForUid,
  LedgerSyncStatus,
  loadFriendlyLocalCache,
  loadLocalCache,
  LocalSnapshotItem,
  markBackupExportedNow,
  mergeFideDatabases,
  mergeFriendlyDatabases,
  ParsedBackupFile,
  PendingSyncState,
  removeDeletedItemFromVault,
  saveFriendlyLocalCache,
  saveLocalCache,
  saveReadOnlyLockState,
  setPendingSyncForLedger,
  syncOpponentsWithGames,
} from './services/ledgerStorageService';
import {
  FideGame,
  MonthlyRatingRecord,
  OpponentPlayer,
  PlayerProfile,
  Tournament,
  TwoFactorAuthConfig,
} from './types/fide';
import { calculateFidePerformanceRating } from './utils/fideMath';
import {
  formatPlayerNameDisplay,
  formatPlayerNameLastFirst,
  hasQuestionMarkName,
  isOpponentEloUnknownForCadence,
  sanitizeFideGamePayload,
  sanitizeMonthlyRatingPayload,
  sanitizeOpponentPayload,
  sanitizePlayerProfilePayload,
  sanitizeTournamentPayload,
} from './utils/fideValidation';
import {
  buildSampleFideLedgerDatabase,
  buildSampleFriendlyLedgerDatabase,
} from './utils/seedData';

type ActiveTab =
  | 'dashboard'
  | 'tournaments'
  | 'games'
  | 'players'
  | 'statistics'
  | 'friendly'
  | 'settings';

export default function App() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [twoFactorVerified, setTwoFactorVerified] = useState<boolean>(false);
  const [syncNonce, setSyncNonce] = useState<number>(0);
  const [initialLoadComplete, setInitialLoadComplete] = useState<boolean>(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [isMobileMoreOpen, setIsMobileMoreOpen] = useState(false);
  const [selectedTournamentFilter, setSelectedTournamentFilter] = useState<string>('');
  const [selectedOpponentId, setSelectedOpponentId] = useState<string | null>(null);
  const [inspectedGame, setInspectedGame] = useState<FideGame | null>(null);

  // Sauvegarde en mémoire de l'éventuel cache local pré-existant (utile pour migration 1-clic)
  const initialLocalBackupRef = useRef<{
    fide: FideLedgerDatabase | null;
    friendly: FriendlyLedgerDatabase | null;
  }>({
    fide: loadLocalCache(),
    friendly: loadFriendlyLocalCache(),
  });

  // Base #1 : Parties Classées FIDE
  const [dbState, setDbState] = useState<FideLedgerDatabase>(() => {
    return loadLocalCache() || createEmptyDatabase();
  });

  // Base #2 : Parties Amicales (100% Indépendante)
  const [friendlyDbState, setFriendlyDbState] = useState<FriendlyLedgerDatabase>(() => {
    return loadFriendlyLocalCache() || createEmptyFriendlyDatabase();
  });

  // Statuts des 2 bases Cloud Firestore (temps réel)
  const [fideStatus, setFideStatus] = useState<LedgerSyncStatus>(() => ({
    targetLabel: `Firestore · ${firebaseConfig.projectId}`,
    state: loadLocalCache() ? 'local_cache' : 'idle',
    lastSyncedAt: loadLocalCache()?.updatedAt || null,
    lastError: null,
    readsCount: 0,
    writesCount: 0,
  }));

  const [friendlyStatus, setFriendlyStatus] = useState<LedgerSyncStatus>(() => ({
    targetLabel: `Firestore Amical · ${firebaseConfig.projectId}`,
    state: loadFriendlyLocalCache() ? 'local_cache' : 'idle',
    lastSyncedAt: loadFriendlyLocalCache()?.updatedAt || null,
    lastError: null,
    readsCount: 0,
    writesCount: 0,
  }));

  // Cache local : Corbeille de secours, Points de restauration & Garde-fous
  const [deletedVault, setDeletedVault] = useState<DeletedVaultItem[]>(() =>
    getDeletedVaultItems()
  );
  const [snapshots, setSnapshots] = useState<LocalSnapshotItem[]>(() =>
    getLocalSnapshots()
  );
  const [pendingSync, setPendingSync] = useState<PendingSyncState>(() =>
    getPendingSyncState()
  );
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(() =>
    getLastBackupExportAt()
  );
  const [isReadOnlyLock, setIsReadOnlyLock] = useState<boolean>(() =>
    getReadOnlyLockState()
  );
  const [undoToast, setUndoToast] = useState<{
    item: DeletedVaultItem;
    message: string;
  } | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  const [suspiciousWriteChallenge, setSuspiciousWriteChallenge] = useState<{
    title: string;
    subtitle: string;
    itemLabel: string;
    details: { label: string; value: string }[];
    onConfirm: () => Promise<void>;
  } | null>(null);

  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [isSyncingFriendly, setIsSyncingFriendly] = useState<boolean>(false);
  const [isMigratingLegacy, setIsMigratingLegacy] = useState<boolean>(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState<boolean>(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const knownSetsRef = useRef<FirestoreKnownSets>(createEmptyKnownSets());
  const prevSyncedFideRef = useRef<FideLedgerDatabase | null>(null);
  const prevSyncedFriendlyRef = useRef<FriendlyLedgerDatabase | null>(null);
  const currentUid = firebaseUser?.uid || 'default_player';

  const profile = dbState.profile;
  const opponents = dbState.opponents || [];
  const tournaments = dbState.tournaments || [];
  const games = dbState.games || [];
  const ratingHistory = dbState.ratingHistory || [];

  const triggerUndoToast = useCallback(
    (item: DeletedVaultItem | undefined, message: string) => {
      if (!item) return;
      if (undoTimerRef.current) {
        window.clearTimeout(undoTimerRef.current);
      }
      setUndoToast({ item, message });
      undoTimerRef.current = window.setTimeout(() => {
        setUndoToast(null);
      }, 12000);
    },
    []
  );

  const handleToggleReadOnlyLock = useCallback(() => {
    setIsReadOnlyLock((prev) => {
      const next = !prev;
      saveReadOnlyLockState(next);
      if (!next) {
        setErrorBanner((err) =>
          err && err.includes('Lecture seule') ? null : err
        );
      }
      return next;
    });
  }, []);

  // Protection navigateur contre la fermeture d'onglet pendant un envoi ou si des modifs attendent le Cloud
  useEffect(() => {
    const hasUnsynced =
      isSyncing ||
      isSyncingFriendly ||
      pendingSync.fide.pending ||
      pendingSync.friendly.pending;
    if (!hasUnsynced) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isSyncing, isSyncingFriendly, pendingSync]);

  // Écoute de l'authentification Firebase
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setTwoFactorVerified(user ? isTwoFactorVerifiedForUid(user.uid) : false);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // Abonnements temps réel Firestore (`onSnapshot`) sur les 8 collections dès que Auth + A2F sont validés
  useEffect(() => {
    if (!authReady || !firebaseUser || !twoFactorVerified) return;

    const uid = firebaseUser.uid;
    const loadedStreams = new Set<string>();
    setIsLoading(true);
    setInitialLoadComplete(false);
    setFideStatus((prev) => ({
      ...prev,
      targetLabel: firebaseUser.email || uid,
      state: 'syncing',
      lastError: null,
    }));
    setFriendlyStatus((prev) => ({
      ...prev,
      targetLabel: `Amical · ${firebaseUser.email || uid}`,
      state: 'syncing',
      lastError: null,
    }));

    const markStreamLoaded = (streamName: string) => {
      loadedStreams.add(streamName);
      if (loadedStreams.size >= 8) {
        setInitialLoadComplete(true);
        setIsLoading(false);
      }
    };

    const unsub = subscribeToUserLedgers(uid, knownSetsRef.current, {
      onProfile: (remoteProfile) => {
        markStreamLoaded('profile');
        setDbState((prev) => {
          const nextProfile = remoteProfile || { ...prev.profile, uid };
          const next = { ...prev, profile: nextProfile };
          prevSyncedFideRef.current = next;
          return next;
        });
        setFideStatus((prev) => ({
          ...prev,
          state: 'synced',
          lastSyncedAt: new Date().toISOString(),
          lastError: null,
          readsCount: prev.readsCount + 1,
        }));
      },
      onOpponents: (remoteOpponents) => {
        markStreamLoaded('opponents');
        setDbState((prev) => {
          const next = {
            ...prev,
            updatedAt: new Date().toISOString(),
            opponents: syncOpponentsWithGames(remoteOpponents, prev.games),
          };
          prevSyncedFideRef.current = next;
          if (
            next.tournaments.length > 0 ||
            next.games.length > 0 ||
            next.opponents.length > 0 ||
            next.ratingHistory.length > 0
          ) {
            saveLocalCache(next);
          }
          return next;
        });
      },
      onTournaments: (remoteTournaments) => {
        markStreamLoaded('tournaments');
        setDbState((prev) => {
          const next = {
            ...prev,
            updatedAt: new Date().toISOString(),
            tournaments: remoteTournaments,
          };
          prevSyncedFideRef.current = next;
          if (
            next.tournaments.length > 0 ||
            next.games.length > 0 ||
            next.ratingHistory.length > 0
          ) {
            saveLocalCache(next);
          }
          return next;
        });
      },
      onGames: (remoteGames) => {
        markStreamLoaded('games');
        setDbState((prev) => {
          const next = {
            ...prev,
            updatedAt: new Date().toISOString(),
            games: remoteGames,
            opponents: syncOpponentsWithGames(prev.opponents, remoteGames),
          };
          prevSyncedFideRef.current = next;
          if (
            next.tournaments.length > 0 ||
            next.games.length > 0 ||
            next.ratingHistory.length > 0
          ) {
            saveLocalCache(next);
          }
          return next;
        });
        setFideStatus((prev) => ({
          ...prev,
          state: 'synced',
          lastSyncedAt: new Date().toISOString(),
          readsCount: prev.readsCount + 1,
        }));
      },
      onRatingHistory: (remoteRatings) => {
        markStreamLoaded('ratingHistory');
        setDbState((prev) => {
          const next = {
            ...prev,
            updatedAt: new Date().toISOString(),
            ratingHistory: remoteRatings,
          };
          prevSyncedFideRef.current = next;
          if (
            next.tournaments.length > 0 ||
            next.games.length > 0 ||
            next.ratingHistory.length > 0
          ) {
            saveLocalCache(next);
          }
          return next;
        });
      },
      onFriendlyOpponents: (remoteOpps) => {
        markStreamLoaded('friendlyOpponents');
        setFriendlyDbState((prev) => {
          const next = {
            ...prev,
            updatedAt: new Date().toISOString(),
            opponents: syncOpponentsWithGames(remoteOpps, prev.games),
          };
          prevSyncedFriendlyRef.current = next;
          if (next.tournaments.length > 0 || next.games.length > 0) {
            saveFriendlyLocalCache(next);
          }
          return next;
        });
      },
      onFriendlyTournaments: (remoteTournaments) => {
        markStreamLoaded('friendlyTournaments');
        setFriendlyDbState((prev) => {
          const next = {
            ...prev,
            updatedAt: new Date().toISOString(),
            tournaments: remoteTournaments,
          };
          prevSyncedFriendlyRef.current = next;
          if (next.tournaments.length > 0 || next.games.length > 0) {
            saveFriendlyLocalCache(next);
          }
          return next;
        });
      },
      onFriendlyGames: (remoteGames) => {
        markStreamLoaded('friendlyGames');
        setFriendlyDbState((prev) => {
          const next = {
            ...prev,
            updatedAt: new Date().toISOString(),
            games: remoteGames,
            opponents: syncOpponentsWithGames(prev.opponents, remoteGames),
          };
          prevSyncedFriendlyRef.current = next;
          if (next.tournaments.length > 0 || next.games.length > 0) {
            saveFriendlyLocalCache(next);
          }
          return next;
        });
        setFriendlyStatus((prev) => ({
          ...prev,
          state: 'synced',
          lastSyncedAt: new Date().toISOString(),
          lastError: null,
          readsCount: prev.readsCount + 1,
        }));
      },
      onError: (err, path) => {
        setIsLoading(false);
        setInitialLoadComplete(true);
        let displayMsg = err.message;
        try {
          const parsed = JSON.parse(err.message);
          displayMsg = `Firestore (${parsed.operationType} · ${parsed.path || path}) : ${parsed.error}`;
        } catch {
          // Keep raw
        }
        setErrorBanner(displayMsg);
        if (path.startsWith('friendly')) {
          setFriendlyStatus((prev) => ({
            ...prev,
            state: 'error',
            lastError: displayMsg,
          }));
        } else {
          setFideStatus((prev) => ({
            ...prev,
            state: 'error',
            lastError: displayMsg,
          }));
        }
      },
    });

    return () => unsub();
  }, [authReady, firebaseUser, twoFactorVerified, syncNonce]);

  const refreshFromFirestore = useCallback(
    async (scope: 'fide' | 'friendly' | 'all' = 'all') => {
      if (!firebaseUser) return;
      if ((scope === 'fide' || scope === 'all') && getPendingSyncState().fide.pending) {
        setErrorBanner(
          'Des modifications FIDE locales attendent encore l’envoi vers Firebase. Utilisez « Réessayer l’envoi Firebase ».'
        );
        return;
      }
      if (
        (scope === 'friendly' || scope === 'all') &&
        getPendingSyncState().friendly.pending
      ) {
        setErrorBanner(
          'Des modifications amicales locales attendent encore l’envoi vers Firebase. Utilisez « Réessayer l’envoi Firebase ».'
        );
        return;
      }
      setSyncNonce((n) => n + 1);
    },
    [firebaseUser]
  );

  // Sauvegarde Cloud Firestore Base FIDE (#1) avec Verrou Lecture Seule + Garde-fou Anti-Perte
  const persistUpdate = async (
    nextDb: FideLedgerDatabase,
    options?: {
      skipAutoCreateOpponentsFromGames?: boolean;
      allowSuspiciousDrop?: boolean;
      bypassReadOnlyLock?: boolean;
    }
  ) => {
    if (isReadOnlyLock && !options?.bypassReadOnlyLock) {
      const lockMsg =
        'Verrou Anti-Fausse Manip actif (Lecture seule) : déverrouillez le cadenas en haut pour modifier ou supprimer.';
      setErrorBanner(lockMsg);
      throw new Error(lockMsg);
    }
    if (!firebaseUser) {
      throw new Error('Session Firebase requise pour enregistrer.');
    }

    const finalOpponents = options?.skipAutoCreateOpponentsFromGames
      ? deduplicateOpponents(nextDb.opponents || [])
      : syncOpponentsWithGames(nextDb.opponents || [], nextDb.games || []);

    const updatedDb: FideLedgerDatabase = {
      ...nextDb,
      profile: { ...nextDb.profile, uid: firebaseUser.uid },
      opponents: finalOpponents,
    };

    if (!options?.allowSuspiciousDrop) {
      const dropCheck = detectSuspiciousFideDataDrop(dbState, updatedDb);
      if (dropCheck.isSuspicious) {
        setSnapshots(
          createAutoSnapshotIfSignificant(
            'fide',
            'Blocage anti-écrasement (chute de données)',
            dbState,
            true
          )
        );
        setSuspiciousWriteChallenge({
          title: 'Chute importante de données détectée — Confirmer ?',
          subtitle: `${dropCheck.reason} Un snapshot de secours a été créé automatiquement. Validez avec Microsoft Authenticator pour continuer.`,
          itemLabel: 'Protection Anti-Écrasement · Base Classée FIDE',
          details: dropCheck.details,
          onConfirm: () =>
            persistUpdate(updatedDb, {
              ...options,
              allowSuspiciousDrop: true,
              bypassReadOnlyLock: true,
            }),
        });
        return;
      }
    }

    setDbState(updatedDb);
    saveLocalCache(updatedDb);
    setIsSyncing(true);
    setErrorBanner(null);
    setFideStatus((prev) => ({
      ...prev,
      state: 'syncing',
      lastError: null,
    }));

    try {
      const { syncedDb, writesCount } = await syncFideLedgerToFirestore(
        firebaseUser.uid,
        updatedDb,
        prevSyncedFideRef.current,
        knownSetsRef.current
      );
      prevSyncedFideRef.current = syncedDb;
      setDbState(syncedDb);
      saveLocalCache(syncedDb);
      setPendingSync(setPendingSyncForLedger('fide', false));
      setSnapshots(
        createAutoSnapshotIfSignificant(
          'fide',
          'Sauvegarde auto après modification FIDE',
          syncedDb,
          false
        )
      );
      setFideStatus((prev) => ({
        ...prev,
        targetLabel: firebaseUser.email || firebaseUser.uid,
        state: 'synced',
        lastSyncedAt: syncedDb.updatedAt,
        lastError: null,
        writesCount: prev.writesCount + Math.max(1, writesCount),
      }));
    } catch (err) {
      let msg =
        err instanceof Error
          ? err.message
          : 'Erreur lors de la synchronisation Cloud Firestore (FIDE).';
      try {
        const parsed = JSON.parse(msg);
        msg = `Firestore (${parsed.operationType} · ${parsed.path || 'fide'}) : ${parsed.error}`;
      } catch {
        // Keep raw
      }
      setPendingSync(setPendingSyncForLedger('fide', true, msg));
      setSnapshots(
        createAutoSnapshotIfSignificant(
          'fide',
          'Sauvegarde locale (échec envoi Firebase)',
          updatedDb,
          true
        )
      );
      setErrorBanner(
        `${msg} — Vos modifications restent sauvegardées localement ; utilisez « Réessayer l’envoi Firebase ».`
      );
      setFideStatus((prev) => ({
        ...prev,
        state: 'error',
        lastError: msg,
      }));
    } finally {
      setIsSyncing(false);
    }
  };

  // Sauvegarde Cloud Firestore Base Amicale (#2 - 100% Indépendant)
  const persistFriendlyUpdate = async (
    nextFriendlyDb: FriendlyLedgerDatabase,
    options?: {
      skipAutoCreateOpponentsFromGames?: boolean;
      allowSuspiciousDrop?: boolean;
      bypassReadOnlyLock?: boolean;
    }
  ) => {
    if (isReadOnlyLock && !options?.bypassReadOnlyLock) {
      const lockMsg =
        'Verrou Anti-Fausse Manip actif (Lecture seule) : déverrouillez le cadenas en haut pour modifier ou supprimer.';
      setErrorBanner(lockMsg);
      throw new Error(lockMsg);
    }
    if (!firebaseUser) {
      throw new Error('Session Firebase requise pour enregistrer.');
    }

    const finalOpponents = options?.skipAutoCreateOpponentsFromGames
      ? deduplicateOpponents(nextFriendlyDb.opponents || [])
      : syncOpponentsWithGames(
          nextFriendlyDb.opponents || [],
          nextFriendlyDb.games || []
        );

    const updatedFriendlyDb: FriendlyLedgerDatabase = {
      ...nextFriendlyDb,
      ledgerType: 'friendly_chess_ledger',
      opponents: finalOpponents,
    };

    if (!options?.allowSuspiciousDrop) {
      const dropCheck = detectSuspiciousFriendlyDataDrop(
        friendlyDbState,
        updatedFriendlyDb
      );
      if (dropCheck.isSuspicious) {
        setSnapshots(
          createAutoSnapshotIfSignificant(
            'friendly',
            'Blocage anti-écrasement Amical',
            friendlyDbState,
            true
          )
        );
        setSuspiciousWriteChallenge({
          title: 'Chute importante détectée (Parties Amicales) — Confirmer ?',
          subtitle: `${dropCheck.reason} Un snapshot de secours a été créé automatiquement.`,
          itemLabel: 'Protection Anti-Écrasement · Base Amicale',
          details: dropCheck.details,
          onConfirm: () =>
            persistFriendlyUpdate(updatedFriendlyDb, {
              ...options,
              allowSuspiciousDrop: true,
              bypassReadOnlyLock: true,
            }),
        });
        return;
      }
    }

    setFriendlyDbState(updatedFriendlyDb);
    saveFriendlyLocalCache(updatedFriendlyDb);
    setIsSyncingFriendly(true);
    setErrorBanner(null);
    setFriendlyStatus((prev) => ({
      ...prev,
      state: 'syncing',
      lastError: null,
    }));

    try {
      const { syncedDb, writesCount } = await syncFriendlyLedgerToFirestore(
        firebaseUser.uid,
        updatedFriendlyDb,
        prevSyncedFriendlyRef.current,
        knownSetsRef.current
      );
      prevSyncedFriendlyRef.current = syncedDb;
      setFriendlyDbState(syncedDb);
      saveFriendlyLocalCache(syncedDb);
      setPendingSync(setPendingSyncForLedger('friendly', false));
      setSnapshots(
        createAutoSnapshotIfSignificant(
          'friendly',
          'Sauvegarde auto Amical',
          syncedDb,
          false
        )
      );
      setFriendlyStatus((prev) => ({
        ...prev,
        targetLabel: `Amical · ${firebaseUser.email || firebaseUser.uid}`,
        state: 'synced',
        lastSyncedAt: syncedDb.updatedAt,
        lastError: null,
        writesCount: prev.writesCount + Math.max(1, writesCount),
      }));
    } catch (err) {
      let msg =
        err instanceof Error
          ? err.message
          : 'Erreur lors de la synchronisation Cloud Firestore (Amical).';
      try {
        const parsed = JSON.parse(msg);
        msg = `Firestore (${parsed.operationType} · ${parsed.path || 'friendly'}) : ${parsed.error}`;
      } catch {
        // Keep raw
      }
      setPendingSync(setPendingSyncForLedger('friendly', true, msg));
      setSnapshots(
        createAutoSnapshotIfSignificant(
          'friendly',
          'Sauvegarde locale Amical (échec envoi Firebase)',
          updatedFriendlyDb,
          true
        )
      );
      setErrorBanner(
        `${msg} — Vos données amicales restent en sécurité en cache local.`
      );
      setFriendlyStatus((prev) => ({
        ...prev,
        state: 'error',
        lastError: msg,
      }));
    } finally {
      setIsSyncingFriendly(false);
    }
  };

  const handleAuthenticated = async (uid: string, authenticatedProfile: PlayerProfile) => {
    setTwoFactorVerified(true);
    setDbState((prev) => ({
      ...prev,
      profile: { ...authenticatedProfile, uid },
    }));
    setSyncNonce((n) => n + 1);
  };

  const handleLogout = async () => {
    clearTwoFactorVerified();
    knownSetsRef.current = createEmptyKnownSets();
    prevSyncedFideRef.current = null;
    prevSyncedFriendlyRef.current = null;
    setTwoFactorVerified(false);
    setInitialLoadComplete(false);
    await signOut(auth);
  };

  const handleMigrateFromLegacyJsonBin = async (params?: {
    fideBinId?: string;
    fideMasterKey?: string;
    friendlyBinId?: string;
    friendlyMasterKey?: string;
    mode?: 'merge' | 'replace';
  }): Promise<string> => {
    if (!firebaseUser) {
      throw new Error('Connectez-vous à Firebase avant de lancer la migration.');
    }
    const mode = params?.mode || 'merge';
    setIsMigratingLegacy(true);
    setErrorBanner(null);
    try {
      const legacy = await fetchLegacyJsonBinForMigration(
        params?.fideBinId,
        params?.fideMasterKey,
        params?.friendlyBinId,
        params?.friendlyMasterKey
      );

      setSnapshots(
        createAutoSnapshotIfSignificant(
          'fide',
          'Avant migration JSONBin → Firebase',
          dbState,
          true
        )
      );
      setSnapshots(
        createAutoSnapshotIfSignificant(
          'friendly',
          'Avant migration JSONBin Amical → Firebase',
          friendlyDbState,
          true
        )
      );

      const nextFide: FideLedgerDatabase =
        mode === 'replace'
          ? {
              ...legacy.fideDb,
              profile: {
                ...legacy.fideDb.profile,
                uid: firebaseUser.uid,
                twoFactorAuth:
                  dbState.profile.twoFactorAuth ??
                  legacy.fideDb.profile.twoFactorAuth,
              },
            }
          : mergeFideDatabases(dbState, legacy.fideDb).merged;

      const nextFriendly: FriendlyLedgerDatabase =
        mode === 'replace'
          ? legacy.friendlyDb
          : mergeFriendlyDatabases(friendlyDbState, legacy.friendlyDb).merged;

      await persistUpdate(nextFide, {
        allowSuspiciousDrop: mode === 'replace',
        bypassReadOnlyLock: true,
      });
      await persistFriendlyUpdate(nextFriendly, {
        allowSuspiciousDrop: mode === 'replace',
        bypassReadOnlyLock: true,
      });

      return `Migration JSONBin → Firebase réussie : ${legacy.fideDb.tournaments.length} tournoi(s), ${legacy.fideDb.games.length} partie(s) FIDE, ${legacy.fideDb.ratingHistory.length} mois Elo et ${legacy.friendlyDb.games.length} partie(s) amicale(s) importés.`;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Impossible de migrer depuis l’ancien JSONBin.';
      setErrorBanner(msg);
      throw err;
    } finally {
      setIsMigratingLegacy(false);
    }
  };

  const handleImportLocalCacheToFirebase = async () => {
    const cachedFide = initialLocalBackupRef.current.fide;
    const cachedFriendly = initialLocalBackupRef.current.friendly;
    if (cachedFide) {
      const mergedFide = mergeFideDatabases(dbState, cachedFide).merged;
      await persistUpdate(mergedFide, { bypassReadOnlyLock: true });
    }
    if (cachedFriendly) {
      const mergedFriendly = mergeFriendlyDatabases(
        friendlyDbState,
        cachedFriendly
      ).merged;
      await persistFriendlyUpdate(mergedFriendly, { bypassReadOnlyLock: true });
    }
  };

  // =========================================================
  // HANDLERS BASE #1 : PARTIES CLASSÉES FIDE
  // =========================================================

  const handleSaveProfile = async (input: Omit<PlayerProfile, 'uid'>) => {
    const cleanProfile = sanitizePlayerProfilePayload(currentUid, {
      ...input,
      twoFactorAuth: input.twoFactorAuth ?? profile.twoFactorAuth,
    });
    await persistUpdate({
      ...dbState,
      profile: cleanProfile,
    });
  };

  const handleUpdateTwoFactorAuth = async (
    next2fa: TwoFactorAuthConfig | undefined
  ) => {
    const updatedProfile = sanitizePlayerProfilePayload(currentUid, {
      ...profile,
      twoFactorAuth: next2fa,
    });
    await persistUpdate(
      {
        ...dbState,
        profile: updatedProfile,
      },
      { skipAutoCreateOpponentsFromGames: true }
    );
  };

  const handleSaveOpponent = async (
    input: Omit<OpponentPlayer, 'id'>,
    existingId?: string
  ) => {
    const clean = sanitizeOpponentPayload(input);
    const targetExisting = existingId
      ? opponents.find((o) => o.id === existingId)
      : opponents.find(
          (o) =>
            (clean.fideId && o.fideId === clean.fideId) ||
            (clean.ffeId && o.ffeId.toUpperCase() === clean.ffeId.toUpperCase()) ||
            formatPlayerNameLastFirst(o.name).toLowerCase() ===
              clean.name.toLowerCase()
        );

    const targetId = targetExisting?.id || existingId;
    const nextOpponents = targetId
      ? opponents.map((o) =>
          o.id === targetId ? { ...clean, id: targetId } : o
        )
      : [
          ...opponents,
          {
            ...clean,
            id: `opp_${Date.now().toString(36)}`,
          },
        ];

    const nextGames = targetExisting
      ? games.map((g) => {
          const isSameOpponent =
            (g.opponentId && g.opponentId === targetExisting.id) ||
            (targetExisting.fideId &&
              g.opponentFideId &&
              g.opponentFideId === targetExisting.fideId) ||
            (targetExisting.ffeId &&
              g.opponentFfeId &&
              g.opponentFfeId.toUpperCase() ===
                targetExisting.ffeId.toUpperCase()) ||
            g.opponentName.trim().toLowerCase() ===
              targetExisting.name.trim().toLowerCase() ||
            formatPlayerNameLastFirst(g.opponentName).toLowerCase() ===
              formatPlayerNameLastFirst(targetExisting.name).toLowerCase();

          if (!isSameOpponent) return g;
          return {
            ...g,
            opponentId: targetExisting.id,
            opponentName: clean.name,
            opponentFideId: clean.fideId || g.opponentFideId,
            opponentFfeId: clean.ffeId || g.opponentFfeId,
            opponentTitle: clean.title,
            opponentFederation: clean.federation || g.opponentFederation,
          };
        })
      : games;

    await persistUpdate(
      {
        ...dbState,
        opponents: nextOpponents,
        games: nextGames,
      },
      { skipAutoCreateOpponentsFromGames: true }
    );
  };

  const handleDeleteOpponent = async (id: string) => {
    const target = opponents.find((o) => o.id === id);
    setSnapshots(
      createAutoSnapshotIfSignificant(
        'fide',
        `Avant suppression joueur : ${target ? formatPlayerNameLastFirst(target.name) : id}`,
        dbState,
        true
      )
    );
    if (target) {
      const updatedVault = addDeletedItemToVault({
        ledger: 'fide',
        itemType: 'opponent',
        label: formatPlayerNameLastFirst(target.name),
        details: `Std ${target.standardElo || target.elo} · Rap ${
          target.rapidElo || target.elo
        } · Blz ${target.blitzElo || target.elo}`,
        data: target,
      });
      setDeletedVault(updatedVault);
      triggerUndoToast(
        updatedVault[0],
        `Joueur « ${formatPlayerNameLastFirst(target.name)} » supprimé`
      );
    }
    const nextOpponents = opponents.filter((o) => o.id !== id);
    await persistUpdate(
      {
        ...dbState,
        opponents: nextOpponents,
      },
      { skipAutoCreateOpponentsFromGames: true }
    );
  };

  const handleSaveTournament = async (
    input: Omit<Tournament, 'id' | 'ownerId'>,
    existingId?: string,
    initialGames?: Omit<
      FideGame,
      'id' | 'ownerId' | 'tournamentId' | 'tournamentName'
    >[]
  ) => {
    const clean = sanitizeTournamentPayload(currentUid, input);
    const newTournamentId = existingId || `t_${Date.now().toString(36)}`;
    const nextTournaments = existingId
      ? tournaments.map((t) =>
          t.id === existingId ? { ...clean, id: existingId } : t
        )
      : [
          ...tournaments,
          {
            ...clean,
            id: newTournamentId,
          },
        ];

    const createdGames: FideGame[] =
      !existingId && initialGames && initialGames.length > 0
        ? initialGames.map((dg, idx) => ({
            ...sanitizeFideGamePayload(currentUid, {
              ...dg,
              tournamentId: newTournamentId,
              tournamentName: clean.name,
            }),
            id: `g_${Date.now().toString(36)}_${idx}`,
          }))
        : [];

    const nextGames = existingId
      ? games.map((g) =>
          g.tournamentId === existingId
            ? {
                ...g,
                tournamentName: clean.name,
                timeControl: clean.timeControl,
              }
            : g
        )
      : [...games, ...createdGames];

    await persistUpdate({
      ...dbState,
      tournaments: nextTournaments,
      games: nextGames,
    });
  };

  const handleDeleteTournament = async (id: string) => {
    const target = tournaments.find((t) => t.id === id);
    const associatedGames = games.filter((g) => g.tournamentId === id);
    setSnapshots(
      createAutoSnapshotIfSignificant(
        'fide',
        `Avant suppression tournoi : ${target?.name || id}`,
        dbState,
        true
      )
    );
    if (target) {
      const updatedVault = addDeletedItemToVault({
        ledger: 'fide',
        itemType: 'tournament',
        label: target.name,
        details: `${target.location} · ${associatedGames.length} partie(s) associée(s)`,
        data: target,
        associatedGames,
      });
      setDeletedVault(updatedVault);
      triggerUndoToast(
        updatedVault[0],
        `Tournoi « ${target.name} » (${associatedGames.length} partie(s)) supprimé`
      );
    }
    const nextTournaments = tournaments.filter((t) => t.id !== id);
    const nextGames = games.filter((g) => g.tournamentId !== id);
    await persistUpdate({
      ...dbState,
      tournaments: nextTournaments,
      games: nextGames,
    });
  };

  const handleSaveGame = async (
    input: Omit<FideGame, 'id' | 'ownerId'>,
    existingId?: string
  ) => {
    const clean = sanitizeFideGamePayload(currentUid, input);
    const nextGames = existingId
      ? games.map((g) =>
          g.id === existingId ? { ...clean, id: existingId } : g
        )
      : [
          ...games,
          {
            ...clean,
            id: `g_${Date.now().toString(36)}`,
          },
        ];

    if (existingId && inspectedGame?.id === existingId) {
      setInspectedGame({ ...clean, id: existingId });
    }

    await persistUpdate({
      ...dbState,
      games: nextGames,
    });
  };

  const handleDeleteGame = async (id: string) => {
    const target = games.find((g) => g.id === id);
    setSnapshots(
      createAutoSnapshotIfSignificant(
        'fide',
        `Avant suppression partie vs ${target?.opponentName || id}`,
        dbState,
        true
      )
    );
    if (target) {
      const label = `Ronde ${target.round} vs ${formatPlayerNameLastFirst(
        target.opponentName
      )}`;
      const updatedVault = addDeletedItemToVault({
        ledger: 'fide',
        itemType: 'game',
        label,
        details: `${target.tournamentName} (${target.datePlayed})`,
        data: target,
      });
      setDeletedVault(updatedVault);
      triggerUndoToast(updatedVault[0], `Partie « ${label} » supprimée`);
    }
    const nextGames = games.filter((g) => g.id !== id);
    if (inspectedGame?.id === id) setInspectedGame(null);
    await persistUpdate({
      ...dbState,
      games: nextGames,
    });
  };

  const handleSaveRatingRecord = async (
    input: Omit<MonthlyRatingRecord, 'id' | 'ownerId'>,
    existingId?: string
  ) => {
    const clean = sanitizeMonthlyRatingPayload(currentUid, input);
    const targetId = existingId || `fide_${clean.period.replace('-', '_')}`;
    const existsAlready = ratingHistory.some(
      (r) => r.id === targetId || r.period === clean.period
    );

    const nextRatings = existsAlready
      ? ratingHistory.map((r) =>
          r.id === targetId || r.period === clean.period
            ? { ...clean, id: r.id }
            : r
        )
      : [...ratingHistory, { ...clean, id: targetId }];

    const sorted = [...nextRatings].sort((a, b) =>
      a.period.localeCompare(b.period)
    );
    const latest = sorted[sorted.length - 1];
    const nextProfile = latest
      ? {
          ...profile,
          standardElo: latest.standardElo,
          rapidElo: latest.rapidElo,
          blitzElo: latest.blitzElo,
        }
      : profile;

    await persistUpdate({
      ...dbState,
      profile: nextProfile,
      ratingHistory: nextRatings,
    });
  };

  const handleSaveRatingRecordsBulk = async (
    updates: Array<{
      input: Omit<MonthlyRatingRecord, 'id' | 'ownerId'>;
      existingId?: string;
    }>
  ) => {
    if (updates.length === 0) return;
    const nextRatings = [...ratingHistory];
    for (const { input, existingId } of updates) {
      const clean = sanitizeMonthlyRatingPayload(currentUid, input);
      const targetId = existingId || `fide_${clean.period.replace('-', '_')}`;
      const existsIdx = nextRatings.findIndex(
        (r) => r.id === targetId || r.period === clean.period
      );
      if (existsIdx >= 0) {
        nextRatings[existsIdx] = { ...clean, id: nextRatings[existsIdx].id };
      } else {
        nextRatings.push({ ...clean, id: targetId });
      }
    }

    const sorted = [...nextRatings].sort((a, b) =>
      a.period.localeCompare(b.period)
    );
    const latest = sorted[sorted.length - 1];
    const nextProfile = latest
      ? {
          ...profile,
          standardElo: latest.standardElo,
          rapidElo: latest.rapidElo,
          blitzElo: latest.blitzElo,
        }
      : profile;

    await persistUpdate({
      ...dbState,
      profile: nextProfile,
      ratingHistory: nextRatings,
    });
  };

  const handleDeleteRatingRecord = async (id: string) => {
    const target = ratingHistory.find((r) => r.id === id);
    setSnapshots(
      createAutoSnapshotIfSignificant(
        'fide',
        `Avant suppression relevé mensuel ${target?.period || id}`,
        dbState,
        true
      )
    );
    if (target) {
      const updatedVault = addDeletedItemToVault({
        ledger: 'fide',
        itemType: 'rating',
        label: `Relevé mensuel ${target.period}`,
        details: `Classique ${target.standardElo} · Rapide ${target.rapidElo} · Blitz ${target.blitzElo}`,
        data: target,
      });
      setDeletedVault(updatedVault);
      triggerUndoToast(
        updatedVault[0],
        `Relevé mensuel ${target.period} supprimé`
      );
    }
    const nextRatings = ratingHistory.filter((r) => r.id !== id);
    await persistUpdate({
      ...dbState,
      ratingHistory: nextRatings,
    });
  };

  const handleLoadSampleData = async () => {
    const sampleDb = buildSampleFideLedgerDatabase(currentUid);
    if (games.length > 0 || tournaments.length > 0) {
      setSnapshots(
        createAutoSnapshotIfSignificant(
          'fide',
          'Avant chargement données exemple',
          dbState,
          true
        )
      );
      setSuspiciousWriteChallenge({
        title: 'Remplacer la base actuelle par les données d’exemple ?',
        subtitle:
          'Des données existent déjà dans votre base. Un snapshot automatique a été créé ; validez avec Microsoft Authenticator pour continuer.',
        itemLabel: 'Chargement des données de démonstration FIDE',
        details: [
          {
            label: 'Données actuelles',
            value: `${tournaments.length} tournoi(s) · ${games.length} partie(s)`,
          },
        ],
        onConfirm: () =>
          persistUpdate(sampleDb, {
            allowSuspiciousDrop: true,
            bypassReadOnlyLock: true,
          }),
      });
      return;
    }
    await persistUpdate(sampleDb);
  };

  // =========================================================
  // HANDLERS BASE #2 : PARTIES AMICALES (100% INDÉPENDANT)
  // =========================================================

  const friendlyOpponents = friendlyDbState.opponents || [];
  const friendlyTournaments = friendlyDbState.tournaments || [];
  const friendlyGames = friendlyDbState.games || [];

  const handleSaveFriendlyOpponent = async (
    input: Omit<OpponentPlayer, 'id'>,
    existingId?: string
  ) => {
    const clean = sanitizeOpponentPayload(input);
    const targetExisting = existingId
      ? friendlyOpponents.find((o) => o.id === existingId)
      : friendlyOpponents.find(
          (o) =>
            formatPlayerNameLastFirst(o.name).toLowerCase() ===
            clean.name.toLowerCase()
        );

    const targetId = targetExisting?.id || existingId;
    const nextOpponents = targetId
      ? friendlyOpponents.map((o) =>
          o.id === targetId ? { ...clean, id: targetId } : o
        )
      : [
          ...friendlyOpponents,
          {
            ...clean,
            id: `f_opp_${Date.now().toString(36)}`,
          },
        ];

    const nextGames = targetExisting
      ? friendlyGames.map((g) => {
          const isSameOpponent =
            (g.opponentId && g.opponentId === targetExisting.id) ||
            formatPlayerNameLastFirst(g.opponentName).toLowerCase() ===
              formatPlayerNameLastFirst(targetExisting.name).toLowerCase();

          if (!isSameOpponent) return g;
          return {
            ...g,
            opponentId: targetExisting.id,
            opponentName: clean.name,
            opponentFideId: clean.fideId || g.opponentFideId,
            opponentFfeId: clean.ffeId || g.opponentFfeId,
            opponentTitle: clean.title,
            opponentFederation: clean.federation || g.opponentFederation,
          };
        })
      : friendlyGames;

    await persistFriendlyUpdate(
      {
        ...friendlyDbState,
        opponents: nextOpponents,
        games: nextGames,
      },
      { skipAutoCreateOpponentsFromGames: true }
    );
  };

  const handleDeleteFriendlyOpponent = async (id: string) => {
    const target = friendlyOpponents.find((o) => o.id === id);
    setSnapshots(
      createAutoSnapshotIfSignificant(
        'friendly',
        `Avant suppression joueur amical : ${target ? formatPlayerNameLastFirst(target.name) : id}`,
        friendlyDbState,
        true
      )
    );
    if (target) {
      const updatedVault = addDeletedItemToVault({
        ledger: 'friendly',
        itemType: 'opponent',
        label: formatPlayerNameLastFirst(target.name),
        details: `Joueur Amical · Std ${target.standardElo || target.elo}`,
        data: target,
      });
      setDeletedVault(updatedVault);
      triggerUndoToast(
        updatedVault[0],
        `Joueur amical « ${formatPlayerNameLastFirst(target.name)} » supprimé`
      );
    }
    const nextOpponents = friendlyOpponents.filter((o) => o.id !== id);
    await persistFriendlyUpdate(
      {
        ...friendlyDbState,
        opponents: nextOpponents,
      },
      { skipAutoCreateOpponentsFromGames: true }
    );
  };

  const handleSaveFriendlyTournament = async (
    input: Omit<Tournament, 'id' | 'ownerId'>,
    existingId?: string,
    initialGames?: Omit<
      FideGame,
      'id' | 'ownerId' | 'tournamentId' | 'tournamentName'
    >[]
  ) => {
    const clean = sanitizeTournamentPayload(currentUid, input);
    const newTournamentId = existingId || `ft_${Date.now().toString(36)}`;
    const nextTournaments = existingId
      ? friendlyTournaments.map((t) =>
          t.id === existingId ? { ...clean, id: existingId } : t
        )
      : [
          ...friendlyTournaments,
          {
            ...clean,
            id: newTournamentId,
          },
        ];

    const createdGames: FideGame[] =
      !existingId && initialGames && initialGames.length > 0
        ? initialGames.map((dg, idx) => ({
            ...sanitizeFideGamePayload(currentUid, {
              ...dg,
              tournamentId: newTournamentId,
              tournamentName: clean.name,
              eloChange: 0,
            }),
            eloChange: 0,
            id: `fg_${Date.now().toString(36)}_${idx}`,
          }))
        : [];

    const nextGames = existingId
      ? friendlyGames.map((g) =>
          g.tournamentId === existingId
            ? {
                ...g,
                tournamentName: clean.name,
                timeControl: clean.timeControl,
              }
            : g
        )
      : [...friendlyGames, ...createdGames];

    await persistFriendlyUpdate({
      ...friendlyDbState,
      tournaments: nextTournaments,
      games: nextGames,
    });
  };

  const handleDeleteFriendlyTournament = async (id: string) => {
    const target = friendlyTournaments.find((t) => t.id === id);
    const associatedGames = friendlyGames.filter((g) => g.tournamentId === id);
    setSnapshots(
      createAutoSnapshotIfSignificant(
        'friendly',
        `Avant suppression session amicale : ${target?.name || id}`,
        friendlyDbState,
        true
      )
    );
    if (target) {
      const updatedVault = addDeletedItemToVault({
        ledger: 'friendly',
        itemType: 'tournament',
        label: target.name,
        details: `Session Amicale · ${associatedGames.length} partie(s)`,
        data: target,
        associatedGames,
      });
      setDeletedVault(updatedVault);
      triggerUndoToast(
        updatedVault[0],
        `Session amicale « ${target.name} » supprimée`
      );
    }
    const nextTournaments = friendlyTournaments.filter((t) => t.id !== id);
    const nextGames = friendlyGames.filter((g) => g.tournamentId !== id);
    await persistFriendlyUpdate({
      ...friendlyDbState,
      tournaments: nextTournaments,
      games: nextGames,
    });
  };

  const handleSaveFriendlyGame = async (
    input: Omit<FideGame, 'id' | 'ownerId'>,
    existingId?: string
  ) => {
    const clean = {
      ...sanitizeFideGamePayload(currentUid, input),
      eloChange: 0,
    };
    const nextGames = existingId
      ? friendlyGames.map((g) =>
          g.id === existingId ? { ...clean, id: existingId } : g
        )
      : [
          ...friendlyGames,
          {
            ...clean,
            id: `fg_${Date.now().toString(36)}`,
          },
        ];

    await persistFriendlyUpdate({
      ...friendlyDbState,
      games: nextGames,
    });
  };

  const handleDeleteFriendlyGame = async (id: string) => {
    const target = friendlyGames.find((g) => g.id === id);
    setSnapshots(
      createAutoSnapshotIfSignificant(
        'friendly',
        `Avant suppression partie amicale vs ${target?.opponentName || id}`,
        friendlyDbState,
        true
      )
    );
    if (target) {
      const label = `Partie Amicale R${target.round} vs ${formatPlayerNameLastFirst(
        target.opponentName
      )}`;
      const updatedVault = addDeletedItemToVault({
        ledger: 'friendly',
        itemType: 'game',
        label,
        details: `${target.tournamentName} (${target.datePlayed})`,
        data: target,
      });
      setDeletedVault(updatedVault);
      triggerUndoToast(updatedVault[0], `${label} supprimée`);
    }
    const nextGames = friendlyGames.filter((g) => g.id !== id);
    await persistFriendlyUpdate({
      ...friendlyDbState,
      games: nextGames,
    });
  };

  const handleLoadSampleFriendlyData = async () => {
    const sampleFriendly = buildSampleFriendlyLedgerDatabase(currentUid);
    if (friendlyGames.length > 0 || friendlyTournaments.length > 0) {
      setSnapshots(
        createAutoSnapshotIfSignificant(
          'friendly',
          'Avant chargement données exemple Amicales',
          friendlyDbState,
          true
        )
      );
      setSuspiciousWriteChallenge({
        title: 'Remplacer la base Amicale par les données d’exemple ?',
        subtitle:
          'Des données amicales existent déjà. Un snapshot de secours a été créé automatiquement ; validez avec Microsoft Authenticator pour continuer.',
        itemLabel: 'Chargement des données d’exemple · Base Amicale',
        details: [
          {
            label: 'Données actuelles',
            value: `${friendlyTournaments.length} session(s) · ${friendlyGames.length} partie(s)`,
          },
        ],
        onConfirm: () =>
          persistFriendlyUpdate(sampleFriendly, {
            allowSuspiciousDrop: true,
            bypassReadOnlyLock: true,
          }),
      });
      return;
    }
    await persistFriendlyUpdate(sampleFriendly);
  };

  const handleInitializeEmptyFriendlyBin = async () => {
    const emptyFriendly = createEmptyFriendlyDatabase();
    if (friendlyGames.length > 0 || friendlyTournaments.length > 0) {
      setSnapshots(
        createAutoSnapshotIfSignificant(
          'friendly',
          'Avant réinitialisation Bin Amical vide',
          friendlyDbState,
          true
        )
      );
      setSuspiciousWriteChallenge({
        title: 'Réinitialiser la base Amicale à vide ?',
        subtitle:
          'Cette action effacerait vos parties amicales actuelles. Un snapshot de secours a été créé ; validez avec Microsoft Authenticator.',
        itemLabel: 'Réinitialisation à vide · Base Amicale',
        details: [
          {
            label: 'Données actuelles',
            value: `${friendlyTournaments.length} session(s) · ${friendlyGames.length} partie(s)`,
          },
        ],
        onConfirm: () =>
          persistFriendlyUpdate(emptyFriendly, {
            allowSuspiciousDrop: true,
            bypassReadOnlyLock: true,
          }),
      });
      return;
    }
    await persistFriendlyUpdate(emptyFriendly);
  };

  // =========================================================
  // HANDLERS DE RESTAURATION LOCALE (CORBEILLE & SNAPSHOTS)
  // =========================================================

  const handleRestoreDeletedItem = async (item: DeletedVaultItem) => {
    if (item.ledger === 'fide') {
      if (item.itemType === 'opponent') {
        const opp = item.data as OpponentPlayer;
        const exists = opponents.some((o) => o.id === opp.id);
        const nextOpps = exists
          ? opponents.map((o) => (o.id === opp.id ? opp : o))
          : [...opponents, opp];
        await persistUpdate(
          { ...dbState, opponents: nextOpps },
          { skipAutoCreateOpponentsFromGames: true }
        );
      } else if (item.itemType === 'game') {
        const g = item.data as FideGame;
        const exists = games.some((x) => x.id === g.id);
        const nextGames = exists
          ? games.map((x) => (x.id === g.id ? g : x))
          : [...games, g];
        await persistUpdate({ ...dbState, games: nextGames });
      } else if (item.itemType === 'tournament') {
        const t = item.data as Tournament;
        const exists = tournaments.some((x) => x.id === t.id);
        const nextTournaments = exists
          ? tournaments.map((x) => (x.id === t.id ? t : x))
          : [...tournaments, t];
        const restoredGames = item.associatedGames || [];
        const existingGameIds = new Set(games.map((g) => g.id));
        const mergedGames = [
          ...games,
          ...restoredGames.filter((g) => !existingGameIds.has(g.id)),
        ];
        await persistUpdate({
          ...dbState,
          tournaments: nextTournaments,
          games: mergedGames,
        });
      } else if (item.itemType === 'rating') {
        const r = item.data as MonthlyRatingRecord;
        const exists = ratingHistory.some((x) => x.id === r.id);
        const nextRatings = exists
          ? ratingHistory.map((x) => (x.id === r.id ? r : x))
          : [...ratingHistory, r];
        await persistUpdate({ ...dbState, ratingHistory: nextRatings });
      }
    } else {
      // Restauration dans la base Parties Amicales
      if (item.itemType === 'opponent') {
        const opp = item.data as OpponentPlayer;
        const exists = friendlyOpponents.some((o) => o.id === opp.id);
        const nextOpps = exists
          ? friendlyOpponents.map((o) => (o.id === opp.id ? opp : o))
          : [...friendlyOpponents, opp];
        await persistFriendlyUpdate(
          { ...friendlyDbState, opponents: nextOpps },
          { skipAutoCreateOpponentsFromGames: true }
        );
      } else if (item.itemType === 'game') {
        const g = item.data as FideGame;
        const exists = friendlyGames.some((x) => x.id === g.id);
        const nextGames = exists
          ? friendlyGames.map((x) => (x.id === g.id ? g : x))
          : [...friendlyGames, g];
        await persistFriendlyUpdate({ ...friendlyDbState, games: nextGames });
      } else if (item.itemType === 'tournament') {
        const t = item.data as Tournament;
        const exists = friendlyTournaments.some((x) => x.id === t.id);
        const nextTournaments = exists
          ? friendlyTournaments.map((x) => (x.id === t.id ? t : x))
          : [...friendlyTournaments, t];
        const restoredGames = item.associatedGames || [];
        const existingGameIds = new Set(friendlyGames.map((g) => g.id));
        const mergedGames = [
          ...friendlyGames,
          ...restoredGames.filter((g) => !existingGameIds.has(g.id)),
        ];
        await persistFriendlyUpdate({
          ...friendlyDbState,
          tournaments: nextTournaments,
          games: mergedGames,
        });
      }
    }

    setDeletedVault(removeDeletedItemFromVault(item.id));
  };

  const handleExportBackupFile = (scope: 'fide' | 'friendly' | 'combined') => {
    const dateSlug = new Date().toISOString().slice(0, 10);
    let data: unknown;
    let filename: string;
    if (scope === 'fide') {
      data = dbState;
      filename = `sauvegarde_fide_classee_${dateSlug}.json`;
    } else if (scope === 'friendly') {
      data = friendlyDbState;
      filename = `sauvegarde_parties_amicales_${dateSlug}.json`;
    } else {
      data = {
        backupType: 'fide_chess_ledger_full_backup',
        exportedAt: new Date().toISOString(),
        fideDb: dbState,
        friendlyDb: friendlyDbState,
      };
      filename = `sauvegarde_complete_echecs_${dateSlug}.json`;
    }
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    setLastBackupAt(markBackupExportedNow());
  };

  const handleImportBackupFile = async (
    parsed: ParsedBackupFile,
    mode: 'merge' | 'replace'
  ) => {
    // Snapshot de sécurité systématique avant tout import
    if (parsed.kind === 'fide' || parsed.kind === 'combined') {
      setSnapshots(
        createAutoSnapshotIfSignificant(
          'fide',
          `Avant import JSON (${mode === 'merge' ? 'Fusion' : 'Remplacement'})`,
          dbState,
          true
        )
      );
    }
    if (parsed.kind === 'friendly' || parsed.kind === 'combined') {
      setSnapshots(
        createAutoSnapshotIfSignificant(
          'friendly',
          `Avant import JSON Amical (${mode === 'merge' ? 'Fusion' : 'Remplacement'})`,
          friendlyDbState,
          true
        )
      );
    }

    if (parsed.kind === 'fide') {
      const nextFide =
        mode === 'merge'
          ? mergeFideDatabases(dbState, parsed.db).merged
          : {
              ...parsed.db,
              profile: {
                ...parsed.db.profile,
                twoFactorAuth:
                  dbState.profile.twoFactorAuth ?? parsed.db.profile.twoFactorAuth,
              },
            };
      await persistUpdate(nextFide, {
        allowSuspiciousDrop: mode === 'replace',
        bypassReadOnlyLock: true,
      });
    } else if (parsed.kind === 'friendly') {
      const nextFriendly =
        mode === 'merge'
          ? mergeFriendlyDatabases(friendlyDbState, parsed.db).merged
          : parsed.db;
      await persistFriendlyUpdate(nextFriendly, {
        allowSuspiciousDrop: mode === 'replace',
        bypassReadOnlyLock: true,
      });
    } else {
      const nextFide =
        mode === 'merge'
          ? mergeFideDatabases(dbState, parsed.fideDb).merged
          : {
              ...parsed.fideDb,
              profile: {
                ...parsed.fideDb.profile,
                twoFactorAuth:
                  dbState.profile.twoFactorAuth ??
                  parsed.fideDb.profile.twoFactorAuth,
              },
            };
      const nextFriendly =
        mode === 'merge'
          ? mergeFriendlyDatabases(friendlyDbState, parsed.friendlyDb).merged
          : parsed.friendlyDb;

      await persistUpdate(nextFide, {
        allowSuspiciousDrop: mode === 'replace',
        bypassReadOnlyLock: true,
      });
      await persistFriendlyUpdate(nextFriendly, {
        allowSuspiciousDrop: mode === 'replace',
        bypassReadOnlyLock: true,
      });
    }
  };

  const handleRestoreSingleEntity = async (
    ledger: 'fide' | 'friendly',
    entityType: 'tournament' | 'game' | 'opponent',
    entity: Tournament | FideGame | OpponentPlayer
  ) => {
    if (ledger === 'fide') {
      if (entityType === 'tournament') {
        const t = entity as Tournament;
        const exists = tournaments.some((x) => x.id === t.id);
        const next = exists
          ? tournaments.map((x) => (x.id === t.id ? t : x))
          : [...tournaments, t];
        await persistUpdate({ ...dbState, tournaments: next });
      } else if (entityType === 'game') {
        const g = entity as FideGame;
        const exists = games.some((x) => x.id === g.id);
        const next = exists
          ? games.map((x) => (x.id === g.id ? g : x))
          : [...games, g];
        await persistUpdate({ ...dbState, games: next });
      } else {
        const o = entity as OpponentPlayer;
        const exists = opponents.some((x) => x.id === o.id);
        const next = exists
          ? opponents.map((x) => (x.id === o.id ? o : x))
          : [...opponents, o];
        await persistUpdate(
          { ...dbState, opponents: next },
          { skipAutoCreateOpponentsFromGames: true }
        );
      }
    } else {
      if (entityType === 'tournament') {
        const t = entity as Tournament;
        const exists = friendlyTournaments.some((x) => x.id === t.id);
        const next = exists
          ? friendlyTournaments.map((x) => (x.id === t.id ? t : x))
          : [...friendlyTournaments, t];
        await persistFriendlyUpdate({ ...friendlyDbState, tournaments: next });
      } else if (entityType === 'game') {
        const g = entity as FideGame;
        const exists = friendlyGames.some((x) => x.id === g.id);
        const next = exists
          ? friendlyGames.map((x) => (x.id === g.id ? g : x))
          : [...friendlyGames, g];
        await persistFriendlyUpdate({ ...friendlyDbState, games: next });
      } else {
        const o = entity as OpponentPlayer;
        const exists = friendlyOpponents.some((x) => x.id === o.id);
        const next = exists
          ? friendlyOpponents.map((x) => (x.id === o.id ? o : x))
          : [...friendlyOpponents, o];
        await persistFriendlyUpdate(
          { ...friendlyDbState, opponents: next },
          { skipAutoCreateOpponentsFromGames: true }
        );
      }
    }
  };

  // Dashboard Metrics
  const dashboardStats = useMemo(() => {
    const sortedRatings = [...ratingHistory].sort((a, b) =>
      a.period.localeCompare(b.period)
    );
    const latestRating = sortedRatings[sortedRatings.length - 1];
    const currentStd = latestRating?.standardElo ?? profile?.standardElo ?? 1500;
    const currentRapid = latestRating?.rapidElo ?? profile?.rapidElo ?? 1500;
    const currentBlitz = latestRating?.blitzElo ?? profile?.blitzElo ?? 1500;

    const totalGames = games.length;
    const wins = games.filter((g) => g.playerScore === 1).length;
    const draws = games.filter((g) => g.playerScore === 0.5).length;
    const losses = games.filter((g) => g.playerScore === 0).length;
    const winPct = totalGames > 0 ? Math.round((wins / totalGames) * 100) : 0;
    const drawPct = totalGames > 0 ? Math.round((draws / totalGames) * 100) : 0;
    const lossPct = totalGames > 0 ? Math.max(0, 100 - winPct - drawPct) : 0;
    const manualTournamentIds = new Set(
      tournaments
        .filter(
          (t) =>
            t.manualEloDelta !== undefined &&
            t.manualEloDelta !== null &&
            !Number.isNaN(Number(t.manualEloDelta))
        )
        .map((t) => t.id)
    );
    const gamesNet = games
      .filter((g) => !manualTournamentIds.has(g.tournamentId))
      .reduce((acc, g) => acc + g.eloChange, 0);
    const manualTournamentsNet = tournaments.reduce(
      (acc, t) =>
        t.manualEloDelta !== undefined &&
        t.manualEloDelta !== null &&
        !Number.isNaN(Number(t.manualEloDelta))
          ? acc + Number(t.manualEloDelta)
          : acc,
      0
    );
    const netEloTotal =
      Math.round((gamesNet + manualTournamentsNet) * 10) / 10;
    const globalPerf = calculateFidePerformanceRating(games);

    return {
      currentStd,
      currentRapid,
      currentBlitz,
      totalGames,
      wins,
      draws,
      losses,
      winPct,
      drawPct,
      lossPct,
      netEloTotal,
      globalPerf,
    };
  }, [ratingHistory, profile, games, tournaments]);

  // PAGE DE CONNEXION (Google Firebase Auth + A2F Microsoft Authenticator obligatoire)
  if (!authReady || !firebaseUser || !twoFactorVerified) {
    return (
      <LoginSection
        firebaseUser={firebaseUser}
        authReady={authReady}
        defaultName={profile?.displayName || firebaseUser?.displayName || 'Mon Profil Échecs'}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const fideNavItems: {
    id: ActiveTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: string | number;
  }[] = [
    { id: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
    {
      id: 'tournaments',
      label: 'Tournois classés',
      icon: Trophy,
      badge: tournaments.length,
    },
    { id: 'games', label: 'Parties classées', icon: Swords, badge: games.length },
    {
      id: 'players',
      label: 'Joueurs affrontés',
      icon: Users,
      badge: opponents.length,
    },
    { id: 'statistics', label: 'Statistiques & Elo', icon: TrendingUp },
  ];

  const activeSectionMeta: Record<ActiveTab, { title: string; subtitle: string }> = {
    dashboard: {
      title: 'Tableau de bord',
      subtitle: 'Vue synthétique du classement FIDE et synchronisation Firebase temps réel',
    },
    tournaments: {
      title: 'Tournois classés',
      subtitle: 'Suivi des compétitions officielles et rondes',
    },
    games: {
      title: 'Parties classées',
      subtitle: 'Historique PGN, ouvertures et variations Elo',
    },
    players: {
      title: 'Répertoire des joueurs',
      subtitle: 'Adversaires classés, fédérations et confrontations',
    },
    statistics: {
      title: 'Statistiques & Elo',
      subtitle: 'Analyses avancées, simulateur et historique mensuel',
    },
    friendly: {
      title: 'Parties amicales',
      subtitle: 'Espace hors classement isolé (Firebase Firestore)',
    },
    settings: {
      title: 'Paramètres & Firebase',
      subtitle: 'Cloud Firestore temps réel, corbeille locale et sauvegarde .JSON',
    },
  };

  const isAnySyncing =
    isLoading || isSyncing || isSyncingFriendly || isMigratingLegacy;

  return (
    <div className="min-h-screen flex flex-col bg-[#0B0E12] text-[#F1F4F8]">
      {/* BARRE D'ICÔNES LATÉRALE GAUCHE FIXE (Desktop — Icon Rail 76px) */}
      <aside className="hidden md:flex md:fixed md:inset-y-0 md:left-0 md:w-[76px] bg-[#0F131A] border-r border-[#1F2733] flex-col items-center justify-between py-4 z-30 select-none">
        <div className="flex flex-col items-center gap-3 w-full">
          {/* Marque */}
          <IconButton
            variant="surface"
            size="lg"
            tooltipPos="right"
            label="FIDE Chess Ledger — Accueil"
            onClick={() => setActiveTab('dashboard')}
            className="border-[#2E3A4D] bg-[#161D28]"
          >
            <Crown className="w-5 h-5 text-[#D4A853]" />
          </IconButton>

          {/* Drapeau & Profil Rapide */}
          <button
            type="button"
            onClick={() => setIsProfileModalOpen(true)}
            aria-label={`${profile?.displayName || 'Mon Profil'} · Std ${dashboardStats.currentStd}`}
            data-tooltip={`${profile?.displayName || 'Profil'} · Std ${dashboardStats.currentStd}`}
            data-tooltip-pos="right"
            className="w-11 h-11 rounded-xl bg-[#161D28] hover:bg-[#1E2634] border border-[#263142] flex items-center justify-center transition-colors cursor-pointer"
          >
            <FederationFlag code={profile?.federation || 'FRA'} size="sm" />
          </button>

          <div className="w-7 h-px bg-[#1F2733] my-1" />

          {/* Navigation FIDE (Bin #1) */}
          <nav className="flex flex-col items-center gap-2" aria-label="Navigation principale">
            {fideNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <IconButton
                  key={item.id}
                  variant={isActive ? 'active' : 'ghost'}
                  size="lg"
                  tooltipPos="right"
                  label={item.label}
                  badge={item.badge}
                  onClick={() => {
                    if (item.id === 'players') setSelectedOpponentId(null);
                    setActiveTab(item.id);
                  }}
                >
                  <Icon className="w-5 h-5" />
                </IconButton>
              );
            })}
          </nav>

          <div className="w-7 h-px bg-[#1F2733] my-1" />

          {/* Navigation Amical (Bin #2) & Paramètres */}
          <nav className="flex flex-col items-center gap-2" aria-label="Espaces secondaires">
            <IconButton
              variant={activeTab === 'friendly' ? 'active' : 'ghost'}
              size="lg"
              tooltipPos="right"
              label="Parties Amicales (Firestore)"
              badge={friendlyGames.length}
              onClick={() => setActiveTab('friendly')}
            >
              <Coffee className="w-5 h-5" />
            </IconButton>

            <IconButton
              variant={activeTab === 'settings' ? 'active' : 'ghost'}
              size="lg"
              tooltipPos="right"
              label="Paramètres, Firebase & Cache"
              badge={deletedVault.length > 0 ? deletedVault.length : undefined}
              onClick={() => setActiveTab('settings')}
            >
              <Settings className="w-5 h-5" />
            </IconButton>
          </nav>
        </div>

        {/* Bas du Rail : Sync, Profil & Déconnexion */}
        <div className="flex flex-col items-center gap-2 pt-3 border-t border-[#1F2733] w-full">
          <IconButton
            variant="surface"
            size="md"
            tooltipPos="right"
            label={
              isAnySyncing
                ? 'Synchronisation Firebase en cours...'
                : 'Actualiser depuis Firebase Firestore'
            }
            disabled={isAnySyncing}
            onClick={() =>
              refreshFromFirestore(
                activeTab === 'friendly' ? 'friendly' : 'fide'
              )
            }
          >
            <RefreshCw
              className={`w-4 h-4 ${
                isAnySyncing ? 'animate-spin text-emerald-400' : ''
              }`}
            />
          </IconButton>

          <IconButton
            variant="surface"
            size="md"
            tooltipPos="right"
            label={`Éditer le profil (${profile?.displayName || 'Joueur'})`}
            onClick={() => setIsProfileModalOpen(true)}
          >
            <UserCheck className="w-4 h-4" />
          </IconButton>

          <IconButton
            variant="danger"
            size="md"
            tooltipPos="right"
            label="Déconnexion"
            onClick={handleLogout}
          >
            <LogOut className="w-4 h-4" />
          </IconButton>
        </div>
      </aside>

      {/* En-tête Mobile Minimal Sticky (le menu principal est en bas) */}
      <header className="md:hidden bg-[#0F131A]/95 backdrop-blur-md border-b border-[#1F2733] px-3.5 h-14 flex items-center justify-between gap-2 sticky top-0 z-30">
        <button
          type="button"
          onClick={() => {
            setActiveTab('dashboard');
            setIsMobileMoreOpen(false);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
        >
          <div className="w-9 h-9 rounded-xl bg-[#19202B] border border-[#2B3647] flex items-center justify-center shrink-0">
            <Crown className="w-4 h-4 text-[#D4A853]" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-sm font-bold text-[#F1F4F8] truncate leading-tight">
              {activeSectionMeta[activeTab].title}
            </div>
            <div className="text-[10px] font-mono text-[#9BA7B8] flex items-center gap-1.5 truncate">
              <span className="text-emerald-400 font-bold">
                Std {dashboardStats.currentStd}
              </span>
              <span className="text-[#475569]">·</span>
              <span className="text-[#D4A853]">
                Rap {dashboardStats.currentRapid}
              </span>
              <span className="text-[#475569]">·</span>
              <span className="text-sky-400">
                Blz {dashboardStats.currentBlitz}
              </span>
            </div>
          </div>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <IconButton
            variant={isReadOnlyLock ? 'gold' : 'surface'}
            size="sm"
            tooltipPos="bottom"
            label={
              isReadOnlyLock
                ? 'Lecture seule active — Cliquer pour déverrouiller'
                : 'Verrouiller en lecture seule'
            }
            onClick={handleToggleReadOnlyLock}
          >
            {isReadOnlyLock ? (
              <Lock className="w-3.5 h-3.5" />
            ) : (
              <Unlock className="w-3.5 h-3.5" />
            )}
          </IconButton>

          <IconButton
            variant={activeTab === 'friendly' ? 'gold' : 'surface'}
            size="sm"
            tooltipPos="bottom"
            label="Parties Amicales"
            badge={friendlyGames.length > 0 ? friendlyGames.length : undefined}
            onClick={() => {
              setActiveTab('friendly');
              setIsMobileMoreOpen(false);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          >
            <Coffee className="w-3.5 h-3.5" />
          </IconButton>

          <IconButton
            variant="surface"
            size="sm"
            tooltipPos="bottom"
            label="Actualiser Firebase"
            disabled={isAnySyncing}
            onClick={() =>
              refreshFromFirestore(
                activeTab === 'friendly' ? 'friendly' : 'fide'
              )
            }
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${
                isAnySyncing ? 'animate-spin text-emerald-400' : ''
              }`}
            />
          </IconButton>

          <button
            type="button"
            onClick={() => setIsProfileModalOpen(true)}
            aria-label="Profil joueur"
            className="w-8 h-8 rounded-lg bg-[#19202B] border border-[#2B3647] flex items-center justify-center cursor-pointer"
          >
            <FederationFlag code={profile?.federation || 'FRA'} size="xs" />
          </button>
        </div>
      </header>

      {/* Zone Principale de Contenu à Droite */}
      <div className="flex-1 min-w-0 md:pl-[76px] flex flex-col justify-between min-h-screen">
        <div>
          {/* Barre Contextuelle Sticky (Desktop) */}
          <header className="hidden md:flex h-14 border-b border-[#1F2733] bg-[#0B0E12]/90 backdrop-blur-md sticky top-0 z-20 px-7 lg:px-10 items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <h2 className="font-display text-sm font-bold text-[#F1F4F8] tracking-tight truncate">
                {activeSectionMeta[activeTab].title}
              </h2>
              <span className="text-[#334155]" aria-hidden="true">
                /
              </span>
              <span className="text-xs text-[#9BA7B8] truncate">
                {activeSectionMeta[activeTab].subtitle}
              </span>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <div className="hidden lg:flex items-center gap-2 text-xs font-mono text-[#9BA7B8]">
                <FederationFlag code={profile?.federation || 'FRA'} size="xs" />
                <span className="text-[#F1F4F8] font-semibold">
                  {profile?.displayName || 'Profil'}
                </span>
                <span className="text-[#475569]">·</span>
                <span className="text-emerald-400 font-bold">
                  Std {dashboardStats.currentStd}
                </span>
                <span className="text-[#475569]">·</span>
                <span className="text-[#D4A853]">
                  Rap {dashboardStats.currentRapid}
                </span>
                <span className="text-[#475569]">·</span>
                <span className="text-sky-400">
                  Blz {dashboardStats.currentBlitz}
                </span>
              </div>

              <div className="h-4 w-px bg-[#1F2733] hidden lg:block" />

              <div className="flex items-center gap-1.5">
                <IconButton
                  variant={isReadOnlyLock ? 'gold' : 'surface'}
                  size="sm"
                  tooltipPos="bottom"
                  label={
                    isReadOnlyLock
                      ? 'Verrou Lecture seule actif — Cliquer pour déverrouiller'
                      : 'Activer le verrou Lecture seule (anti-fausse manip)'
                  }
                  onClick={handleToggleReadOnlyLock}
                >
                  {isReadOnlyLock ? (
                    <Lock className="w-3.5 h-3.5" />
                  ) : (
                    <Unlock className="w-3.5 h-3.5" />
                  )}
                </IconButton>

                <IconButton
                  variant="primary"
                  size="sm"
                  tooltipPos="bottom"
                  label="Nouveau tournoi ou partie"
                  onClick={() => setActiveTab('tournaments')}
                >
                  <Plus className="w-4 h-4" />
                </IconButton>

                <IconButton
                  variant="surface"
                  size="sm"
                  tooltipPos="bottom"
                  label="Actualiser Firebase Firestore"
                  disabled={isAnySyncing}
                  onClick={() =>
                    refreshFromFirestore(
                      activeTab === 'friendly' ? 'friendly' : 'fide'
                    )
                  }
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${
                      isAnySyncing ? 'animate-spin text-emerald-400' : ''
                    }`}
                  />
                </IconButton>
              </div>
            </div>
          </header>

          <main className="max-w-[1280px] w-full mx-auto px-3 sm:px-7 lg:px-10 py-4 sm:py-6 space-y-5 sm:space-y-6">
            {/* BANNIÈRE VERROU LECTURE SEULE (ANTI-FAUSSE MANIP) */}
            {isReadOnlyLock && (
              <div className="p-3.5 bg-[#D4A853]/12 border border-[#D4A853]/40 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2.5 text-[#F1F4F8]">
                  <Lock className="w-4 h-4 text-[#D4A853] shrink-0" />
                  <span>
                    <strong className="text-[#D4A853]">
                      Mode Lecture Seule actif :
                    </strong>{' '}
                    toutes les suppressions et modifications sont bloquées contre les fausses manipulations.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleToggleReadOnlyLock}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4A853] hover:bg-[#c59a45] text-[#0B0E12] font-bold transition-colors cursor-pointer"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  <span>Déverrouiller l’édition</span>
                </button>
              </div>
            )}

            {/* BANNIÈRE FILE DE SECOURS HORS-LIGNE (MODIFICATIONS NON ENVOYÉES VERS FIREBASE) */}
            {(pendingSync.fide.pending || pendingSync.friendly.pending) && (
              <div className="p-4 bg-[#D4A853]/15 border border-[#D4A853]/50 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="flex items-start gap-2.5 text-[#F1F4F8]">
                  <ShieldAlert className="w-4 h-4 text-[#D4A853] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-[#D4A853]">
                      Modifications enregistrées localement en attente d’envoi vers Firebase
                    </div>
                    <div className="text-[#CBD5E1] mt-0.5">
                      Vos données sont sauvegardées en sécurité dans le navigateur. Renvoyez-les vers Cloud Firestore dès que la connexion est prête.
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleExportBackupFile('combined')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#19202B] border border-[#2B3647] text-[#F1F4F8] font-semibold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Sauvegarde .JSON</span>
                  </button>
                  <button
                    type="button"
                    disabled={isAnySyncing}
                    onClick={async () => {
                      if (pendingSync.fide.pending) {
                        await persistUpdate(dbState, {
                          allowSuspiciousDrop: true,
                          bypassReadOnlyLock: true,
                          skipAutoCreateOpponentsFromGames: true,
                        });
                      }
                      if (pendingSync.friendly.pending) {
                        await persistFriendlyUpdate(friendlyDbState, {
                          allowSuspiciousDrop: true,
                          bypassReadOnlyLock: true,
                          skipAutoCreateOpponentsFromGames: true,
                        });
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer disabled:opacity-50"
                  >
                    <UploadCloud className="w-3.5 h-3.5" />
                    <span>Réessayer l’envoi Firebase</span>
                  </button>
                </div>
              </div>
            )}

            {errorBanner && (
              <div className="p-4 bg-rose-500/10 border border-rose-500/30 rounded-xl flex items-center justify-between gap-3 text-xs text-rose-200">
                <div className="flex items-center gap-2.5 min-w-0">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <div className="font-mono break-all">{errorBanner}</div>
                </div>
                <IconButton
                  variant="danger"
                  size="xs"
                  label="Fermer l'alerte"
                  onClick={() => setErrorBanner(null)}
                >
                  <X className="w-3.5 h-3.5" />
                </IconButton>
              </div>
            )}

            {/* Bannière si la base Firebase Firestore est vide (propose migration JSONBin / cache local / exemple) */}
            {initialLoadComplete &&
              !isLoading &&
              activeTab !== 'friendly' &&
              activeTab !== 'settings' &&
              games.length === 0 &&
              tournaments.length === 0 &&
              ratingHistory.length === 0 && (
                <div className="bg-[#131820] border border-[#D4A853]/35 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1 max-w-2xl">
                    <h2 className="font-display text-sm font-bold text-[#F1F4F8] flex items-center gap-2">
                      <Flame className="w-4 h-4 text-[#D4A853]" />
                      Base Firebase Cloud Firestore prête ({firebaseUser.email || currentUid})
                    </h2>
                    <p className="text-xs text-[#9BA7B8]">
                      Importez en 1 clic vos anciennes données JSONBin ou votre cache local vers Firebase, ou démarrez avec des données d’exemple.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {initialLocalBackupRef.current.fide &&
                      (initialLocalBackupRef.current.fide.games.length > 0 ||
                        initialLocalBackupRef.current.fide.tournaments.length > 0 ||
                        initialLocalBackupRef.current.fide.ratingHistory.length > 0) && (
                        <button
                          type="button"
                          disabled={isAnySyncing}
                          onClick={handleImportLocalCacheToFirebase}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          <UploadCloud className="w-3.5 h-3.5" />
                          <span>Importer le cache local</span>
                        </button>
                      )}
                    <button
                      type="button"
                      disabled={isAnySyncing}
                      onClick={() => handleMigrateFromLegacyJsonBin({ mode: 'merge' })}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      <UploadCloud
                        className={`w-3.5 h-3.5 ${
                          isMigratingLegacy ? 'animate-pulse' : ''
                        }`}
                      />
                      <span>
                        {isMigratingLegacy
                          ? 'Migration en cours...'
                          : 'Migrer depuis JSONBin (1 clic)'}
                      </span>
                    </button>
                    <IconButton
                      variant="surface"
                      size="md"
                      label={
                        isSyncing
                          ? 'Chargement...'
                          : 'Charger des données d’exemple'
                      }
                      disabled={isAnySyncing}
                      onClick={handleLoadSampleData}
                    >
                      <Database className="w-4 h-4" />
                    </IconButton>
                    <IconButton
                      variant="gold"
                      size="md"
                      label="Créer mon premier tournoi"
                      onClick={() => setActiveTab('tournaments')}
                    >
                      <Plus className="w-4 h-4" />
                    </IconButton>
                  </div>
                </div>
              )}

            {/* ONGLET 1 : DASHBOARD CLASSÉ FIDE */}
            {activeTab === 'dashboard' && (
              <div className="space-y-6">
                {/* Carte Principale du Joueur */}
                <div className="bg-[#131820] border border-[#232C3A] rounded-2xl p-6 space-y-5">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#232C3A] pb-5">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#9BA7B8] font-mono">
                        <FederationFlag
                          code={profile?.federation || 'FRA'}
                          size="sm"
                          showCode
                        />
                        <span className="text-[#334155]" aria-hidden="true">
                          ·
                        </span>
                        <span>
                          FIDE{' '}
                          <strong className="text-[#F1F4F8]">
                            {profile?.fideId || '—'}
                          </strong>
                        </span>
                        <span className="text-[#334155]" aria-hidden="true">
                          ·
                        </span>
                        <span>
                          FFE{' '}
                          <strong className="text-[#F1F4F8]">
                            {profile?.ffeId || '—'}
                          </strong>
                        </span>
                        <span className="text-[#334155]" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-[#D4A853]">
                          K={profile?.kFactor || 20}
                        </span>
                        {profile?.club && (
                          <>
                            <span className="text-[#334155]" aria-hidden="true">
                              ·
                            </span>
                            <span className="font-sans text-[#CBD5E1]">
                              {profile.club}
                            </span>
                          </>
                        )}
                      </div>
                      <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F1F4F8] tracking-tight">
                        {profile?.displayName || 'Mon Profil Échecs'}
                      </h1>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <IconButton
                        variant="primary"
                        size="lg"
                        label="Enregistrer un tournoi ou une partie"
                        onClick={() => setActiveTab('tournaments')}
                      >
                        <Plus className="w-5 h-5" />
                      </IconButton>
                      <IconButton
                        variant="surface"
                        size="lg"
                        label="Ouvrir les Parties Amicales"
                        badge={friendlyGames.length}
                        onClick={() => setActiveTab('friendly')}
                      >
                        <Coffee className="w-5 h-5 text-[#D4A853]" />
                      </IconButton>
                      <IconButton
                        variant="surface"
                        size="lg"
                        label="Modifier mon profil joueur"
                        onClick={() => setIsProfileModalOpen(true)}
                      >
                        <UserCheck className="w-5 h-5" />
                      </IconButton>
                    </div>
                  </div>

                  {/* Les 6 Indicateurs Clés du Dashboard (Obsidian Matte) */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 font-mono tabular-nums">
                    <div className="p-4 bg-[#19202B] border border-[#263142] rounded-xl hover:border-emerald-500/40 transition-colors">
                      <div className="text-[11px] font-sans font-semibold uppercase tracking-wider text-[#9BA7B8]">
                        Elo Classique
                      </div>
                      <div className="text-2xl font-bold text-emerald-400 mt-1.5">
                        {dashboardStats.currentStd}
                      </div>
                      <div className="text-[11px] font-sans text-[#6C788B] mt-1">
                        Cible :{' '}
                        <span className="font-mono text-[#D4A853]">
                          {profile?.targetElo || 2000}
                        </span>
                      </div>
                    </div>

                    <div className="p-4 bg-[#19202B] border border-[#263142] rounded-xl hover:border-[#D4A853]/40 transition-colors">
                      <div className="text-[11px] font-sans font-semibold uppercase tracking-wider text-[#9BA7B8]">
                        Elo Rapide
                      </div>
                      <div className="text-2xl font-bold text-[#D4A853] mt-1.5">
                        {dashboardStats.currentRapid}
                      </div>
                      <div className="text-[11px] font-sans text-[#6C788B] mt-1">
                        Cadence 10-25m
                      </div>
                    </div>

                    <div className="p-4 bg-[#19202B] border border-[#263142] rounded-xl hover:border-sky-400/40 transition-colors">
                      <div className="text-[11px] font-sans font-semibold uppercase tracking-wider text-[#9BA7B8]">
                        Elo Blitz
                      </div>
                      <div className="text-2xl font-bold text-sky-400 mt-1.5">
                        {dashboardStats.currentBlitz}
                      </div>
                      <div className="text-[11px] font-sans text-[#6C788B] mt-1">
                        Cadence 3-5m
                      </div>
                    </div>

                    <div className="p-4 bg-[#19202B] border border-[#263142] rounded-xl hover:border-[#36445A] transition-colors">
                      <div className="text-[11px] font-sans font-semibold uppercase tracking-wider text-[#9BA7B8]">
                        Victoires
                      </div>
                      <div className="text-2xl font-bold text-[#F1F4F8] mt-1.5">
                        {dashboardStats.winPct}%
                      </div>
                      <div className="text-[11px] font-mono text-[#9BA7B8] mt-1">
                        +{dashboardStats.wins} · ={dashboardStats.draws} · -
                        {dashboardStats.losses}
                      </div>
                    </div>

                    <div className="p-4 bg-[#19202B] border border-[#263142] rounded-xl hover:border-[#36445A] transition-colors">
                      <div className="text-[11px] font-sans font-semibold uppercase tracking-wider text-[#9BA7B8]">
                        Perf. FIDE
                      </div>
                      <div className="text-2xl font-bold text-[#F1F4F8] mt-1.5">
                        {dashboardStats.globalPerf || '—'}
                      </div>
                      <div className="text-[11px] font-sans text-[#6C788B] mt-1">
                        Sur {dashboardStats.totalGames} parties
                      </div>
                    </div>

                    <div className="p-4 bg-[#19202B] border border-[#263142] rounded-xl hover:border-[#36445A] transition-colors">
                      <div className="text-[11px] font-sans font-semibold uppercase tracking-wider text-[#9BA7B8]">
                        Bilan Net
                      </div>
                      <div
                        className={`text-2xl font-bold mt-1.5 ${
                          dashboardStats.netEloTotal >= 0
                            ? 'text-emerald-400'
                            : 'text-rose-400'
                        }`}
                      >
                        {dashboardStats.netEloTotal >= 0
                          ? `+${dashboardStats.netEloTotal.toFixed(1)}`
                          : dashboardStats.netEloTotal.toFixed(1)}
                      </div>
                      <div className="text-[11px] font-sans text-[#6C788B] mt-1">
                        Variation cumulée
                      </div>
                    </div>
                  </div>
                </div>

                {/* Graphique d'évolution mensuelle sur le Dashboard */}
                <div className="bg-[#131820] border border-[#232C3A] rounded-2xl p-6 space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-base font-bold text-[#F1F4F8]">
                        Évolution mensuelle du classement Elo
                      </h2>
                      <p className="text-xs text-[#9BA7B8]">
                        Suivi comparatif des trois cadences (Classique, Rapide et Blitz).
                      </p>
                    </div>
                    <IconButton
                      variant="surface"
                      size="md"
                      label="Ouvrir les statistiques détaillées"
                      onClick={() => setActiveTab('statistics')}
                    >
                      <ArrowUpRight className="w-4 h-4" />
                    </IconButton>
                  </div>

                  <EloEvolutionChart
                    records={ratingHistory}
                    targetElo={profile?.targetElo || 2000}
                  />
                </div>

                {/* Résumé des Derniers Tournois & Principaux Adversaires */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  {/* Derniers Tournois */}
                  <div className="lg:col-span-7 bg-[#131820] border border-[#232C3A] rounded-2xl overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-[#232C3A] bg-[#19202B]/70 flex items-center justify-between">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#CBD5E1] flex items-center gap-2">
                        <Trophy className="w-4 h-4 text-[#D4A853]" />
                        Tournois Classés Récents ({tournaments.length})
                      </h3>
                      <IconButton
                        variant="ghost"
                        size="sm"
                        label="Voir tous les tournois"
                        onClick={() => setActiveTab('tournaments')}
                      >
                        <ArrowUpRight className="w-4 h-4" />
                      </IconButton>
                    </div>

                    {tournaments.length === 0 ? (
                      <div className="p-8 text-center text-xs text-[#6C788B]">
                        Aucun tournoi enregistré.
                      </div>
                    ) : (
                      <div className="divide-y divide-[#232C3A] text-xs">
                        {tournaments
                          .slice()
                          .sort((a, b) => b.startDate.localeCompare(a.startDate))
                          .slice(0, 4)
                          .map((t) => {
                            const tGames = games.filter(
                              (g) => g.tournamentId === t.id
                            );
                            const score = tGames.reduce(
                              (acc, g) => acc + g.playerScore,
                              0
                            );
                            const gamesNetElo =
                              Math.round(
                                tGames.reduce((acc, g) => acc + g.eloChange, 0) *
                                  10
                              ) / 10;
                            const netElo =
                              t.manualEloDelta !== undefined &&
                              t.manualEloDelta !== null &&
                              !Number.isNaN(Number(t.manualEloDelta))
                                ? Math.round(Number(t.manualEloDelta) * 10) / 10
                                : gamesNetElo;
                            const perf =
                              t.manualPerformance &&
                              Number(t.manualPerformance) > 0
                                ? Math.round(Number(t.manualPerformance))
                                : calculateFidePerformanceRating(tGames);

                            return (
                              <div
                                key={t.id}
                                onClick={() => {
                                  setSelectedTournamentFilter(t.id);
                                  setActiveTab('games');
                                }}
                                className="p-4 hover:bg-[#19202B] cursor-pointer flex items-center justify-between gap-4 transition-colors"
                              >
                                <div className="min-w-0">
                                  <div className="font-semibold text-[#F1F4F8] truncate">
                                    {t.name}
                                  </div>
                                  <div className="text-[11px] text-[#9BA7B8] mt-0.5 flex flex-wrap items-center gap-1.5">
                                    <span>{t.location}</span>
                                    <span className="text-[#475569]">·</span>
                                    <span className="text-[#CBD5E1]">
                                      {t.timeControl === 'Standard'
                                        ? 'Classique'
                                        : t.timeControl === 'Rapid'
                                        ? 'Rapide'
                                        : 'Blitz'}
                                    </span>
                                    {t.finalRank ? (
                                      <>
                                        <span className="text-[#475569]">·</span>
                                        <span className="font-mono text-[#D4A853]">
                                          {t.finalRank}e
                                          {t.totalPlayers
                                            ? ` / ${t.totalPlayers}`
                                            : ''}
                                        </span>
                                      </>
                                    ) : null}
                                  </div>
                                </div>

                                <div className="text-right font-mono shrink-0">
                                  <div className="font-bold text-[#F1F4F8]">
                                    {score}/{tGames.length}{' '}
                                    <span
                                      className={
                                        netElo >= 0
                                          ? 'text-emerald-400'
                                          : 'text-rose-400'
                                      }
                                    >
                                      ({netElo >= 0 ? `+${netElo}` : netElo})
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-[#6C788B]">
                                    Perf : {perf || '—'}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    )}
                  </div>

                  {/* Derniers Joueurs Affrontés */}
                  <div className="lg:col-span-5 bg-[#131820] border border-[#232C3A] rounded-2xl overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-[#232C3A] bg-[#19202B]/70 flex items-center justify-between">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#CBD5E1] flex items-center gap-2">
                        <Users className="w-4 h-4 text-emerald-400" />
                        Joueurs Affrontés ({opponents.length})
                      </h3>
                      <IconButton
                        variant="ghost"
                        size="sm"
                        label="Ouvrir le répertoire des joueurs"
                        onClick={() => {
                          setSelectedOpponentId(null);
                          setActiveTab('players');
                        }}
                      >
                        <ArrowUpRight className="w-4 h-4" />
                      </IconButton>
                    </div>

                    {opponents.length === 0 ? (
                      <div className="p-8 text-center text-xs text-[#6C788B]">
                        Aucun adversaire enregistré.
                      </div>
                    ) : (
                      <div className="divide-y divide-[#232C3A] text-xs">
                        {opponents.slice(0, 5).map((opp) => {
                          const oppGames = games.filter(
                            (g) =>
                              g.opponentId === opp.id ||
                              (opp.fideId && g.opponentFideId === opp.fideId) ||
                              formatPlayerNameLastFirst(
                                g.opponentName
                              ).toLowerCase() ===
                                formatPlayerNameLastFirst(opp.name).toLowerCase()
                          );
                          const wins = oppGames.filter(
                            (g) => g.playerScore === 1
                          ).length;
                          const draws = oppGames.filter(
                            (g) => g.playerScore === 0.5
                          ).length;
                          const losses = oppGames.filter(
                            (g) => g.playerScore === 0
                          ).length;
                          const winRate =
                            oppGames.length > 0
                              ? Math.round((wins / oppGames.length) * 100)
                              : 0;
                          const uncertain = Boolean(
                            opp.isNameUncertain || hasQuestionMarkName(opp.name)
                          );

                          const stdUnknown = isOpponentEloUnknownForCadence(
                            opp,
                            'Standard'
                          );
                          const rapidUnknown = isOpponentEloUnknownForCadence(
                            opp,
                            'Rapid'
                          );
                          const blitzUnknown = isOpponentEloUnknownForCadence(
                            opp,
                            'Blitz'
                          );

                          return (
                            <div
                              key={opp.id}
                              onClick={() => {
                                setSelectedOpponentId(opp.id);
                                setActiveTab('players');
                              }}
                              className="p-4 hover:bg-[#19202B] cursor-pointer flex items-center justify-between gap-4 transition-colors"
                            >
                              <div className="min-w-0">
                                <div className="font-semibold text-[#F1F4F8] flex items-center gap-2 min-w-0">
                                  <FederationFlag
                                    code={opp.federation || 'FRA'}
                                    size="xs"
                                  />
                                  {opp.title !== 'None' && (
                                    <span className="font-mono text-[10px] font-bold text-[#D4A853] shrink-0">
                                      {opp.title}
                                    </span>
                                  )}
                                  <span className="truncate">
                                    {formatPlayerNameLastFirst(opp.name)}
                                  </span>
                                  {uncertain && (
                                    <span className="text-[10px] font-mono font-bold text-[#D4A853] shrink-0">
                                      (?)
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] font-mono text-[#9BA7B8] mt-1 flex flex-wrap items-center gap-2">
                                  <span>
                                    Std{' '}
                                    {stdUnknown
                                      ? '?'
                                      : opp.standardElo || opp.elo}
                                  </span>
                                  <span className="text-[#475569]">·</span>
                                  <span>
                                    Rap {rapidUnknown ? '?' : opp.rapidElo}
                                  </span>
                                  <span className="text-[#475569]">·</span>
                                  <span>
                                    Blz {blitzUnknown ? '?' : opp.blitzElo}
                                  </span>
                                </div>
                              </div>

                              <div className="text-right font-mono shrink-0">
                                <div className="font-bold text-[#F1F4F8]">
                                  {winRate}%
                                </div>
                                <div className="text-[11px] text-[#6C788B]">
                                  +{wins} · ={draws} · -{losses}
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

          {/* ONGLET 2 : TOURNOIS CLASSÉS */}
          {activeTab === 'tournaments' && (
            <TournamentsSection
              tournaments={tournaments}
              games={games}
              opponents={opponents}
              profile={profile}
              onSaveTournament={handleSaveTournament}
              onDeleteTournament={handleDeleteTournament}
              onSaveGame={handleSaveGame}
              onDeleteGame={handleDeleteGame}
              onSelectOpponentProfile={(oppId) => {
                setSelectedOpponentId(oppId);
                setActiveTab('players');
              }}
              onOpenGameInViewer={(game) => {
                setSelectedTournamentFilter(game.tournamentId);
                setInspectedGame(game);
                setActiveTab('games');
              }}
              twoFactorAuth={profile?.twoFactorAuth}
              accountName={profile?.displayName}
              onUpdateTwoFactorAuth={handleUpdateTwoFactorAuth}
            />
          )}

          {/* ONGLET 3 : PARTIES CLASSÉES */}
          {activeTab === 'games' && (
            <GamesSection
              games={games}
              tournaments={tournaments}
              opponents={opponents}
              profile={profile}
              selectedTournamentFilter={selectedTournamentFilter}
              onSelectTournamentFilter={setSelectedTournamentFilter}
              inspectedGame={inspectedGame}
              onSetInspectedGame={setInspectedGame}
              onSaveGame={handleSaveGame}
              onDeleteGame={handleDeleteGame}
              onSelectOpponentProfile={(oppId) => {
                setSelectedOpponentId(oppId);
                setActiveTab('players');
              }}
              onGoToTournaments={() => setActiveTab('tournaments')}
              twoFactorAuth={profile?.twoFactorAuth}
              accountName={profile?.displayName}
              onUpdateTwoFactorAuth={handleUpdateTwoFactorAuth}
            />
          )}

          {/* ONGLET 4 : JOUEURS CLASSÉS AFFRONTÉS */}
          {activeTab === 'players' && (
            <PlayersSection
              opponents={opponents}
              games={games}
              selectedOpponentId={selectedOpponentId}
              onSelectOpponent={setSelectedOpponentId}
              onSaveOpponent={handleSaveOpponent}
              onDeleteOpponent={handleDeleteOpponent}
              onOpenGameInViewer={(game) => {
                setSelectedTournamentFilter(game.tournamentId);
                setInspectedGame(game);
                setActiveTab('games');
              }}
              twoFactorAuth={profile?.twoFactorAuth}
              accountName={profile?.displayName}
              onUpdateTwoFactorAuth={handleUpdateTwoFactorAuth}
            />
          )}

          {/* ONGLET 5 : STATISTIQUES & ÉVOLUTION ELO */}
          {activeTab === 'statistics' && (
            <StatisticsSection
              records={ratingHistory}
              games={games}
              tournaments={tournaments}
              profile={profile}
              onSaveRatingRecord={handleSaveRatingRecord}
              onSaveRatingRecordsBulk={handleSaveRatingRecordsBulk}
              onDeleteRatingRecord={handleDeleteRatingRecord}
              onOpenProfileModal={() => setIsProfileModalOpen(true)}
              twoFactorAuth={profile?.twoFactorAuth}
              onUpdateTwoFactorAuth={handleUpdateTwoFactorAuth}
            />
          )}

          {/* ONGLET 6 : ESPACE INDÉPENDANT PARTIES AMICALES (FIRESTORE) */}
          {activeTab === 'friendly' && (
            <FriendlySection
              friendlyDb={friendlyDbState}
              friendlyStatus={friendlyStatus}
              profile={profile}
              isSyncingFriendly={isSyncingFriendly}
              onRefreshFriendlyBin={() => refreshFromFirestore('friendly')}
              onSaveTournament={handleSaveFriendlyTournament}
              onDeleteTournament={handleDeleteFriendlyTournament}
              onSaveGame={handleSaveFriendlyGame}
              onDeleteGame={handleDeleteFriendlyGame}
              onSaveOpponent={handleSaveFriendlyOpponent}
              onDeleteOpponent={handleDeleteFriendlyOpponent}
              onLoadSampleFriendlyData={handleLoadSampleFriendlyData}
              onInitializeEmptyFriendlyBin={handleInitializeEmptyFriendlyBin}
              onUpdateTwoFactorAuth={handleUpdateTwoFactorAuth}
            />
          )}

          {/* ONGLET 7 : PARAMÈTRES, FIREBASE CLOUD FIRESTORE & CACHE LOCAL */}
          {activeTab === 'settings' && (
            <SettingsSection
              firebaseUserEmail={firebaseUser.email}
              firebaseUid={firebaseUser.uid}
              firebaseProjectId={firebaseConfig.projectId}
              firebaseDatabaseId={firebaseConfig.firestoreDatabaseId}
              fideDb={dbState}
              friendlyDb={friendlyDbState}
              fideStatus={fideStatus}
              friendlyStatus={friendlyStatus}
              pendingSync={pendingSync}
              lastBackupAt={lastBackupAt}
              isReadOnlyLock={isReadOnlyLock}
              deletedVault={deletedVault}
              snapshots={snapshots}
              onToggleReadOnlyLock={handleToggleReadOnlyLock}
              onExportBackupFile={handleExportBackupFile}
              onImportBackupFile={handleImportBackupFile}
              onSyncFideFromCloud={() => refreshFromFirestore('fide')}
              onPushFideToCloud={() =>
                persistUpdate(dbState, {
                  allowSuspiciousDrop: true,
                  bypassReadOnlyLock: true,
                  skipAutoCreateOpponentsFromGames: true,
                })
              }
              onSyncFriendlyFromCloud={() => refreshFromFirestore('friendly')}
              onPushFriendlyToCloud={() =>
                persistFriendlyUpdate(friendlyDbState, {
                  allowSuspiciousDrop: true,
                  bypassReadOnlyLock: true,
                  skipAutoCreateOpponentsFromGames: true,
                })
              }
              onMigrateFromLegacyJsonBin={handleMigrateFromLegacyJsonBin}
              onRestoreDeletedItem={handleRestoreDeletedItem}
              onRemoveDeletedItem={(id) =>
                setDeletedVault(removeDeletedItemFromVault(id))
              }
              onClearDeletedVault={() => {
                clearDeletedVault();
                setDeletedVault([]);
              }}
              onCreateSnapshot={(ledger, reason) => {
                const payload = ledger === 'fide' ? dbState : friendlyDbState;
                setSnapshots(createLocalSnapshot(ledger, reason, payload));
              }}
              onDeleteSnapshot={(id) =>
                setSnapshots(deleteLocalSnapshot(id))
              }
              onRestoreFullSnapshot={async (snap) => {
                if (snap.ledger === 'fide') {
                  setSnapshots(
                    createAutoSnapshotIfSignificant(
                      'fide',
                      'Sauvegarde auto avant restauration snapshot',
                      dbState,
                      true
                    )
                  );
                  await persistUpdate(snap.payload as FideLedgerDatabase, {
                    allowSuspiciousDrop: true,
                    bypassReadOnlyLock: true,
                  });
                } else {
                  setSnapshots(
                    createAutoSnapshotIfSignificant(
                      'friendly',
                      'Sauvegarde auto Amical avant restauration snapshot',
                      friendlyDbState,
                      true
                    )
                  );
                  await persistFriendlyUpdate(
                    snap.payload as FriendlyLedgerDatabase,
                    {
                      allowSuspiciousDrop: true,
                      bypassReadOnlyLock: true,
                    }
                  );
                }
              }}
              onRestoreSelectiveFromSnapshot={async (snap, part) => {
                if (snap.ledger === 'fide') {
                  setSnapshots(
                    createAutoSnapshotIfSignificant(
                      'fide',
                      `Sauvegarde auto avant restauration ciblée (${part})`,
                      dbState,
                      true
                    )
                  );
                  const p = snap.payload as FideLedgerDatabase;
                  await persistUpdate(
                    {
                      ...dbState,
                      [part]: p[part],
                    },
                    { allowSuspiciousDrop: true, bypassReadOnlyLock: true }
                  );
                } else {
                  setSnapshots(
                    createAutoSnapshotIfSignificant(
                      'friendly',
                      `Sauvegarde auto Amical avant restauration ciblée (${part})`,
                      friendlyDbState,
                      true
                    )
                  );
                  const p = snap.payload as FriendlyLedgerDatabase;
                  await persistFriendlyUpdate(
                    {
                      ...friendlyDbState,
                      [part]: p[part],
                    },
                    { allowSuspiciousDrop: true, bypassReadOnlyLock: true }
                  );
                }
              }}
              onRestoreSingleEntity={handleRestoreSingleEntity}
              onUpdateTwoFactorAuth={handleUpdateTwoFactorAuth}
            />
          )}
          </main>
        </div>

        {/* Footer discret Obsidian (avec marge basse mobile pour ne pas être masqué par la bottom bar) */}
        <footer className="mt-10 border-t border-[#1F2733] bg-[#0F131A] px-4 sm:px-8 pt-4 pb-24 md:py-4 text-xs text-[#6C788B] flex flex-wrap items-center justify-between gap-2 sm:gap-4">
          <div className="font-mono text-[11px] truncate max-w-full">
            FIDE Chess Ledger · Cloud Firestore ({firebaseUser.email || currentUid})
          </div>
          <div className="font-mono text-[11px]">
            Synchro temps réel :{' '}
            {dbState.updatedAt
              ? new Date(dbState.updatedAt).toLocaleString('fr-FR')
              : '—'}
          </div>
        </footer>
      </div>

      {/* MENU FIXE EN BAS SUR TÉLÉPHONE (Bottom Tab Bar) */}
      <nav
        aria-label="Menu principal mobile"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#0F131A]/95 backdrop-blur-lg border-t border-[#1F2733] pb-safe shadow-[0_-8px_28px_rgba(0,0,0,0.45)]"
      >
        <div className="grid grid-cols-6 items-stretch">
          {(
            [
              { id: 'dashboard', shortLabel: 'Accueil', icon: LayoutDashboard },
              {
                id: 'tournaments',
                shortLabel: 'Tournois',
                icon: Trophy,
                badge: tournaments.length > 0 ? tournaments.length : undefined,
              },
              {
                id: 'games',
                shortLabel: 'Parties',
                icon: Swords,
                badge: games.length > 0 ? games.length : undefined,
              },
              {
                id: 'players',
                shortLabel: 'Joueurs',
                icon: Users,
                badge: opponents.length > 0 ? opponents.length : undefined,
              },
              { id: 'statistics', shortLabel: 'Stats', icon: TrendingUp },
            ] as {
              id: ActiveTab;
              shortLabel: string;
              icon: React.ComponentType<{ className?: string }>;
              badge?: number;
            }[]
          ).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id && !isMobileMoreOpen;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'players') setSelectedOpponentId(null);
                  setActiveTab(item.id);
                  setIsMobileMoreOpen(false);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`relative flex flex-col items-center justify-center gap-1 py-2 px-0.5 min-h-[56px] transition-colors cursor-pointer ${
                  active
                    ? 'text-emerald-400'
                    : 'text-[#8C98AA] active:text-[#F1F4F8]'
                }`}
              >
                {active && (
                  <span className="absolute top-0 w-6 h-0.5 rounded-full bg-emerald-400" />
                )}
                <div className="relative">
                  <Icon className="w-5 h-5" />
                  {item.badge !== undefined && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[#D4A853] text-[#0B0E12] text-[9px] font-mono font-bold leading-none inline-flex items-center justify-center border border-[#0F131A]">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </div>
                <span className="text-[10px] font-semibold tracking-tight truncate max-w-full">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setIsMobileMoreOpen((prev) => !prev)}
            className={`relative flex flex-col items-center justify-center gap-1 py-2 px-0.5 min-h-[56px] transition-colors cursor-pointer ${
              isMobileMoreOpen ||
              activeTab === 'friendly' ||
              activeTab === 'settings'
                ? 'text-[#D4A853]'
                : 'text-[#8C98AA] active:text-[#F1F4F8]'
            }`}
          >
            {(isMobileMoreOpen ||
              activeTab === 'friendly' ||
              activeTab === 'settings') && (
              <span className="absolute top-0 w-6 h-0.5 rounded-full bg-[#D4A853]" />
            )}
            <div className="relative">
              <MoreHorizontal className="w-5 h-5" />
              {deletedVault.length > 0 && (
                <span className="absolute -top-1.5 -right-2 min-w-[15px] h-[15px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-mono font-bold leading-none inline-flex items-center justify-center border border-[#0F131A]">
                  {deletedVault.length}
                </span>
              )}
            </div>
            <span className="text-[10px] font-semibold tracking-tight">
              Plus
            </span>
          </button>
        </div>
      </nav>

      {/* TIROIR MOBILE "PLUS" (Amical, Paramètres, Profil, Déconnexion) */}
      {isMobileMoreOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 flex flex-col justify-end bg-black/70 backdrop-blur-xs"
          onClick={() => setIsMobileMoreOpen(false)}
        >
          <div
            className="bg-[#131820] border-t border-[#2B3647] rounded-t-3xl p-5 pb-safe space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-[#323E52] mx-auto" />

            <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#19202B] border border-[#263142]">
              <div className="flex items-center gap-3 min-w-0">
                <FederationFlag code={profile?.federation || 'FRA'} size="md" />
                <div className="min-w-0">
                  <div className="font-display font-bold text-sm text-[#F1F4F8] truncate">
                    {profile?.displayName || 'Mon Profil FIDE'}
                  </div>
                  <div className="text-[11px] font-mono text-[#9BA7B8] mt-0.5">
                    Std <span className="text-emerald-400 font-bold">{dashboardStats.currentStd}</span> · Rap{' '}
                    <span className="text-[#D4A853] font-bold">{dashboardStats.currentRapid}</span> · Blz{' '}
                    <span className="text-sky-400 font-bold">{dashboardStats.currentBlitz}</span>
                  </div>
                </div>
              </div>
              <IconButton
                variant="surface"
                size="sm"
                label="Modifier mon profil"
                onClick={() => {
                  setIsMobileMoreOpen(false);
                  setIsProfileModalOpen(true);
                }}
              >
                <UserCheck className="w-4 h-4 text-emerald-400" />
              </IconButton>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('friendly');
                  setIsMobileMoreOpen(false);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`p-3.5 rounded-2xl border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  activeTab === 'friendly'
                    ? 'bg-[#D4A853]/15 border-[#D4A853]/40 text-[#F1F4F8]'
                    : 'bg-[#19202B] border-[#263142] text-[#CBD5E1]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Coffee className="w-4 h-4 text-[#D4A853] shrink-0" />
                  <div className="min-w-0">
                    <div className="font-bold truncate">Amical</div>
                    <div className="text-[10px] text-[#6C788B]">
                      {friendlyGames.length} partie(s)
                    </div>
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('settings');
                  setIsMobileMoreOpen(false);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`p-3.5 rounded-2xl border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  activeTab === 'settings'
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-[#F1F4F8]'
                    : 'bg-[#19202B] border-[#263142] text-[#CBD5E1]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Settings className="w-4 h-4 text-emerald-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="font-bold truncate">Paramètres</div>
                    <div className="text-[10px] text-[#6C788B]">
                      Firebase & Cache
                    </div>
                  </div>
                </div>
              </button>

              <button
                type="button"
                disabled={isAnySyncing}
                onClick={() => {
                  refreshFromFirestore(
                    activeTab === 'friendly' ? 'friendly' : 'fide'
                  );
                  setIsMobileMoreOpen(false);
                }}
                className="p-3.5 rounded-2xl border bg-[#19202B] border-[#263142] text-[#CBD5E1] text-left flex items-center gap-2.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-4 h-4 text-sky-400 shrink-0 ${
                    isAnySyncing ? 'animate-spin' : ''
                  }`}
                />
                <div>
                  <div className="font-bold">Synchroniser</div>
                  <div className="text-[10px] text-[#6C788B]">Cloud Firestore</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsMobileMoreOpen(false);
                  handleLogout();
                }}
                className="p-3.5 rounded-2xl border bg-rose-500/10 border-rose-500/30 text-rose-300 text-left flex items-center gap-2.5 cursor-pointer"
              >
                <LogOut className="w-4 h-4 text-rose-400 shrink-0" />
                <div>
                  <div className="font-bold">Déconnexion</div>
                  <div className="text-[10px] text-rose-400/80">Changer de compte</div>
                </div>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setIsMobileMoreOpen(false)}
              className="w-full py-3 rounded-xl bg-[#19202B] border border-[#2B3647] text-xs font-semibold text-[#9BA7B8] cursor-pointer"
            >
              Fermer le menu
            </button>
          </div>
        </div>
      )}

      {isProfileModalOpen && (
        <ProfileModal
          profile={profile}
          defaultDisplayName={profile?.displayName}
          onClose={() => setIsProfileModalOpen(false)}
          onSave={handleSaveProfile}
        />
      )}

      {/* TOAST FLOTTANT ANNULER (UNDO) APRÈS SUPPRESSION */}
      {undoToast && (
        <div className="fixed bottom-20 md:bottom-5 right-4 left-4 sm:left-auto sm:max-w-md z-50 bg-[#19202B] border border-[#D4A853]/50 rounded-2xl p-3.5 shadow-2xl flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldCheck className="w-4 h-4 text-[#D4A853] shrink-0" />
            <div className="min-w-0">
              <div className="font-semibold text-[#F1F4F8] truncate">
                {undoToast.message}
              </div>
              <div className="text-[11px] text-[#9BA7B8]">
                Copié dans la Corbeille de secours
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={async () => {
                const target = undoToast.item;
                setUndoToast(null);
                await handleRestoreDeletedItem(target);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Annuler</span>
            </button>
            <button
              type="button"
              onClick={() => setUndoToast(null)}
              aria-label="Fermer"
              className="p-1 text-[#9BA7B8] hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* MODALE A2F ANTI-ÉCRASEMENT / CHUTE DE DONNÉES */}
      <TwoFactorChallengeModal
        isOpen={Boolean(suspiciousWriteChallenge)}
        variant="danger"
        badgeLabel="Garde-fou Anti-Perte de Données · A2F"
        title={suspiciousWriteChallenge?.title || ''}
        subtitle={suspiciousWriteChallenge?.subtitle || ''}
        itemLabel={suspiciousWriteChallenge?.itemLabel || ''}
        details={suspiciousWriteChallenge?.details}
        requireCheckbox
        checkboxLabel="Je confirme que cette réduction massive de données est volontaire."
        confirmLabel="Confirmer avec A2F"
        twoFactorAuth={profile?.twoFactorAuth}
        accountName={profile?.displayName}
        onUpdateTwoFactorAuth={handleUpdateTwoFactorAuth}
        onCancel={() => setSuspiciousWriteChallenge(null)}
        onVerifiedConfirm={async () => {
          if (!suspiciousWriteChallenge) return;
          const act = suspiciousWriteChallenge;
          setSuspiciousWriteChallenge(null);
          await act.onConfirm();
        }}
      />
    </div>
  );
}

