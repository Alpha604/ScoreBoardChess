import {
  FideGame,
  GameResult,
  GameTermination,
  PlayerColor,
  TimeControlCategory,
} from '../types/fide';
import { formatPlayerNameLastFirst } from './fideValidation';
import { getPlayerScoreFromResult } from './fideMath';

export interface ParsedPgnResult {
  valid: boolean;
  whiteName: string;
  blackName: string;
  whiteElo?: number;
  blackElo?: number;
  whiteFideId?: string;
  blackFideId?: string;
  detectedPlayerColor: PlayerColor;
  opponentName: string;
  opponentElo?: number;
  opponentEloUnknown: boolean;
  opponentFideId?: string;
  playerElo?: number;
  result?: GameResult;
  playerScore?: 0 | 0.5 | 1;
  datePlayed?: string;
  round?: number;
  eventName?: string;
  ecoCode?: string;
  openingName?: string;
  termination?: GameTermination;
  movesCount: number;
  inferredTimeControl?: TimeControlCategory;
  cleanedPgn: string;
}

function normalizeToken(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function doesNameMatch(playerName: string, tagName: string): boolean {
  const pNorm = normalizeToken(playerName);
  const tNorm = normalizeToken(tagName);
  if (!pNorm || !tNorm) return false;
  if (tNorm === pNorm || tNorm.includes(pNorm) || pNorm.includes(tNorm)) {
    return true;
  }
  const pTokens = pNorm.split(/\s+/).filter((t) => t.length >= 3);
  const tTokens = tNorm.split(/\s+/).filter((t) => t.length >= 3);
  if (pTokens.length === 0 || tTokens.length === 0) return false;
  const overlap = pTokens.filter((pt) => tTokens.includes(pt));
  return overlap.length >= Math.min(2, pTokens.length);
}

function mapTermination(raw?: string, movetext?: string): GameTermination {
  const lower = (raw || '').toLowerCase();
  if (lower.includes('time') || lower.includes('temps') || lower.includes('flag')) {
    return 'Time Forfeit';
  }
  if (lower.includes('resign') || lower.includes('abandon')) {
    return 'Resignation';
  }
  if (lower.includes('checkmate') || lower.includes('mat ') || lower === 'mat') {
    return 'Checkmate';
  }
  if (lower.includes('stalemate') || lower.includes('pat')) {
    return 'Stalemate';
  }
  if (lower.includes('repetition')) {
    return 'Threefold Repetition';
  }
  if (lower.includes('insufficient') || lower.includes('insuffisant')) {
    return 'Insufficient Material';
  }
  if (lower.includes('agreement') || lower.includes('drawn by agreement') || lower.includes('accord')) {
    return 'Agreement';
  }
  if (movetext && /#\s*(1-0|0-1|\*)?\s*$/.test(movetext.trim())) {
    return 'Checkmate';
  }
  return 'Resignation';
}

function inferTimeControl(rawTc?: string, eventName?: string): TimeControlCategory | undefined {
  const combined = `${rawTc || ''} ${eventName || ''}`.toLowerCase();
  if (combined.includes('blitz')) return 'Blitz';
  if (combined.includes('rapid') || combined.includes('rapide')) return 'Rapid';
  if (combined.includes('standard') || combined.includes('classical') || combined.includes('classique')) {
    return 'Standard';
  }
  if (rawTc) {
    const match = /^(\d+)(?:\+(\d+))?$/.exec(rawTc.trim());
    if (match) {
      const baseSec = parseInt(match[1], 10);
      const incSec = parseInt(match[2] || '0', 10);
      const estimatedTotalMin = (baseSec + incSec * 40) / 60;
      if (estimatedTotalMin < 10) return 'Blitz';
      if (estimatedTotalMin < 60) return 'Rapid';
      return 'Standard';
    }
  }
  return undefined;
}

export function countMovesFromPgn(rawPgn: string): number {
  const withoutTags = rawPgn.replace(/^\s*\[[^\]]*\]\s*$/gm, ' ');
  const withoutComments = withoutTags
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/;[^\n]*/g, ' ');

  // Remove nested parentheses (variations) iteratively
  let stripped = withoutComments;
  for (let i = 0; i < 6; i++) {
    const next = stripped.replace(/\([^()]*\)/g, ' ');
    if (next === stripped) break;
    stripped = next;
  }

  const moveNums = [...stripped.matchAll(/(?:^|\s)(\d+)\.(?!\.)/g)].map((m) =>
    parseInt(m[1], 10)
  );
  if (moveNums.length > 0) {
    return Math.min(300, Math.max(...moveNums));
  }

  const tokens = stripped
    .replace(/\$\d+/g, ' ')
    .replace(/(1-0|0-1|1\/2-1\/2|\*)/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((t) => Boolean(t) && !/^\d+\.+$/.test(t));

  return Math.min(300, Math.ceil(tokens.length / 2));
}

