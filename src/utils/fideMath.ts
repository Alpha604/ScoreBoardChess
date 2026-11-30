import { FideGame, GameResult, GameTermination, PlayerColor } from '../types/fide';

/**
 * Official FIDE Handbook B.02 Rating Regulations Math:
 * 1. A difference in rating of more than 400 points shall be counted for rating purposes
 *    as though it were a difference of 400 points.
 * 2. Expected score E(D) = 1 / (1 + 10^(-D / 400)), rounded to 2 decimal places per FIDE table.
 * 3. Rating change Delta R = K * (S - E(D)), rounded to 1 decimal place.
 */
export function calculateFideExpectedScore(playerElo: number, opponentElo: number): number {
  const rawDiff = playerElo - opponentElo;
  const clampedDiff = Math.max(-400, Math.min(400, rawDiff));
  const expected = 1 / (1 + Math.pow(10, -clampedDiff / 400));
  return Math.round(expected * 100) / 100;
}

export function getPlayerScoreFromResult(result: GameResult, playerColor: PlayerColor): 0 | 0.5 | 1 {
  if (result === '1/2-1/2') return 0.5;
  if (result === '1-0') return playerColor === 'White' ? 1 : 0;
  return playerColor === 'Black' ? 1 : 0;
}

/**
 * Convertit le score du point de vue du joueur (1 = Victoire, 0.5 = Nulle, 0 = Défaite)
 * et sa couleur (White / Black) en notation FIDE officielle ('1-0', '1/2-1/2', '0-1').
 */
export function getResultFromPlayerScore(
  playerScore: 0 | 0.5 | 1,
  playerColor: PlayerColor
): GameResult {
  if (playerScore === 0.5) return '1/2-1/2';
  if (playerScore === 1) return playerColor === 'White' ? '1-0' : '0-1';
  return playerColor === 'White' ? '0-1' : '1-0';
}

export function calculateFideEloChange(
  playerElo: number,
  opponentElo: number,
  score: 0 | 0.5 | 1,
  kFactor: 10 | 20 | 40
): number {
  const expected = calculateFideExpectedScore(playerElo, opponentElo);
  const delta = kFactor * (score - expected);
  return Math.round(delta * 10) / 10;
}

/**
 * Official FIDE Table B.02.8.1a conversion from fractional score p to rating difference dp
 * for Tournament Performance Rating (Rp = Rc + dp).
 */
export function calculateFidePerformanceRating(games: Pick<FideGame, 'opponentElo' | 'playerScore'>[]): number {
  const validGames = games.filter((g) => g.opponentElo > 0);
  if (validGames.length === 0) return 0;
  const avgOpponentElo =
    validGames.reduce((acc, g) => acc + g.opponentElo, 0) / validGames.length;
  const totalScore = validGames.reduce((acc, g) => acc + g.playerScore, 0);
  const p = totalScore / validGames.length;

  if (p >= 1) return Math.round(avgOpponentElo + 800);
  if (p <= 0) return Math.round(avgOpponentElo - 800);

  // Inverse logistic formula matching FIDE dp table: dp = -400 * log10(1/p - 1)
  const dp = -400 * Math.log10(1 / p - 1);
  return Math.round(avgOpponentElo + dp);
}

export interface EcoOpeningEntry {
  eco: string;
  name: string;
  family: 'A' | 'B' | 'C' | 'D' | 'E';
  familyLabel: string;
  moves: string;
}

