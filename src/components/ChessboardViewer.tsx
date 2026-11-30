import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
} from 'lucide-react';

import { IconButton } from './IconButton';

type PieceType = 'P' | 'N' | 'B' | 'R' | 'Q' | 'K';
type PieceColor = 'w' | 'b';

interface Piece {
  type: PieceType;
  color: PieceColor;
}

type BoardState = (Piece | null)[][];

function createInitialBoard(): BoardState {
  const board: BoardState = Array.from({ length: 8 }, () => Array(8).fill(null));
  const backRank: PieceType[] = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'];

  for (let c = 0; c < 8; c++) {
    board[0][c] = { type: backRank[c], color: 'b' };
    board[1][c] = { type: 'P', color: 'b' };
    board[6][c] = { type: 'P', color: 'w' };
    board[7][c] = { type: backRank[c], color: 'w' };
  }
  return board;
}

function cloneBoard(board: BoardState): BoardState {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

function fileToCol(file: string): number {
  return file.charCodeAt(0) - 'a'.charCodeAt(0);
}

function rankToRow(rank: string): number {
  return 8 - parseInt(rank, 10);
}

function canPieceReach(
  board: BoardState,
  fromR: number,
  fromC: number,
  toR: number,
  toC: number,
  piece: Piece,
  isCapture: boolean
): boolean {
  const dr = toR - fromR;
  const dc = toC - fromC;
  const absR = Math.abs(dr);
  const absC = Math.abs(dc);

  switch (piece.type) {
    case 'P': {
      const dir = piece.color === 'w' ? -1 : 1;
      const startRow = piece.color === 'w' ? 6 : 1;
      if (isCapture) {
        return dr === dir && absC === 1;
      }
      if (dc !== 0) return false;
      if (dr === dir && !board[toR][toC]) return true;
      if (
        fromR === startRow &&
        dr === 2 * dir &&
        !board[fromR + dir][fromC] &&
        !board[toR][toC]
      ) {
        return true;
      }
      return false;
    }
    case 'N':
      return (absR === 2 && absC === 1) || (absR === 1 && absC === 2);
    case 'K':
      return absR <= 1 && absC <= 1;
    case 'B':
      if (absR !== absC || absR === 0) return false;
      return isPathClear(board, fromR, fromC, toR, toC);
    case 'R':
      if (dr !== 0 && dc !== 0) return false;
      return isPathClear(board, fromR, fromC, toR, toC);
    case 'Q':
      if (dr !== 0 && dc !== 0 && absR !== absC) return false;
      return isPathClear(board, fromR, fromC, toR, toC);
  }
}

function isPathClear(
  board: BoardState,
  fromR: number,
  fromC: number,
  toR: number,
  toC: number
): boolean {
  const stepR = Math.sign(toR - fromR);
  const stepC = Math.sign(toC - fromC);
  let r = fromR + stepR;
  let c = fromC + stepC;
  while (r !== toR || c !== toC) {
    if (board[r][c] !== null) return false;
    r += stepR;
    c += stepC;
  }
  return true;
}

function applySanMove(board: BoardState, sanRaw: string, turn: PieceColor): BoardState {
  const next = cloneBoard(board);
  const san = sanRaw.replace(/[+#!?]+$/g, '').trim();

  if (san === 'O-O' || san === '0-0') {
    const r = turn === 'w' ? 7 : 0;
    next[r][6] = next[r][4];
    next[r][5] = next[r][7];
    next[r][4] = null;
    next[r][7] = null;
    return next;
  }

  if (san === 'O-O-O' || san === '0-0-0') {
    const r = turn === 'w' ? 7 : 0;
    next[r][2] = next[r][4];
    next[r][3] = next[r][0];
    next[r][4] = null;
    next[r][0] = null;
    return next;
  }

  let promoType: PieceType | null = null;
  let clean = san;
  const promoMatch = clean.match(/=([QRBN])$/);
  if (promoMatch) {
    promoType = promoMatch[1] as PieceType;
    clean = clean.slice(0, -2);
  }

  const destMatch = clean.match(/([a-h][1-8])$/);
  if (!destMatch) return next;

  const toC = fileToCol(destMatch[1][0]);
  const toR = rankToRow(destMatch[1][1]);
  const prefix = clean.slice(0, -2);
  const isCapture = prefix.includes('x');
  const cleanPrefix = prefix.replace('x', '');

  let pieceType: PieceType = 'P';
  let disambig = cleanPrefix;

  if (/^[KQRBN]/.test(cleanPrefix)) {
    pieceType = cleanPrefix[0] as PieceType;
    disambig = cleanPrefix.slice(1);
  }

  let disambigCol: number | null = null;
  let disambigRow: number | null = null;

  for (const ch of disambig) {
    if (ch >= 'a' && ch <= 'h') disambigCol = fileToCol(ch);
    if (ch >= '1' && ch <= '8') disambigRow = rankToRow(ch);
  }

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = next[r][c];
      if (!p || p.color !== turn || p.type !== pieceType) continue;
      if (disambigCol !== null && c !== disambigCol) continue;
      if (disambigRow !== null && r !== disambigRow) continue;

      if (canPieceReach(next, r, c, toR, toC, p, isCapture)) {
        if (pieceType === 'P' && isCapture && !next[toR][toC]) {
          next[r][toC] = null;
        }
        next[toR][toC] = {
          type: promoType || pieceType,
          color: turn,
        };
        next[r][c] = null;
        return next;
      }
    }
  }

  return next;
}

export function extractPgnMoves(pgn: string): string[] {
  if (!pgn.trim()) return [];
  const withoutHeaders = pgn
    .replace(/\[.*?\]/g, ' ')
    .replace(/\{.*?\}/g, ' ')
    .replace(/\b(1-0|0-1|1\/2-1\/2|\*)\s*$/g, ' ');
  const tokens = withoutHeaders
    .split(/\s+/)
    .map((t) => t.replace(/^[0-9]+\.+/g, '').trim())
    .filter((t) => t.length > 0 && !/^[0-9]+$/.test(t));
  return tokens;
}

const PIECE_UNICODE: Record<string, string> = {
  wK: '♔',
  wQ: '♕',
  wR: '♖',
  wB: '♗',
  wN: '♘',
  wP: '♙',
  bK: '♚',
  bQ: '♛',
  bR: '♜',
  bB: '♝',
  bN: '♞',
  bP: '♟',
};

interface ChessboardViewerProps {
  pgn: string;
  initialOrientation?: 'White' | 'Black';
  compact?: boolean;
}

export const ChessboardViewer: React.FC<ChessboardViewerProps> = ({
  pgn,
  initialOrientation = 'White',
  compact = false,
}) => {
  const [flipped, setFlipped] = useState(initialOrientation === 'Black');
  const moves = useMemo(() => extractPgnMoves(pgn), [pgn]);
  const [step, setStep] = useState(moves.length);

  useEffect(() => {
    setFlipped(initialOrientation === 'Black');
  }, [initialOrientation]);

  useEffect(() => {
    setStep(moves.length);
  }, [moves.length, pgn]);

  const positions = useMemo(() => {
    const history: BoardState[] = [createInitialBoard()];
    let current = history[0];
    moves.forEach((move, idx) => {
      const turn: PieceColor = idx % 2 === 0 ? 'w' : 'b';
      current = applySanMove(current, move, turn);
      history.push(current);
    });
    return history;
  }, [moves]);

  const currentBoard = positions[Math.min(step, positions.length - 1)] || positions[0];
  const rows = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const cols = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between text-xs text-[#9BA7B8]">
        <span className="font-mono tabular-nums">
          Coup {Math.ceil(step / 2)} / {Math.ceil(moves.length / 2)}{' '}
          {step > 0 && moves[step - 1]
            ? `· ${step % 2 === 1 ? 'Blancs' : 'Noirs'} : ${moves[step - 1]}`
            : '· Position initiale'}
        </span>
        <IconButton
          label={`Vue ${flipped ? 'Blancs' : 'Noirs'}`}
          variant="surface"
          size="xs"
          onClick={() => setFlipped((f) => !f)}
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </IconButton>
      </div>

      {/* Échiquier Tournoi Ardoise & Ivoire encadré de laiton */}
      <div
        className={`p-1 rounded-2xl bg-[#171C26] border border-[#D4A853]/30 shadow-[0_14px_34px_rgba(0,0,0,0.45)] mx-auto ${
          compact ? 'w-58 h-58' : 'w-full max-w-[330px] aspect-square'
        }`}
      >
        <div className="grid grid-cols-8 w-full h-full rounded-xl overflow-hidden select-none border border-[#242C3B]">
          {rows.map((r, rIdx) =>
            cols.map((c, cIdx) => {
              const isLight = (r + c) % 2 === 0;
              const piece = currentBoard[r][c];
              const fileLabel = String.fromCharCode('a'.charCodeAt(0) + c);
              const rankLabel = String(8 - r);

              return (
                <div
                  key={`${r}-${c}`}
                  className={`relative flex items-center justify-center ${
                    isLight ? 'bg-[#DCD6C8]' : 'bg-[#3B4657]'
                  }`}
                >
                  {cIdx === 0 && (
                    <span
                      className={`absolute top-0.5 left-1 text-[9px] font-mono font-semibold leading-none ${
                        isLight ? 'text-[#3B4657]/80' : 'text-[#DCD6C8]/80'
                      }`}
                    >
                      {rankLabel}
                    </span>
                  )}
                  {rIdx === 7 && (
                    <span
                      className={`absolute bottom-0.5 right-1 text-[9px] font-mono font-semibold leading-none ${
                        isLight ? 'text-[#3B4657]/80' : 'text-[#DCD6C8]/80'
                      }`}
                    >
                      {fileLabel}
                    </span>
                  )}
                  {piece && (
                    <span
                      className={`text-2xl sm:text-[26px] leading-none ${
                        piece.color === 'w'
                          ? 'text-[#FAF7F0] drop-shadow-[0_1px_2px_rgba(9,11,14,0.9)]'
                          : 'text-[#090B0E] drop-shadow-[0_1px_1px_rgba(255,255,255,0.28)]'
                      }`}
                    >
                      {PIECE_UNICODE[`${piece.color}${piece.type}`]}
                    </span>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Contrôles tactiles & liste PGN */}
      {moves.length > 0 && (
        <>
          <div className="flex items-center justify-center gap-1.5">
            <IconButton
              label="Début de partie"
              variant="surface"
              size="xs"
              disabled={step === 0}
              onClick={() => setStep(0)}
            >
              <ChevronFirst className="w-4 h-4" />
            </IconButton>
            <IconButton
              label="Coup précédent"
              variant="surface"
              size="xs"
              disabled={step === 0}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
            >
              <ChevronLeft className="w-4 h-4" />
            </IconButton>
            <IconButton
              label="Coup suivant"
              variant="surface"
              size="xs"
              disabled={step >= moves.length}
              onClick={() => setStep((s) => Math.min(moves.length, s + 1))}
            >
              <ChevronRight className="w-4 h-4" />
            </IconButton>
            <IconButton
              label="Fin de partie"
              variant="surface"
              size="xs"
              disabled={step >= moves.length}
              onClick={() => setStep(moves.length)}
            >
              <ChevronLast className="w-4 h-4" />
            </IconButton>
          </div>

          <div className="max-h-28 overflow-y-auto border border-[#202734] rounded-xl p-2.5 bg-[#0D1016] font-mono text-xs leading-relaxed">
            {Array.from({ length: Math.ceil(moves.length / 2) }).map((_, pairIdx) => {
              const wIdx = pairIdx * 2;
              const bIdx = pairIdx * 2 + 1;
              return (
                <span key={pairIdx} className="inline-block mr-3 mb-1">
                  <span className="text-[#697588] mr-1">{pairIdx + 1}.</span>
                  <button
                    type="button"
                    onClick={() => setStep(wIdx + 1)}
                    className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
                      step === wIdx + 1
                        ? 'bg-[#D4A853]/20 text-[#E5C178] font-semibold'
                        : 'text-[#F3F5F8] hover:bg-[#171C26]'
                    }`}
                  >
                    {moves[wIdx]}
                  </button>
                  {moves[bIdx] && (
                    <button
                      type="button"
                      onClick={() => setStep(bIdx + 1)}
                      className={`ml-1 px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
                        step === bIdx + 1
                          ? 'bg-[#D4A853]/20 text-[#E5C178] font-semibold'
                          : 'text-[#F3F5F8] hover:bg-[#171C26]'
                      }`}
                    >
                      {moves[bIdx]}
                    </button>
                  )}
                </span>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
