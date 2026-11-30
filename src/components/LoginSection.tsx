import React, { useCallback, useEffect, useState } from 'react';
import { User, signInWithPopup, signOut } from 'firebase/auth';
import {
  ArrowLeft,
  Clock,
  Lock,
  LogIn,
  ShieldCheck,
} from 'lucide-react';
import chessLoginHeroImg from '../assets/images/chess_login_hero_1796043490731.jpg';
import { auth, googleProvider } from '../firebase';
import {
  fetchPlayerProfileFromFirestore,
  upsertPlayerProfileInFirestore,
} from '../services/firebaseLedgerService';
import {
  DEFAULT_PLAYER_PROFILE,
  loadLocalCache,
  setTwoFactorVerifiedForUid,
} from '../services/ledgerStorageService';
import { PlayerProfile, TwoFactorAuthConfig } from '../types/fide';
import { sanitizePlayerProfilePayload } from '../utils/fideValidation';
import { getTotpSecondsRemaining, verifyTotpCode } from '../utils/totp';
import { ChessCrest } from './ChessCrest';
import {
  MicrosoftAuthenticatorPanel,
  MicrosoftLogo,
} from './MicrosoftAuthenticatorPanel';

interface LoginSectionProps {
  firebaseUser: User | null;
  authReady: boolean;
  defaultName: string;
  onAuthenticated: (uid: string, profile: PlayerProfile) => Promise<void>;
}

type LoginStep = 'google_auth' | 'totp_verify' | 'totp_setup';