export const ECO_OPENINGS_CATALOG: EcoOpeningEntry[] = [
  { eco: 'A04', name: 'Ouverture Réti, Système Zukertort', family: 'A', familyLabel: 'Ouvertures de Flanc (A)', moves: '1. Nf3 d5' },
  { eco: 'A10', name: 'Ouverture Anglaise, Système Symétrique', family: 'A', familyLabel: 'Ouvertures de Flanc (A)', moves: '1. c4 c5' },
  { eco: 'A28', name: 'Ouverture Anglaise, Variante des Quatre Cavaliers', family: 'A', familyLabel: 'Ouvertures de Flanc (A)', moves: '1. c4 e5 2. Nc3 Nf6 3. Nf3 Nc6' },
  { eco: 'A45', name: 'Attaque Trompowsky', family: 'A', familyLabel: 'Ouvertures de Flanc (A)', moves: '1. d4 Nf6 2. Bg5' },
  { eco: 'A80', name: 'Défense Hollandaise, Variante Classique', family: 'A', familyLabel: 'Ouvertures de Flanc (A)', moves: '1. d4 f5' },
  { eco: 'B01', name: 'Défense Scandinave, Ligne Principale', family: 'B', familyLabel: 'Jeux Semi-Ouverts hors Française (B)', moves: '1. e4 d5 2. exd5 Qxd5' },
  { eco: 'B12', name: 'Défense Caro-Kann, Variante d’Avance', family: 'B', familyLabel: 'Jeux Semi-Ouverts hors Française (B)', moves: '1. e4 c6 2. d4 d5 3. e5' },
  { eco: 'B18', name: 'Défense Caro-Kann, Variante Classique', family: 'B', familyLabel: 'Jeux Semi-Ouverts hors Française (B)', moves: '1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Bf5' },
  { eco: 'B22', name: 'Défense Sicilienne, Variante Alapin (c3)', family: 'B', familyLabel: 'Jeux Semi-Ouverts hors Française (B)', moves: '1. e4 c5 2. c3' },
  { eco: 'B33', name: 'Défense Sicilienne, Variante Sveshnikov', family: 'B', familyLabel: 'Jeux Semi-Ouverts hors Française (B)', moves: '1. e4 c5 2. Nf3 Nc6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 e5' },
  { eco: 'B50', name: 'Défense Sicilienne, Système Rossolimo / Moscou', family: 'B', familyLabel: 'Jeux Semi-Ouverts hors Française (B)', moves: '1. e4 c5 2. Nf3 d6 3. Bb5+' },
  { eco: 'B90', name: 'Défense Sicilienne, Variante Najdorf', family: 'B', familyLabel: 'Jeux Semi-Ouverts hors Française (B)', moves: '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6' },
  { eco: 'C02', name: 'Défense Française, Variante d’Avance', family: 'C', familyLabel: 'Jeux Ouverts & Défense Française (C)', moves: '1. e4 e6 2. d4 d5 3. e5' },
  { eco: 'C11', name: 'Défense Française, Système Classique Steinitz', family: 'C', familyLabel: 'Jeux Ouverts & Défense Française (C)', moves: '1. e4 e6 2. d4 d5 3. Nc3 Nf6' },
  { eco: 'C18', name: 'Défense Française, Variante Winawer', family: 'C', familyLabel: 'Jeux Ouverts & Défense Française (C)', moves: '1. e4 e6 2. d4 d5 3. Nc3 Bb4' },
  { eco: 'C42', name: 'Défense Russe (Petrov)', family: 'C', familyLabel: 'Jeux Ouverts & Défense Française (C)', moves: '1. e4 e5 2. Nf3 Nf6' },
  { eco: 'C50', name: 'Partie Italienne, Giuoco Pianissimo', family: 'C', familyLabel: 'Jeux Ouverts & Défense Française (C)', moves: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. d3' },
  { eco: 'C54', name: 'Partie Italienne, Ligne Principale avec c3 et d4', family: 'C', familyLabel: 'Jeux Ouverts & Défense Française (C)', moves: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6' },
  { eco: 'C65', name: 'Partie Espagnole (Ruy Lopez), Défense Berlinoise', family: 'C', familyLabel: 'Jeux Ouverts & Défense Française (C)', moves: '1. e4 e5 2. Nf3 Nc6 3. Bb5 Nf6' },
  { eco: 'C88', name: 'Partie Espagnole, Variante Fermée Anti-Marshall', family: 'C', familyLabel: 'Jeux Ouverts & Défense Française (C)', moves: '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 O-O 8. a4' },
  { eco: 'D02', name: 'Système de Londres', family: 'D', familyLabel: 'Jeux Fermés & Défense Grünfeld (D)', moves: '1. d4 d5 2. Bf4 Nf6 3. e3' },
  { eco: 'D15', name: 'Défense Slave, Ligne Principale', family: 'D', familyLabel: 'Jeux Fermés & Défense Grünfeld (D)', moves: '1. d4 d5 2. c4 c6 3. Nf3 Nf6 4. Nc3' },
  { eco: 'D37', name: 'Gambit Dame Refusé, Variante des Trois Cavaliers', family: 'D', familyLabel: 'Jeux Fermés & Défense Grünfeld (D)', moves: '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Nf3' },
  { eco: 'D45', name: 'Défense Semi-Slave, Système Meran', family: 'D', familyLabel: 'Jeux Fermés & Défense Grünfeld (D)', moves: '1. d4 d5 2. c4 c6 3. Nf3 Nf6 4. Nc3 e6 5. e3' },
  { eco: 'D85', name: 'Défense Grünfeld, Variante d’Échange', family: 'D', familyLabel: 'Jeux Fermés & Défense Grünfeld (D)', moves: '1. d4 Nf6 2. c4 g6 3. Nc3 d5 4. cxd5 Nxd5' },
  { eco: 'E06', name: 'Ouverture Catalane, Variante Fermée', family: 'E', familyLabel: 'Défenses Indiennes (E)', moves: '1. d4 Nf6 2. c4 e6 3. g3 d5 4. Bg2 Be7 5. Nf3' },
  { eco: 'E15', name: 'Défense Ouest-Indienne', family: 'E', familyLabel: 'Défenses Indiennes (E)', moves: '1. d4 Nf6 2. c4 e6 3. Nf3 b6' },
  { eco: 'E32', name: 'Défense Nimzo-Indienne, Variante Classique (4.Qc2)', family: 'E', familyLabel: 'Défenses Indiennes (E)', moves: '1. d4 Nf6 2. c4 e6 3. Nc3 Bb4 4. Qc2' },
  { eco: 'E46', name: 'Défense Nimzo-Indienne, Système Rubinstein', family: 'E', familyLabel: 'Défenses Indiennes (E)', moves: '1. d4 Nf6 2. c4 e6 3. Nc3 Bb4 4. e3 O-O' },
  { eco: 'E97', name: 'Défense Est-Indienne, Variante Mar del Plata', family: 'E', familyLabel: 'Défenses Indiennes (E)', moves: '1. d4 Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6 5. Nf3 O-O 6. Be2 e5' },
];

export function formatPeriodLabel(period: string): string {
  const [year, month] = period.split('-');
  const months = [
    'Janv.',
    'Févr.',
    'Mars',
    'Avr.',
    'Mai',
    'Juin',
    'Juil.',
    'Août',
    'Sept.',
    'Oct.',
    'Nov.',
    'Déc.',
  ];
  const mIndex = parseInt(month, 10) - 1;
  if (mIndex >= 0 && mIndex < 12) {
    return `${months[mIndex]} ${year}`;
  }
  return period;
}

/**
 * Calcule le mois suivant au format YYYY-MM (ex: '2026-09' -> '2026-10', '2026-12' -> '2027-01').
 */
export function getNextMonthPeriod(period: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(period.trim());
  if (!match) return period;
  let year = parseInt(match[1], 10);
  let month = parseInt(match[2], 10) + 1;
  if (month > 12) {
    month = 1;
    year += 1;
  }
  return `${year}-${String(month).padStart(2, '0')}`;
}

/**
 * Règle FIDE officielle : un tournoi ou une partie joué(e) au mois M
 * compte pour la mise à jour / liste FIDE du mois suivant (M + 1).
 * Exemple : un tournoi joué en septembre (2026-09) compte pour octobre (2026-10).
 */
export function getFidePublicationPeriodFromDate(dateStr?: string): string {
  if (!dateStr || dateStr.length < 7) return '';
  const ym = dateStr.slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(ym)) return '';
  return getNextMonthPeriod(ym);
}

// ============================================================================
// TÉLÉMÉTRIE & ANALYTIQUES STATISTIQUES AVANCÉES
// ============================================================================

export interface StreakMetrics {
  currentWinStreak: number;
  bestWinStreak: number;
  currentUnbeatenStreak: number;
  bestUnbeatenStreak: number;
  currentLossStreak: number;
  last5Results: Array<'W' | 'D' | 'L'>;
}

export function computeGameStreaks(games: FideGame[]): StreakMetrics {
  const chrono = [...games].sort((a, b) => {
    const d = a.datePlayed.localeCompare(b.datePlayed);
    if (d !== 0) return d;
    return a.round - b.round;
  });

  let bestWin = 0;
  let curWin = 0;
  let bestUnbeaten = 0;
  let curUnbeaten = 0;
  let curLoss = 0;

  for (const g of chrono) {
    if (g.playerScore === 1) {
      curWin += 1;
      curUnbeaten += 1;
      curLoss = 0;
      bestWin = Math.max(bestWin, curWin);
      bestUnbeaten = Math.max(bestUnbeaten, curUnbeaten);
    } else if (g.playerScore === 0.5) {
      curWin = 0;
      curUnbeaten += 1;
      curLoss = 0;
      bestUnbeaten = Math.max(bestUnbeaten, curUnbeaten);
    } else {
      curWin = 0;
      curUnbeaten = 0;
      curLoss += 1;
    }
  }

  const last5Results = chrono.slice(-5).map((g) =>
    g.playerScore === 1 ? 'W' : g.playerScore === 0.5 ? 'D' : 'L'
  );

  return {
    currentWinStreak: curWin,
    bestWinStreak: bestWin,
    currentUnbeatenStreak: curUnbeaten,
    bestUnbeatenStreak: bestUnbeaten,
    currentLossStreak: curLoss,
    last5Results,
  };
}

export interface OpponentBracketStat {
  key: string;
  label: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  scorePct: number;
  avgOpponentElo: number;
  performance: number;
  netElo: number;
}

export function computeOpponentRatingBrackets(games: FideGame[]): OpponentBracketStat[] {
  const buckets = [
    { key: 'u1400', label: '< 1400', min: 1, max: 1399 },
    { key: '1400', label: '1400–1599', min: 1400, max: 1599 },
    { key: '1600', label: '1600–1799', min: 1600, max: 1799 },
    { key: '1800', label: '1800–1999', min: 1800, max: 1999 },
    { key: '2000p', label: '2000+', min: 2000, max: 9999 },
  ];

  return buckets.map((b) => {
    const bg = games.filter(
      (g) => !g.opponentEloUnknown && g.opponentElo >= b.min && g.opponentElo <= b.max
    );
    const wins = bg.filter((g) => g.playerScore === 1).length;
    const draws = bg.filter((g) => g.playerScore === 0.5).length;
    const losses = bg.filter((g) => g.playerScore === 0).length;
    const score = bg.reduce((acc, g) => acc + g.playerScore, 0);
    const netElo = Math.round(bg.reduce((acc, g) => acc + g.eloChange, 0) * 10) / 10;
    const avgOpponentElo =
      bg.length > 0
        ? Math.round(bg.reduce((acc, g) => acc + g.opponentElo, 0) / bg.length)
        : 0;
    return {
      key: b.key,
      label: b.label,
      games: bg.length,
      wins,
      draws,
      losses,
      scorePct: bg.length > 0 ? Math.round((score / bg.length) * 100) : 0,
      avgOpponentElo,
      performance: calculateFidePerformanceRating(bg),
      netElo,
    };
  });
}

export interface RoundEnduranceStat {
  roundNum: number;
  label: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  scorePct: number;
  netElo: number;
  avgDelta: number;
}

export function computeRoundEndurance(games: FideGame[]): RoundEnduranceStat[] {
  const map = new Map<number, FideGame[]>();
  for (const g of games) {
    const r = Math.min(9, Math.max(1, Math.round(g.round || 1)));
    const arr = map.get(r) || [];
    arr.push(g);
    map.set(r, arr);
  }

  return Array.from(map.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([roundNum, rg]) => {
      const wins = rg.filter((g) => g.playerScore === 1).length;
      const draws = rg.filter((g) => g.playerScore === 0.5).length;
      const losses = rg.filter((g) => g.playerScore === 0).length;
      const score = rg.reduce((acc, g) => acc + g.playerScore, 0);
      const netElo = Math.round(rg.reduce((acc, g) => acc + g.eloChange, 0) * 10) / 10;
      return {
        roundNum,
        label: roundNum === 9 ? 'R9+' : `R${roundNum}`,
        games: rg.length,
        wins,
        draws,
        losses,
        scorePct: Math.round((score / rg.length) * 100),
        netElo,
        avgDelta: Math.round((netElo / rg.length) * 10) / 10,
      };
    });
}

export interface EcoFamilyStat {
  family: 'A' | 'B' | 'C' | 'D' | 'E' | '?';
  label: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  winPct: number;
  scorePct: number;
  netElo: number;
  avgMoves: number;
}

const ECO_FAMILY_TITLES: Record<'A' | 'B' | 'C' | 'D' | 'E' | '?', string> = {
  A: 'Flanc & Anglaise',
  B: 'Semi-Ouvertes (Sicilienne, Caro)',
  C: 'Ouvertes & Française',
  D: 'Fermées & Grünfeld',
  E: 'Indiennes (Nimzo, Est-Ind.)',
  '?': 'Non classé / Libre',
};

export function computeEcoFamilyBreakdown(games: FideGame[]): EcoFamilyStat[] {
  const families: Array<'A' | 'B' | 'C' | 'D' | 'E' | '?'> = ['A', 'B', 'C', 'D', 'E', '?'];
  return families
    .map((fam) => {
      const fg = games.filter((g) => {
        const ch = (g.ecoCode || '').trim().toUpperCase().charAt(0);
        if (fam === '?') return !['A', 'B', 'C', 'D', 'E'].includes(ch);
        return ch === fam;
      });
      if (fg.length === 0 && fam === '?') return null;
      const wins = fg.filter((g) => g.playerScore === 1).length;
      const draws = fg.filter((g) => g.playerScore === 0.5).length;
      const losses = fg.filter((g) => g.playerScore === 0).length;
      const score = fg.reduce((acc, g) => acc + g.playerScore, 0);
      const netElo = Math.round(fg.reduce((acc, g) => acc + g.eloChange, 0) * 10) / 10;
      const withMoves = fg.filter((g) => (g.movesCount || 0) > 0);
      const avgMoves =
        withMoves.length > 0
          ? Math.round(withMoves.reduce((acc, g) => acc + g.movesCount, 0) / withMoves.length)
          : 0;
      return {
        family: fam,
        label: ECO_FAMILY_TITLES[fam],
        games: fg.length,
        wins,
        draws,
        losses,
        winPct: fg.length > 0 ? Math.round((wins / fg.length) * 100) : 0,
        scorePct: fg.length > 0 ? Math.round((score / fg.length) * 100) : 0,
        netElo,
        avgMoves,
      };
    })
    .filter((x): x is EcoFamilyStat => x !== null);
}

export interface TerminationStat {
  termination: GameTermination;
  labelFr: string;
  total: number;
  wins: number;
  draws: number;
  losses: number;
  pct: number;
}

const TERMINATION_LABELS_FR: Record<GameTermination, string> = {
  Checkmate: 'Échec et mat',
  Resignation: 'Abandon',
  'Time Forfeit': 'Temps écoulé',
  Agreement: 'Nulle par accord',
  Stalemate: 'Pat',
  'Threefold Repetition': 'Triple répétition',
  'Insufficient Material': 'Matériel insuffisant',
};

export function getTerminationLabelFr(t: GameTermination): string {
  return TERMINATION_LABELS_FR[t] || t;
}

export function computeTerminationBreakdown(games: FideGame[]): TerminationStat[] {
  const totalGames = games.length || 1;
  const counts = new Map<GameTermination, { wins: number; draws: number; losses: number }>();

  for (const g of games) {
    const term = g.termination || 'Resignation';
    const curr = counts.get(term) || { wins: 0, draws: 0, losses: 0 };
    if (g.playerScore === 1) curr.wins += 1;
    else if (g.playerScore === 0.5) curr.draws += 1;
    else curr.losses += 1;
    counts.set(term, curr);
  }

  return Array.from(counts.entries())
    .map(([termination, c]) => {
      const total = c.wins + c.draws + c.losses;
      return {
        termination,
        labelFr: getTerminationLabelFr(termination),
        total,
        wins: c.wins,
        draws: c.draws,
        losses: c.losses,
        pct: Math.round((total / totalGames) * 100),
      };
    })
    .sort((a, b) => b.total - a.total);
}

export function getHighestRatedWin(games: FideGame[]): {
  bestWin: FideGame | null;
  bestDraw: FideGame | null;
} {
  const ratedWins = games
    .filter((g) => g.playerScore === 1 && !g.opponentEloUnknown && g.opponentElo > 0)
    .sort((a, b) => b.opponentElo - a.opponentElo);
  const ratedDraws = games
    .filter((g) => g.playerScore === 0.5 && !g.opponentEloUnknown && g.opponentElo > 0)
    .sort((a, b) => b.opponentElo - a.opponentElo);
  return {
    bestWin: ratedWins[0] || null,
    bestDraw: ratedDraws[0] || null,
  };
}

export function estimateTargetEloProgress(
  currentElo: number,
  targetElo: number,
  kFactor: 10 | 20 | 40,
  recentScoreRate = 0.6
): {
  gap: number;
  reached: boolean;
  estimatedGamesAtEqualElo: number;
  pointsPerNetWin: number;
} {
  const gap = Math.round(targetElo - currentElo);
  if (gap <= 0) {
    return { gap: 0, reached: true, estimatedGamesAtEqualElo: 0, pointsPerNetWin: kFactor * 0.5 };
  }
  // At equal Elo (E(D)=0.5), each game at scoreRate p yields kFactor * (p - 0.5)
  const effectiveMargin = Math.max(0.05, recentScoreRate - 0.5);
  const expectedGainPerGame = kFactor * effectiveMargin;
  return {
    gap,
    reached: false,
    estimatedGamesAtEqualElo: Math.ceil(gap / expectedGainPerGame),
    pointsPerNetWin: kFactor * 0.5,
  };
}