export function parsePgnText(
  rawPgn: string,
  myDisplayName?: string,
  forcedColor?: PlayerColor
): ParsedPgnResult {
  const trimmed = rawPgn.trim();
  const tags: Record<string, string> = {};
  const tagRegex = /\[([A-Za-z0-9_]+)\s+"([^"]*)"\]/g;
  let m: RegExpExecArray | null;
  while ((m = tagRegex.exec(trimmed)) !== null) {
    tags[m[1]] = m[2].trim();
  }

  const whiteNameRaw = tags['White'] || '';
  const blackNameRaw = tags['Black'] || '';
  const whiteElo = /^\d{3,4}$/.test(tags['WhiteElo'] || '')
    ? parseInt(tags['WhiteElo'], 10)
    : undefined;
  const blackElo = /^\d{3,4}$/.test(tags['BlackElo'] || '')
    ? parseInt(tags['BlackElo'], 10)
    : undefined;

  let detectedColor: PlayerColor = forcedColor || 'White';
  if (!forcedColor && myDisplayName) {
    const matchesWhite = doesNameMatch(myDisplayName, whiteNameRaw);
    const matchesBlack = doesNameMatch(myDisplayName, blackNameRaw);
    if (matchesBlack && !matchesWhite) {
      detectedColor = 'Black';
    } else if (matchesWhite) {
      detectedColor = 'White';
    }
  }

  const rawResult = tags['Result'];
  const validResult: GameResult | undefined =
    rawResult === '1-0' || rawResult === '0-1' || rawResult === '1/2-1/2'
      ? rawResult
      : undefined;

  const opponentRawName =
    detectedColor === 'White' ? blackNameRaw : whiteNameRaw;
  const opponentElo = detectedColor === 'White' ? blackElo : whiteElo;
  const playerElo = detectedColor === 'White' ? whiteElo : blackElo;
  const opponentFideId =
    detectedColor === 'White' ? tags['BlackFideId'] : tags['WhiteFideId'];

  let datePlayed: string | undefined;
  const rawDate = tags['Date'] || tags['UTCDate'];
  if (rawDate && /^\d{4}\.\d{2}\.\d{2}$/.test(rawDate)) {
    datePlayed = rawDate.replace(/\./g, '-');
  } else if (rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
    datePlayed = rawDate;
  }

  const roundNum = /^\d+$/.test(tags['Round'] || '')
    ? Math.max(1, parseInt(tags['Round'], 10))
    : undefined;

  const openingBase = tags['Opening'] || '';
  const variation = tags['Variation'] || '';
  const openingName =
    openingBase && variation && !openingBase.includes(variation)
      ? `${openingBase} (${variation})`
      : openingBase || variation || undefined;

  const ecoCode =
    tags['ECO'] && /^[A-E]\d{2}$/i.test(tags['ECO'])
      ? tags['ECO'].toUpperCase()
      : undefined;

  const movesCount = countMovesFromPgn(trimmed);
  const termination = mapTermination(tags['Termination'], trimmed);

  return {
    valid: Object.keys(tags).length > 0 || movesCount > 0,
    whiteName: whiteNameRaw,
    blackName: blackNameRaw,
    whiteElo,
    blackElo,
    whiteFideId: tags['WhiteFideId'],
    blackFideId: tags['BlackFideId'],
    detectedPlayerColor: detectedColor,
    opponentName:
      opponentRawName && opponentRawName !== '?'
        ? formatPlayerNameLastFirst(opponentRawName)
        : '',
    opponentElo,
    opponentEloUnknown: !opponentElo || opponentElo <= 0,
    opponentFideId: opponentFideId ? opponentFideId.replace(/\D/g, '') : undefined,
    playerElo,
    result: validResult,
    playerScore: validResult
      ? getPlayerScoreFromResult(validResult, detectedColor)
      : undefined,
    datePlayed,
    round: roundNum,
    eventName: tags['Event'] && tags['Event'] !== '?' ? tags['Event'] : undefined,
    ecoCode,
    openingName,
    termination,
    movesCount,
    inferredTimeControl: inferTimeControl(tags['TimeControl'], tags['Event']),
    cleanedPgn: trimmed,
  };
}