export const LoginSection: React.FC<LoginSectionProps> = ({
  firebaseUser,
  authReady,
  defaultName,
  onAuthenticated,
}) => {
  const [step, setStep] = useState<LoginStep>('google_auth');
  const [resolvedProfile, setResolvedProfile] = useState<PlayerProfile | null>(
    null
  );
  const [otpCode, setOtpCode] = useState('');
  const [totpRemaining, setTotpRemaining] = useState(() =>
    getTotpSecondsRemaining()
  );
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  useEffect(() => {
    if (step !== 'totp_verify') return;
    setTotpRemaining(getTotpSecondsRemaining());
    const timer = setInterval(() => {
      setTotpRemaining(getTotpSecondsRemaining());
    }, 1000);
    return () => clearInterval(timer);
  }, [step]);

  const inspectUserProfileFor2FA = useCallback(
    async (user: User) => {
      setIsLoading(true);
      setError(null);
      try {
        const remoteProfile = await fetchPlayerProfileFromFirestore(user.uid);
        const localCached = loadLocalCache();

        if (remoteProfile) {
          setResolvedProfile(remoteProfile);
          if (
            remoteProfile.twoFactorAuth?.enabled &&
            remoteProfile.twoFactorAuth?.secret
          ) {
            setStep('totp_verify');
          } else if (
            localCached?.profile.twoFactorAuth?.enabled &&
            localCached?.profile.twoFactorAuth?.secret
          ) {
            setResolvedProfile({
              ...remoteProfile,
              twoFactorAuth: localCached.profile.twoFactorAuth,
            });
            setStep('totp_verify');
          } else {
            setStep('totp_setup');
          }
          return;
        }

        const baseProfile: PlayerProfile = sanitizePlayerProfilePayload(
          user.uid,
          {
            ...(localCached?.profile || DEFAULT_PLAYER_PROFILE),
            displayName:
              (localCached?.profile.displayName &&
              localCached.profile.displayName !== 'Mon Profil Échecs'
                ? localCached.profile.displayName
                : user.displayName || defaultName || 'Mon Profil Échecs'),
          }
        );

        setResolvedProfile(baseProfile);
        if (
          baseProfile.twoFactorAuth?.enabled &&
          baseProfile.twoFactorAuth?.secret
        ) {
          setStep('totp_verify');
        } else {
          setStep('totp_setup');
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Erreur lors de la lecture du profil Firebase.';
        try {
          const parsed = JSON.parse(msg);
          setError(parsed.error || msg);
        } catch {
          setError(msg);
        }
      } finally {
        setIsLoading(false);
      }
    },
    [defaultName]
  );

  useEffect(() => {
    if (!authReady) return;
    if (firebaseUser) {
      inspectUserProfileFor2FA(firebaseUser);
    } else {
      setStep('google_auth');
      setResolvedProfile(null);
      setOtpCode('');
    }
  }, [authReady, firebaseUser, inspectUserProfileFor2FA]);

  const handleGoogleSignIn = async () => {
    setError(null);
    setIsLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        setError('Fenêtre de connexion Google fermée avant la fin.');
      } else if (code === 'auth/popup-blocked') {
        setError(
          'Votre navigateur a bloqué la fenêtre Google. Autorisez les pop-ups pour ce site puis réessayez.'
        );
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Impossible de vous connecter avec Google.'
        );
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleSwitchGoogleAccount = async () => {
    setError(null);
    setOtpCode('');
    await signOut(auth);
    setStep('google_auth');
    setResolvedProfile(null);
  };

  const handleVerifyTotpLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !resolvedProfile?.twoFactorAuth?.secret) return;

    const clean = otpCode.replace(/\D/g, '');
    if (clean.length !== 6) {
      setError(
        'Veuillez saisir les 6 chiffres affichés dans Microsoft Authenticator.'
      );
      return;
    }

    setError(null);
    setIsLoading(true);
    try {
      const valid = await verifyTotpCode(
        resolvedProfile.twoFactorAuth.secret,
        clean
      );
      if (!valid) {
        setError(
          'Code Microsoft Authenticator invalide ou expiré. Vérifiez votre téléphone.'
        );
        return;
      }

      await upsertPlayerProfileInFirestore(firebaseUser.uid, resolvedProfile);
      setTwoFactorVerifiedForUid(firebaseUser.uid);
      await onAuthenticated(firebaseUser.uid, resolvedProfile);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erreur lors de la validation de connexion.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleCompleteInitial2faSetup = async (
    next2fa: TwoFactorAuthConfig | undefined
  ) => {
    if (!firebaseUser || !resolvedProfile || !next2fa?.enabled || !next2fa.secret) {
      return;
    }
    const updatedProfile: PlayerProfile = {
      ...resolvedProfile,
      uid: firebaseUser.uid,
      twoFactorAuth: next2fa,
    };
    await upsertPlayerProfileInFirestore(firebaseUser.uid, updatedProfile);
    setTwoFactorVerifiedForUid(firebaseUser.uid);
    await onAuthenticated(firebaseUser.uid, updatedProfile);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#090B0E] chess-grid-subtle flex items-center justify-center p-6">
        <div className="max-w-sm w-full bg-[#11151C] border border-[#202734] rounded-2xl p-8 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-[#171C26] border border-[#D4A853]/35 text-[#D4A853] flex items-center justify-center mx-auto">
            <ChessCrest className="w-7 h-7" />
          </div>
          <div className="font-display text-base font-semibold text-[#F3F5F8]">
            Ouverture de l’Atelier FIDE
          </div>
          <p className="text-xs text-[#8F9CB0]">
            Initialisation de Firebase Auth & Cloud Firestore...
          </p>
        </div>
      </div>
    );
  }

  const totpProgressPct = Math.round((totpRemaining / 30) * 100);

  return (
    <div className="min-h-screen bg-[#090B0E] text-[#F3F5F8] grid grid-cols-1 lg:grid-cols-12">
      {/* PANNEAU ÉDITORIAL GAUCHE (7 colonnes desktop, bandeau élégant mobile) */}
      <div className="relative lg:col-span-7 min-h-[240px] lg:min-h-screen overflow-hidden bg-[#0D1016] border-b lg:border-b-0 lg:border-r border-[#202734] flex flex-col justify-between p-6 sm:p-10 lg:p-14">
        {!heroImgFailed ? (
          <img
            src={chessLoginHeroImg}
            alt="Roi et Dame Staunton en ébène sur échiquier d'obsidienne"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-center opacity-75"
          />
        ) : (
          <div className="absolute inset-0 chess-grid-subtle bg-[radial-gradient(circle_at_70%_35%,rgba(212,168,83,0.14),transparent_60%)]" />
        )}

        {/* Dégradés de contraste mesurés pour lisibilité parfaite du texte éditorial */}
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#090B0E] via-[#090B0E]/65 to-[#090B0E]/35"
          aria-hidden="true"
        />
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#090B0E]/85 via-[#090B0E]/35 to-transparent"
          aria-hidden="true"
        />

        {/* En-tête de marque */}
        <div className="relative z-10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#11151C]/90 border border-[#D4A853]/35 text-[#D4A853] flex items-center justify-center backdrop-blur-sm">
            <ChessCrest className="w-6 h-6" />
          </div>
          <div>
            <div className="font-display text-lg font-semibold tracking-tight text-[#F3F5F8]">
              FIDE Chess Ledger
            </div>
            <div className="text-xs text-[#9BA7B8]">
              Carnet de compétition & suivi Elo
            </div>
          </div>
        </div>

        {/* Manifeste typographique */}
        <div className="relative z-10 max-w-xl space-y-5 mt-8 lg:mt-0">
          <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-semibold tracking-tight text-[#F3F5F8] leading-[1.1]">
            Chaque ronde classée, archivée avec rigueur.
          </h1>
          <p className="text-sm sm:text-base text-[#C4CDD9] leading-relaxed max-w-lg">
            Tournois officiels, répertoire PGN, variations mensuelles FIDE et
            parties amicales synchronisés en temps réel sous double protection.
          </p>

          <div className="hidden sm:grid grid-cols-3 gap-6 pt-5 border-t border-[#F3F5F8]/12 text-xs">
            <div>
              <div className="font-mono text-[#D4A853] font-semibold">
                M → M+1
              </div>
              <div className="text-[#9BA7B8] mt-1">
                Calcul FIDE mensuel fidèle
              </div>
            </div>
            <div>
              <div className="font-mono text-emerald-400 font-semibold">
                Firestore Live
              </div>
              <div className="text-[#9BA7B8] mt-1">
                Synchronisation multi-appareils
              </div>
            </div>
            <div>
              <div className="font-mono text-[#F3F5F8] font-semibold">
                A2F Microsoft
              </div>
              <div className="text-[#9BA7B8] mt-1">
                Verrouillage TOTP obligatoire
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* PANNEAU D'AUTHENTIFICATION DROIT (5 colonnes) */}
      <div className="lg:col-span-5 flex items-center justify-center p-6 sm:p-10 lg:p-14 bg-[#090B0E]">
        <div className="w-full max-w-md space-y-7">
          <div className="space-y-2">
            <div className="text-xs font-medium text-[#D4A853] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4" />
              <span>
                {step === 'google_auth'
                  ? 'Accès sécurisé · Étape 1 / 2'
                  : step === 'totp_verify'
                  ? 'Double authentification · Étape 2 / 2'
                  : 'Activation A2F requise'}
              </span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F3F5F8] tracking-tight">
              {step === 'google_auth'
                ? 'Ouvrir votre carnet'
                : step === 'totp_verify'
                ? 'Code Microsoft Authenticator'
                : 'Associer votre téléphone'}
            </h2>
            <p className="text-sm text-[#9BA7B8] leading-relaxed">
              {step === 'google_auth'
                ? 'Connectez-vous avec votre compte Google pour retrouver vos données Cloud Firestore.'
                : step === 'totp_verify'
                ? 'Saisissez le code temporaire à 6 chiffres pour déverrouiller vos tournois et parties.'
                : 'Scannez ce QR Code avec Microsoft Authenticator pour finaliser votre accès.'}
            </p>
          </div>

          {error && (
            <div className="p-3.5 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs font-medium text-rose-300 break-words">
              {error}
            </div>
          )}

          {/* ÉTAPE 1 : CONNEXION GOOGLE FIREBASE */}
          {step === 'google_auth' && (
            <div className="space-y-6">
              <div className="divide-y divide-[#202734] border-y border-[#202734] text-xs">
                <div className="py-3.5 flex items-center justify-between gap-4">
                  <span className="text-[#9BA7B8]">Base cloud</span>
                  <span className="font-medium text-[#F3F5F8] flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    Cloud Firestore isolé
                  </span>
                </div>
                <div className="py-3.5 flex items-center justify-between gap-4">
                  <span className="text-[#9BA7B8]">Protection</span>
                  <span className="font-medium text-[#F3F5F8] flex items-center gap-2">
                    <MicrosoftLogo className="w-3.5 h-3.5" />
                    Google + Microsoft Authenticator
                  </span>
                </div>
                <div className="py-3.5 flex items-center justify-between gap-4">
                  <span className="text-[#9BA7B8]">Sauvegarde locale</span>
                  <span className="font-medium text-[#F3F5F8]">
                    Corbeille &amp; 25 points de restauration
                  </span>
                </div>
              </div>

              <button
                type="button"
                disabled={isLoading}
                onClick={handleGoogleSignIn}
                className="w-full h-12 rounded-xl bg-[#D4A853] hover:bg-[#E1B968] text-[#110D05] text-sm font-semibold flex items-center justify-center gap-2.5 transition-all duration-150 cursor-pointer disabled:opacity-60 shadow-[0_6px_24px_rgba(212,168,83,0.18)]"
              >
                <LogIn className="w-4 h-4" />
                <span>
                  {isLoading
                    ? 'Connexion Google en cours...'
                    : 'Continuer avec Google'}
                </span>
              </button>
            </div>
          )}

          {/* ÉTAPE 2A : VÉRIFICATION CODE MICROSOFT AUTHENTICATOR */}
          {step === 'totp_verify' && firebaseUser && resolvedProfile && (
            <form onSubmit={handleVerifyTotpLogin} className="space-y-5">
              <div className="bg-[#11151C] border border-[#202734] rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#202734]">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#F3F5F8]">
                    <MicrosoftLogo className="w-4 h-4 shrink-0" />
                    <span>Microsoft Authenticator</span>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[#D4A853] tabular-nums">
                    <Clock className="w-3.5 h-3.5" />
                    {totpRemaining}s
                  </span>
                </div>

                {/* Barre discrète de validité 30s */}
                <div className="w-full h-1 rounded-full bg-[#1D2431] overflow-hidden">
                  <div
                    className="h-full bg-[#D4A853] transition-all duration-500"
                    style={{ width: `${totpProgressPct}%` }}
                  />
                </div>

                <div className="text-xs text-[#9BA7B8] space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span>Compte</span>
                    <strong className="text-[#F3F5F8] font-mono truncate">
                      {firebaseUser.email || firebaseUser.uid}
                    </strong>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>Libellé A2F</span>
                    <strong className="text-emerald-400 truncate">
                      {resolvedProfile.twoFactorAuth?.accountLabel ||
                        resolvedProfile.displayName}
                    </strong>
                  </div>
                </div>

                <div className="pt-1">
                  <label className="block text-xs font-medium text-[#CBD5E1] mb-2">
                    Code à 6 chiffres
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    autoFocus
                    value={otpCode}
                    onChange={(e) => {
                      setError(null);
                      setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                    }}
                    placeholder="000000"
                    className="w-full px-4 py-3.5 text-center font-mono text-2xl tracking-[0.42em] font-bold bg-[#090B0E] border border-[#2E384A] focus:border-[#D4A853] rounded-xl text-[#F3F5F8] focus:outline-none transition-colors"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={handleSwitchGoogleAccount}
                  className="inline-flex items-center gap-1.5 px-4 h-11 rounded-xl bg-[#171C26] hover:bg-[#1D2431] border border-[#242C3B] text-xs font-semibold text-[#CBD5E1] cursor-pointer transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Changer</span>
                </button>

                <button
                  type="submit"
                  disabled={isLoading || otpCode.length !== 6}
                  className="flex-1 inline-flex items-center justify-center gap-2 h-11 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-[#171C26] disabled:text-[#697588] disabled:border disabled:border-[#202734] text-[#06130E] text-xs font-bold transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  {otpCode.length === 6 ? (
                    <ShieldCheck className="w-4 h-4" />
                  ) : (
                    <Lock className="w-4 h-4" />
                  )}
                  <span>
                    {isLoading ? 'Vérification...' : 'Déverrouiller le carnet'}
                  </span>
                </button>
              </div>
            </form>
          )}

          {/* ÉTAPE 2B : CONFIGURATION A2F OBLIGATOIRE LORS DE LA PREMIÈRE CONNEXION */}
          {step === 'totp_setup' && firebaseUser && resolvedProfile && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-[#D4A853]/10 border border-[#D4A853]/30 text-xs text-[#F3D79B] leading-relaxed">
                Connecté en tant que{' '}
                <strong className="font-mono">
                  {firebaseUser.email || firebaseUser.uid}
                </strong>
                . Scannez ce QR Code avec{' '}
                <strong>Microsoft Authenticator</strong> pour activer la
                protection A2F.
              </div>

              <MicrosoftAuthenticatorPanel
                compact
                twoFactorAuth={resolvedProfile.twoFactorAuth}
                accountName={
                  resolvedProfile.displayName ||
                  firebaseUser.displayName ||
                  defaultName
                }
                onUpdateTwoFactorAuth={handleCompleteInitial2faSetup}
              />

              <div className="flex justify-start">
                <button
                  type="button"
                  onClick={handleSwitchGoogleAccount}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#171C26] hover:bg-[#1D2431] border border-[#242C3B] text-xs font-semibold text-[#CBD5E1] cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Changer de compte Google</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
