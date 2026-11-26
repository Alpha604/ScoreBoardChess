import React, { useCallback, useEffect, useState } from 'react';
import { User, signInWithPopup, signOut } from 'firebase/auth';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Crown,
  Flame,
  Lock,
  LogIn,
  ShieldCheck,
} from 'lucide-react';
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

        // Premier passage dans Firebase pour ce compte Google :
        // on reprend éventuellement les infos du cache local (dont l'A2F existante si présente)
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
      // onAuthStateChanged mettra à jour `firebaseUser` et déclenchera `inspectUserProfileFor2FA`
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

      // S'assurer que le profil (avec A2F) existe bien dans Firestore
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
      <div className="min-h-screen bg-[#0B0E12] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-[#131820] border border-[#232C3A] rounded-2xl p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-[#19202B] border border-[#D4A853]/40 text-[#D4A853] flex items-center justify-center mx-auto animate-pulse">
            <Crown className="w-6 h-6" />
          </div>
          <div className="text-sm font-semibold text-[#F1F4F8]">
            Initialisation de Firebase Auth & Cloud Firestore...
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0B0E12] flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-[#131820] border border-[#232C3A] rounded-2xl p-6 sm:p-8 space-y-6 shadow-2xl">
        <div className="space-y-3 text-center">
          <div className="w-12 h-12 rounded-xl bg-[#19202B] border border-[#D4A853]/40 text-[#D4A853] flex items-center justify-center mx-auto">
            <Crown className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[#F1F4F8] font-display">
            FIDE Chess Ledger
          </h1>
          <p className="text-xs text-[#9BA7B8] leading-relaxed">
            {step === 'google_auth'
              ? 'Synchronisation temps réel Firebase Firestore protégée par compte Google + Microsoft Authenticator.'
              : step === 'totp_verify'
              ? 'Vérification A2F obligatoire pour déverrouiller vos données Firebase.'
              : 'Configurez Microsoft Authenticator pour finaliser votre accès Firebase.'}
          </p>
        </div>

        {error && (
          <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs font-medium text-rose-300 break-words">
            {error}
          </div>
        )}

        {/* ÉTAPE 1 : CONNEXION GOOGLE FIREBASE */}
        {step === 'google_auth' && (
          <div className="space-y-4">
            <div className="p-3.5 bg-[#19202B] border border-emerald-500/25 rounded-xl flex items-start gap-2.5 text-xs text-[#CBD5E1]">
              <Flame className="w-4 h-4 text-[#D4A853] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-semibold text-emerald-300 flex items-center gap-1.5">
                  <span>Cloud Firestore Temps Réel</span>
                  <MicrosoftLogo className="w-3.5 h-3.5" />
                </div>
                <p className="text-[#9BA7B8] text-[11px] leading-relaxed">
                  Toutes vos parties classées, tournois, statistiques mensuelles,
                  adversaires et parties amicales sont synchronisés instantanément
                  et isolés sur votre compte.
                </p>
              </div>
            </div>

            <div className="p-3.5 bg-[#19202B] border border-[#263142] rounded-xl flex items-center gap-2.5 text-xs text-[#9BA7B8]">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                Double verrouillage : <strong className="text-[#F1F4F8]">Google</strong> +{' '}
                <strong className="text-[#F1F4F8]">Microsoft Authenticator (A2F)</strong>
              </span>
            </div>

            <button
              type="button"
              disabled={isLoading}
              onClick={handleGoogleSignIn}
              className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold flex items-center justify-center gap-2.5 transition-colors cursor-pointer disabled:opacity-60"
            >
              <LogIn
                className={`w-4 h-4 ${isLoading ? 'animate-pulse' : ''}`}
              />
              <span>
                {isLoading
                  ? 'Connexion Google en cours...'
                  : 'Se connecter avec Google'}
              </span>
            </button>
          </div>
        )}

        {/* ÉTAPE 2A : VÉRIFICATION CODE MICROSOFT AUTHENTICATOR */}
        {step === 'totp_verify' && firebaseUser && resolvedProfile && (
          <form onSubmit={handleVerifyTotpLogin} className="space-y-4">
            <div className="p-4 rounded-xl bg-[#19202B] border border-[#263142] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[#F1F4F8]">
                  <MicrosoftLogo className="w-4 h-4 shrink-0" />
                  <span>Microsoft Authenticator</span>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-mono text-sky-400">
                  <Clock className="w-3 h-3" />
                  {totpRemaining}s
                </span>
              </div>

              <div className="text-[11px] text-[#9BA7B8] space-y-0.5">
                <div>
                  Compte Google :{' '}
                  <strong className="text-[#F1F4F8] font-mono">
                    {firebaseUser.email || firebaseUser.uid}
                  </strong>
                </div>
                <div>
                  Profil A2F :{' '}
                  <strong className="text-emerald-400">
                    {resolvedProfile.twoFactorAuth?.accountLabel ||
                      resolvedProfile.displayName}
                  </strong>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#CBD5E1] mb-1.5">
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
                  className="w-full px-4 py-3 text-center font-mono text-xl tracking-[0.4em] font-bold bg-[#131820] border border-[#2B3647] focus:border-emerald-500 rounded-xl text-[#F1F4F8] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleSwitchGoogleAccount}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#19202B] hover:bg-[#232C3A] border border-[#2B3647] text-xs font-semibold text-[#CBD5E1] cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Changer de compte</span>
              </button>

              <button
                type="submit"
                disabled={isLoading || otpCode.length !== 6}
                className="flex-1 inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-[#19202B] disabled:text-[#6C788B] disabled:border disabled:border-[#263142] text-white text-xs font-bold transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                {otpCode.length === 6 ? (
                  <ShieldCheck className="w-4 h-4" />
                ) : (
                  <Lock className="w-4 h-4" />
                )}
                <span>
                  {isLoading ? 'Vérification...' : 'Valider & Ouvrir Firebase'}
                </span>
              </button>
            </div>
          </form>
        )}

        {/* ÉTAPE 2B : CONFIGURATION A2F OBLIGATOIRE LORS DE LA PREMIÈRE CONNEXION */}
        {step === 'totp_setup' && firebaseUser && resolvedProfile && (
          <div className="space-y-4">
            <div className="p-3 rounded-xl bg-[#D4A853]/10 border border-[#D4A853]/30 text-xs text-[#F3D79B]">
              Connecté en tant que{' '}
              <strong className="font-mono">
                {firebaseUser.email || firebaseUser.uid}
              </strong>
              . Scannez ce QR Code avec{' '}
              <strong>Microsoft Authenticator</strong> pour activer la
              protection A2F sur votre base Firebase.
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
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#19202B] hover:bg-[#232C3A] border border-[#2B3647] text-xs font-semibold text-[#CBD5E1] cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Changer de compte Google</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