function escapeCsvCell(val: string | number | undefined): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes(';')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportGamesToCsv(
  games: FideGame[],
  filename = `fide-parties-${new Date().toISOString().slice(0, 10)}.csv`
): void {
  const headers = [
    'Date',
    'Compétition',
    'Ronde',
    'Cadence',
    'Couleur',
    'Mon Elo',
    'Adversaire',
    'ID FIDE Adv',
    'Elo Adv',
    'Résultat',
    'Score',
    'Variation Elo',
    'ECO',
    'Ouverture',
    'Coups',
    'Terminaison',
    'Lien Chess.com',
  ];

  const sorted = [...games].sort((a, b) => b.datePlayed.localeCompare(a.datePlayed));
  const rows = sorted.map((g) => [
    g.datePlayed,
    g.tournamentName,
    g.round,
    g.timeControl,
    g.playerColor,
    g.playerElo,
    formatPlayerNameLastFirst(g.opponentName),
    g.opponentFideId || '',
    g.opponentEloUnknown ? '?' : g.opponentElo,
    g.result,
    g.playerScore,
    g.eloChange,
    g.ecoCode,
    g.openingName,
    g.movesCount,
    g.termination,
    g.chessComUrl || '',
  ]);

  const csvContent =
    '\uFEFF' +
    [headers, ...rows]
      .map((row) => row.map(escapeCsvCell).join(';'))
      .join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportGamesToPgnBundle(
  games: FideGame[],
  playerName: string,
  filename = `fide-parties-${new Date().toISOString().slice(0, 10)}.pgn`
): void {
  const sorted = [...games].sort((a, b) => b.datePlayed.localeCompare(a.datePlayed));
  const blocks = sorted.map((g) => {
    const existing = (g.pgn || '').trim();
    if (existing.includes('[Event ') && existing.includes('[Result ')) {
      return existing;
    }
    const white = g.playerColor === 'White' ? playerName : g.opponentName;
    const black = g.playerColor === 'Black' ? playerName : g.opponentName;
    const whiteElo =
      g.playerColor === 'White'
        ? g.playerElo
        : g.opponentEloUnknown
        ? '?'
        : g.opponentElo;
    const blackElo =
      g.playerColor === 'Black'
        ? g.playerElo
        : g.opponentEloUnknown
        ? '?'
        : g.opponentElo;

    const tags = [
      `[Event "${g.tournamentName || 'FIDE Game'}"]`,
      `[Date "${g.datePlayed.replace(/-/g, '.')}"]`,
      `[Round "${g.round}"]`,
      `[White "${white}"]`,
      `[Black "${black}"]`,
      `[Result "${g.result}"]`,
      `[WhiteElo "${whiteElo}"]`,
      `[BlackElo "${blackElo}"]`,
      g.ecoCode ? `[ECO "${g.ecoCode}"]` : null,
      g.openingName ? `[Opening "${g.openingName}"]` : null,
      `[Termination "${g.termination}"]`,
    ]
      .filter(Boolean)
      .join('\n');

    return `${tags}\n\n${existing || g.result}`;
  });

  const blob = new Blob([blocks.join('\n\n\n')], {
    type: 'application/x-chess-pgn;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
