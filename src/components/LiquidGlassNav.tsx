import React, { useEffect, useRef, useState } from 'react';
import {
  Coffee,
  LayoutDashboard,
  LogOut,
  MoreHorizontal,
  RefreshCw,
  Settings,
  Shield,
  Swords,
  TrendingUp,
  Trophy,
  UserCheck,
  Users,
} from 'lucide-react';
import { PlayerProfile } from '../types/fide';
import { ChessCrest } from './ChessCrest';
import { FederationFlag } from './FederationFlag';
import { IconButton } from './IconButton';

export type LedgerNavTab =
  | 'dashboard'
  | 'tournaments'
  | 'interclub'
  | 'games'
  | 'players'
  | 'statistics'
  | 'friendly'
  | 'settings';

export interface NavDestinationItem {
  id: LedgerNavTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
  tone?: 'emerald' | 'gold';
}

interface MobileLiquidDockProps {
  activeTab: LedgerNavTab;
  isMoreOpen: boolean;
  tournamentsCount: number;
  gamesCount: number;
  opponentsCount: number;
  deletedVaultCount: number;
  onSelectTab: (tab: LedgerNavTab) => void;
  onToggleMore: (force?: boolean) => void;
}

export const MobileLiquidDock: React.FC<MobileLiquidDockProps> = ({
  activeTab,
  isMoreOpen,
  tournamentsCount,
  gamesCount,
  opponentsCount,
  deletedVaultCount,
  onSelectTab,
  onToggleMore,
}) => {
  type DockSlotId = LedgerNavTab | 'more';

  const slots: Array<{
    id: DockSlotId;
    shortLabel: string;
    fullLabel: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
    tone: 'emerald' | 'gold';
  }> = [
    {
      id: 'dashboard',
      shortLabel: 'Accueil',
      fullLabel: 'Tableau de bord',
      icon: LayoutDashboard,
      tone: 'emerald',
    },
    {
      id: 'tournaments',
      shortLabel: 'Tournois',
      fullLabel: 'Tournois classés',
      icon: Trophy,
      badge: tournamentsCount > 0 ? tournamentsCount : undefined,
      tone: 'emerald',
    },
    {
      id: 'games',
      shortLabel: 'Parties',
      fullLabel: 'Parties classées',
      icon: Swords,
      badge: gamesCount > 0 ? gamesCount : undefined,
      tone: 'emerald',
    },
    {
      id: 'players',
      shortLabel: 'Joueurs',
      fullLabel: 'Joueurs affrontés',
      icon: Users,
      badge: opponentsCount > 0 ? opponentsCount : undefined,
      tone: 'emerald',
    },
    {
      id: 'statistics',
      shortLabel: 'Stats',
      fullLabel: 'Statistiques & Elo',
      icon: TrendingUp,
      tone: 'emerald',
    },
    {
      id: 'more',
      shortLabel: 'Plus',
      fullLabel: 'Interclub, Amical & Cloud',
      icon: MoreHorizontal,
      badge: deletedVaultCount > 0 ? deletedVaultCount : undefined,
      tone: 'gold',
    },
  ];

  const activeSlotIndex = isMoreOpen
    ? 5
    : activeTab === 'interclub' ||
      activeTab === 'friendly' ||
      activeTab === 'settings'
    ? 5
    : Math.max(
        0,
        slots.findIndex((s) => s.id === activeTab)
      );

  const trackRef = useRef<HTMLDivElement | null>(null);
  const [isPressed, setIsPressed] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [dragFraction, setDragFraction] = useState<number | null>(null);
  const pointerStateRef = useRef<{
    pointerId: number | null;
    startX: number;
    lastIndex: number;
    moved: boolean;
  }>({
    pointerId: null,
    startX: 0,
    lastIndex: activeSlotIndex,
    moved: false,
  });

  const computeFractionFromClientX = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return activeSlotIndex;
    const rect = el.getBoundingClientRect();
    const slotW = rect.width / slots.length;
    const raw = (clientX - rect.left - slotW * 0.5) / slotW;
    return Math.max(0, Math.min(slots.length - 1, raw));
  };

  const commitSlot = (index: number) => {
    const slot = slots[index];
    if (!slot) return;
    if (slot.id === 'more') {
      onToggleMore(true);
      return;
    }
    onToggleMore(false);
    onSelectTab(slot.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const frac = computeFractionFromClientX(e.clientX);
    const rounded = Math.round(frac);
    pointerStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      lastIndex: rounded,
      moved: false,
    };
    setIsPressed(true);
    setDragFraction(frac);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerStateRef.current.pointerId !== e.pointerId) return;
    const dx = Math.abs(e.clientX - pointerStateRef.current.startX);
    if (dx > 5) {
      pointerStateRef.current.moved = true;
      setIsDragging(true);
    }
    const frac = computeFractionFromClientX(e.clientX);
    const rounded = Math.round(frac);
    if (rounded !== pointerStateRef.current.lastIndex) {
      pointerStateRef.current.lastIndex = rounded;
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(6);
        } catch {
          // Ignore unsupported vibrate
        }
      }
    }
    setDragFraction(frac);
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    if (pointerStateRef.current.pointerId !== e.pointerId) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }

    const wasMoved = pointerStateRef.current.moved;
    const finalFrac = computeFractionFromClientX(e.clientX);
    const targetIdx = Math.round(finalFrac);

    pointerStateRef.current.pointerId = null;
    setIsPressed(false);
    setIsDragging(false);
    setDragFraction(null);

    if (cancelled) return;

    if (!wasMoved && slots[targetIdx]?.id === 'more' && isMoreOpen) {
      onToggleMore(false);
      return;
    }

    commitSlot(targetIdx);
  };

  const displayFraction = dragFraction !== null ? dragFraction : activeSlotIndex;
  const highlightedIndex = Math.round(displayFraction);
  const highlightedSlot = slots[highlightedIndex] || slots[0];
  const isGoldLens = highlightedSlot.tone === 'gold';

  return (
    <nav
      aria-label="Menu principal mobile Liquid Glass"
      className="md:hidden fixed bottom-2.5 inset-x-2.5 z-40 pb-safe pointer-events-none select-none"
    >
      <div className="relative max-w-md mx-auto pointer-events-auto">
        {isDragging && (
          <div
            style={{
              left: `${((displayFraction + 0.5) / slots.length) * 100}%`,
              transform: 'translateX(-50%)',
            }}
            className="absolute -top-11 z-50 px-3 py-1 rounded-lg liquid-glass-dock text-[11px] font-semibold text-[#F1F5F9] whitespace-nowrap pointer-events-none flex items-center gap-1.5 shadow-xl"
          >
            <span
              className={`w-1.5 h-1.5 rounded-sm ${
                isGoldLens ? 'bg-[#E5A93C]' : 'bg-emerald-400'
              }`}
            />
            <span>{highlightedSlot.fullLabel}</span>
          </div>
        )}

        <div
          ref={trackRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(e) => finishDrag(e, false)}
          onPointerCancel={(e) => finishDrag(e, true)}
          style={{ touchAction: 'none' }}
          className="relative grid grid-cols-6 items-stretch p-1 rounded-2xl liquid-glass-dock overflow-hidden cursor-grab active:cursor-grabbing"
        >
          <div
            aria-hidden="true"
            style={{
              width: `calc((100% - 8px) / ${slots.length})`,
              transform: `translate3d(${displayFraction * 100}%, 0, 0) scale(${
                isPressed ? 1.07 : 1
              }, ${isPressed ? 1.04 : 1})`,
              transition: isDragging
                ? 'transform 0ms linear'
                : 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
            className={`absolute top-1 bottom-1 left-1 rounded-xl pointer-events-none ${
              isGoldLens ? 'liquid-glass-lens-gold' : 'liquid-glass-lens'
            }`}
          />

          {slots.map((slot, idx) => {
            const Icon = slot.icon;
            const distance = Math.abs(displayFraction - idx);
            const proximity = Math.max(0, 1 - distance);
            const isHighlighted = idx === highlightedIndex;
            const iconScale = 1 + proximity * (isPressed ? 0.18 : 0.08);
            const iconLift = -proximity * (isPressed ? 2.5 : 1);

            return (
              <button
                key={slot.id}
                type="button"
                aria-label={slot.fullLabel}
                aria-current={isHighlighted ? 'page' : undefined}
                onClick={(e) => {
                  if (e.detail === 0) {
                    commitSlot(idx);
                  }
                }}
                className="relative z-10 flex flex-col items-center justify-center gap-0.5 py-2 px-0.5 min-h-[54px] bg-transparent cursor-pointer focus-visible:outline-none"
              >
                <div
                  style={{
                    transform: `translate3d(0, ${iconLift}px, 0) scale(${iconScale})`,
                    transition: isDragging
                      ? 'transform 45ms linear'
                      : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                  className="relative"
                >
                  <Icon
                    className={`w-[19px] h-[19px] transition-colors duration-150 ${
                      isHighlighted
                        ? slot.tone === 'gold'
                          ? 'text-[#F5CC7B]'
                          : 'text-[#F1F5F9]'
                        : 'text-[#94A3B8]'
                    }`}
                  />
                  {slot.badge !== undefined && (
                    <span
                      className={`absolute -top-1.5 -right-2.5 min-w-[15px] h-[15px] px-1 rounded-md text-[9px] font-mono font-bold leading-none inline-flex items-center justify-center border border-[#07090C] ${
                        slot.id === 'more'
                          ? 'bg-rose-500 text-white'
                          : 'bg-[#E5A93C] text-[#07090C]'
                      }`}
                    >
                      {slot.badge > 99 ? '99+' : slot.badge}
                    </span>
                  )}
                </div>

                <span
                  className={`text-[10px] font-semibold tracking-tight truncate max-w-full transition-colors duration-150 ${
                    isHighlighted
                      ? slot.tone === 'gold'
                        ? 'text-[#F5CC7B]'
                        : 'text-[#F1F5F9]'
                      : 'text-[#94A3B8]'
                  }`}
                >
                  {slot.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </nav>
  );
};

interface DesktopLiquidRailProps {
  activeTab: LedgerNavTab;
  profile: PlayerProfile | null;
  currentStd: number;
  tournamentsCount: number;
  interclubMatchesCount?: number;
  gamesCount: number;
  opponentsCount: number;
  friendlyGamesCount: number;
  deletedVaultCount: number;
  isAnySyncing: boolean;
  onSelectTab: (tab: LedgerNavTab) => void;
  onOpenProfileModal: () => void;
  onRefreshCloud: () => void;
  onLogout: () => void;
}

export const DesktopLiquidRail: React.FC<DesktopLiquidRailProps> = ({
  activeTab,
  profile,
  currentStd,
  tournamentsCount,
  interclubMatchesCount = 0,
  gamesCount,
  opponentsCount,
  friendlyGamesCount,
  deletedVaultCount,
  isAnySyncing,
  onSelectTab,
  onOpenProfileModal,
  onRefreshCloud,
  onLogout,
}) => {
  const navItems: NavDestinationItem[] = [
    {
      id: 'dashboard',
      label: 'Tableau de bord',
      shortLabel: 'Accueil',
      icon: LayoutDashboard,
      tone: 'emerald',
    },
    {
      id: 'tournaments',
      label: 'Tournois classés',
      shortLabel: 'Tournois',
      icon: Trophy,
      badge: tournamentsCount,
      tone: 'emerald',
    },
    {
      id: 'interclub',
      label: 'Interclubs & Équipes',
      shortLabel: 'Interclub',
      icon: Shield,
      badge: interclubMatchesCount > 0 ? interclubMatchesCount : undefined,
      tone: 'emerald',
    },
    {
      id: 'games',
      label: 'Parties classées',
      shortLabel: 'Parties',
      icon: Swords,
      badge: gamesCount,
      tone: 'emerald',
    },
    {
      id: 'players',
      label: 'Joueurs affrontés',
      shortLabel: 'Joueurs',
      icon: Users,
      badge: opponentsCount,
      tone: 'emerald',
    },
    {
      id: 'statistics',
      label: 'Statistiques & Elo',
      shortLabel: 'Stats',
      icon: TrendingUp,
      tone: 'emerald',
    },
    {
      id: 'friendly',
      label: 'Parties amicales',
      shortLabel: 'Amical',
      icon: Coffee,
      badge: friendlyGamesCount,
      tone: 'gold',
    },
    {
      id: 'settings',
      label: 'Paramètres & Cloud',
      shortLabel: 'Paramètres',
      icon: Settings,
      badge: deletedVaultCount > 0 ? deletedVaultCount : undefined,
      tone: 'emerald',
    },
  ];

  const activeIndex = Math.max(
    0,
    navItems.findIndex((n) => n.id === activeTab)
  );

  const navRef = useRef<HTMLElement | null>(null);
  const [isPressed, setIsPressed] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [dragFraction, setDragFraction] = useState<number | null>(null);
  const pointerStateRef = useRef<{
    pointerId: number | null;
    startY: number;
    moved: boolean;
  }>({
    pointerId: null,
    startY: 0,
    moved: false,
  });

  const computeFractionFromClientY = (clientY: number): number => {
    const el = navRef.current;
    if (!el) return activeIndex;
    const rect = el.getBoundingClientRect();
    const slotH = rect.height / navItems.length;
    const raw = (clientY - rect.top - slotH * 0.5) / slotH;
    return Math.max(0, Math.min(navItems.length - 1, raw));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const frac = computeFractionFromClientY(e.clientY);
    pointerStateRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      moved: false,
    };
    setIsPressed(true);
    setDragFraction(frac);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (pointerStateRef.current.pointerId !== e.pointerId) return;
    if (Math.abs(e.clientY - pointerStateRef.current.startY) > 5) {
      pointerStateRef.current.moved = true;
      setIsDragging(true);
    }
    setDragFraction(computeFractionFromClientY(e.clientY));
  };

  const finishDrag = (e: React.PointerEvent<HTMLElement>, cancelled = false) => {
    if (pointerStateRef.current.pointerId !== e.pointerId) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    const targetIdx = Math.round(computeFractionFromClientY(e.clientY));
    pointerStateRef.current.pointerId = null;
    setIsPressed(false);
    setIsDragging(false);
    setDragFraction(null);

    if (!cancelled && navItems[targetIdx]) {
      onSelectTab(navItems[targetIdx].id);
    }
  };

  const displayFraction = dragFraction !== null ? dragFraction : activeIndex;
  const highlightedIdx = Math.round(displayFraction);
  const highlightedItem = navItems[highlightedIdx] || navItems[0];
  const isGoldLens = highlightedItem.tone === 'gold';

  return (
    <aside className="hidden md:flex md:fixed md:inset-y-0 md:left-0 md:w-[76px] xl:w-[236px] liquid-glass-rail flex-col justify-between py-3.5 px-2.5 xl:px-3 z-30 select-none">
      <div className="flex flex-col items-center xl:items-stretch gap-2.5 w-full">
        <button
          type="button"
          onClick={() => onSelectTab('dashboard')}
          aria-label="FIDE Chess Ledger — Accueil"
          data-tooltip="FIDE Chess Ledger — Accueil"
          data-tooltip-pos="right"
          className="w-11 h-11 xl:w-full xl:h-auto xl:px-2.5 xl:py-2 rounded-lg bg-[#181D27]/70 hover:bg-[#1E2532] border border-[#263040] flex items-center justify-center xl:justify-start gap-2.5 transition-colors cursor-pointer"
        >
          <ChessCrest className="w-6 h-6 text-[#E5A93C] shrink-0" />
          <div className="hidden xl:block text-left min-w-0">
            <div className="font-display text-sm font-bold text-[#F1F5F9] leading-tight truncate">
              FIDE Ledger
            </div>
            <div className="text-[11px] text-[#94A3B8] truncate">
              Carnet officiel
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenProfileModal}
          aria-label={`${profile?.displayName || 'Mon Profil'} · Std ${currentStd}`}
          data-tooltip={`${profile?.displayName || 'Profil'} · Std ${currentStd}`}
          data-tooltip-pos="right"
          className="w-11 h-11 xl:w-full xl:h-auto xl:px-2.5 xl:py-2 rounded-lg bg-[#0D1015]/80 hover:bg-[#181D27] border border-[#222A36] flex items-center justify-center xl:justify-between gap-2.5 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <FederationFlag code={profile?.federation || 'FRA'} size="sm" />
            <div className="hidden xl:block text-left min-w-0">
              <div className="text-xs font-semibold text-[#F1F5F9] truncate">
                {profile?.displayName || 'Mon Profil'}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-emerald-400 font-semibold">
                Std {currentStd}
              </div>
            </div>
          </div>
          <UserCheck className="hidden xl:block w-3.5 h-3.5 text-[#64748B] shrink-0" />
        </button>

        <div className="w-7 xl:w-full h-px bg-[#222A36] my-0.5" />

        <nav
          ref={navRef}
          aria-label="Navigation principale Liquid Glass"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(e) => finishDrag(e, false)}
          onPointerCancel={(e) => finishDrag(e, true)}
          style={{ touchAction: 'none' }}
          className="relative flex flex-col items-center xl:items-stretch w-full rounded-xl p-1 bg-[#0D1015]/70 border border-[#222A36] cursor-grab active:cursor-grabbing"
        >
          <div
            aria-hidden="true"
            style={{
              height: `calc((100% - 8px) / ${navItems.length})`,
              transform: `translate3d(0, ${displayFraction * 100}%, 0) scale(${
                isPressed ? 1.02 : 1
              })`,
              transition: isDragging
                ? 'transform 0ms linear'
                : 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
            className={`absolute left-1 right-1 top-1 rounded-lg pointer-events-none ${
              isGoldLens ? 'liquid-glass-lens-gold' : 'liquid-glass-lens'
            }`}
          />

          {navItems.map((item, idx) => {
            const Icon = item.icon;
            const isHighlighted = idx === highlightedIdx;
            const isGold = item.tone === 'gold';

            return (
              <button
                key={item.id}
                type="button"
                aria-label={item.label}
                aria-current={activeTab === item.id ? 'page' : undefined}
                data-tooltip={item.label}
                data-tooltip-pos="right"
                onClick={(e) => {
                  if (e.detail === 0) {
                    onSelectTab(item.id);
                  }
                }}
                className="relative z-10 flex items-center justify-center xl:justify-between gap-2.5 h-10 px-2.5 rounded-lg text-xs font-medium bg-transparent cursor-pointer focus-visible:outline-none"
              >
                <span className="flex items-center justify-center xl:justify-start gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 transition-transform duration-150 ${
                      isHighlighted
                        ? `${
                            isGold ? 'text-[#F5CC7B]' : 'text-emerald-400'
                          } scale-110`
                        : 'text-[#94A3B8]'
                    }`}
                  />
                  <span
                    className={`hidden xl:inline truncate transition-colors ${
                      isHighlighted ? 'text-[#F1F5F9] font-semibold' : 'text-[#94A3B8]'
                    }`}
                  >
                    {item.label}
                  </span>
                </span>

                {item.badge !== undefined && (
                  <>
                    <span
                      className={`hidden xl:inline font-mono text-[11px] tabular-nums ${
                        isHighlighted
                          ? isGold
                            ? 'text-[#F5CC7B] font-semibold'
                            : 'text-emerald-300 font-semibold'
                          : 'text-[#64748B]'
                      }`}
                    >
                      {item.badge}
                    </span>
                    <span className="xl:hidden absolute top-1.5 right-1.5 min-w-[15px] h-[15px] px-1 rounded-md bg-[#E5A93C] text-[#07090C] text-[9px] font-mono font-bold leading-none inline-flex items-center justify-center">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  </>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="flex flex-col items-center xl:items-stretch gap-2 pt-3 border-t border-[#222A36] w-full">
        <div className="flex flex-col items-center gap-2 xl:hidden">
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
            onClick={onRefreshCloud}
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
            onClick={onOpenProfileModal}
          >
            <UserCheck className="w-4 h-4" />
          </IconButton>

          <IconButton
            variant="danger"
            size="md"
            tooltipPos="right"
            label="Déconnexion"
            onClick={onLogout}
          >
            <LogOut className="w-4 h-4" />
          </IconButton>
        </div>

        <div className="hidden xl:flex flex-col gap-1.5">
          <button
            type="button"
            disabled={isAnySyncing}
            onClick={onRefreshCloud}
            className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#181D27]/70 hover:bg-[#1E2532] border border-[#263040] text-xs text-[#CBD5E1] transition-colors cursor-pointer disabled:opacity-50"
          >
            <span className="flex items-center gap-2">
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  isAnySyncing ? 'animate-spin text-emerald-400' : 'text-[#94A3B8]'
                }`}
              />
              <span>{isAnySyncing ? 'Synchronisation...' : 'Actualiser Cloud'}</span>
            </span>
            <span className="text-[10px] font-mono text-emerald-400">Sync</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="flex items-center gap-2 px-3 py-2 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-xs font-medium text-rose-300 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Déconnexion</span>
          </button>
        </div>
      </div>
    </aside>
  );
};

interface MobileLiquidMoreSheetProps {
  isOpen: boolean;
  activeTab: LedgerNavTab;
  profile: PlayerProfile | null;
  currentStd: number;
  currentRapid: number;
  currentBlitz: number;
  interclubMatchesCount?: number;
  friendlyGamesCount: number;
  isAnySyncing: boolean;
  onClose: () => void;
  onSelectTab: (tab: LedgerNavTab) => void;
  onOpenProfileModal: () => void;
  onRefreshCloud: () => void;
  onLogout: () => void;
}

export const MobileLiquidMoreSheet: React.FC<MobileLiquidMoreSheetProps> = ({
  isOpen,
  activeTab,
  profile,
  currentStd,
  currentRapid,
  currentBlitz,
  interclubMatchesCount = 0,
  friendlyGamesCount,
  isAnySyncing,
  onClose,
  onSelectTab,
  onOpenProfileModal,
  onRefreshCloud,
  onLogout,
}) => {
  const [dragY, setDragY] = useState(0);
  const startYRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isOpen) setDragY(0);
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="md:hidden fixed inset-0 z-50 flex flex-col justify-end bg-black/75 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        style={{
          transform: `translate3d(0, ${dragY}px, 0)`,
          transition:
            startYRef.current !== null
              ? 'none'
              : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className="liquid-glass-sheet rounded-t-2xl p-5 pb-safe space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            startYRef.current = e.clientY;
          }}
          onPointerMove={(e) => {
            if (startYRef.current === null) return;
            const delta = Math.max(0, e.clientY - startYRef.current);
            setDragY(delta);
          }}
          onPointerUp={(e) => {
            if (startYRef.current === null) return;
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {
              // Ignore
            }
            const shouldClose = dragY > 70;
            startYRef.current = null;
            setDragY(0);
            if (shouldClose) onClose();
          }}
          onPointerCancel={() => {
            startYRef.current = null;
            setDragY(0);
          }}
          style={{ touchAction: 'none' }}
          className="py-1 -mt-2 cursor-grab active:cursor-grabbing"
        >
          <div className="w-11 h-1.5 rounded-full bg-white/25 mx-auto" />
        </div>

        <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#0D1015] border border-[#222A36]">
          <div className="flex items-center gap-3 min-w-0">
            <FederationFlag code={profile?.federation || 'FRA'} size="md" />
            <div className="min-w-0">
              <div className="font-display font-bold text-sm text-[#F1F5F9] truncate">
                {profile?.displayName || 'Mon Profil FIDE'}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-[#94A3B8] mt-0.5">
                Std <span className="text-emerald-400 font-bold">{currentStd}</span> · Rap{' '}
                <span className="text-[#E5A93C] font-bold">{currentRapid}</span> · Blz{' '}
                <span className="text-sky-400 font-bold">{currentBlitz}</span>
              </div>
            </div>
          </div>
          <IconButton
            variant="surface"
            size="sm"
            label="Modifier mon profil"
            onClick={() => {
              onClose();
              onOpenProfileModal();
            }}
          >
            <UserCheck className="w-4 h-4 text-emerald-400" />
          </IconButton>
        </div>

        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <button
            type="button"
            onClick={() => {
              onSelectTab('interclub');
              onClose();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`col-span-2 p-3.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
              activeTab === 'interclub'
                ? 'liquid-glass-lens text-[#F1F5F9]'
                : 'bg-[#12161E] border-[#222A36] text-[#CBD5E1]'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Shield className="w-4 h-4 text-[#E5A93C] shrink-0" />
              <div className="min-w-0">
                <div className="font-bold truncate">Interclubs &amp; Matchs par Équipe</div>
                <div className="text-[10px] font-mono text-[#94A3B8]">
                  {interclubMatchesCount} rencontre(s) · Feuilles de match
                </div>
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectTab('friendly');
              onClose();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`p-3.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
              activeTab === 'friendly'
                ? 'liquid-glass-lens-gold text-[#F1F5F9]'
                : 'bg-[#12161E] border-[#222A36] text-[#CBD5E1]'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Coffee className="w-4 h-4 text-[#E5A93C] shrink-0" />
              <div className="min-w-0">
                <div className="font-bold truncate">Amical</div>
                <div className="text-[10px] font-mono text-[#94A3B8]">
                  {friendlyGamesCount} partie(s)
                </div>
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectTab('settings');
              onClose();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`p-3.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
              activeTab === 'settings'
                ? 'liquid-glass-lens text-[#F1F5F9]'
                : 'bg-[#12161E] border-[#222A36] text-[#CBD5E1]'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Settings className="w-4 h-4 text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <div className="font-bold truncate">Paramètres</div>
                <div className="text-[10px] font-mono text-[#94A3B8]">
                  Firebase &amp; Cache
                </div>
              </div>
            </div>
          </button>

          <button
            type="button"
            disabled={isAnySyncing}
            onClick={() => {
              onRefreshCloud();
              onClose();
            }}
            className="p-3.5 rounded-xl border bg-[#12161E] border-[#222A36] text-[#CBD5E1] text-left flex items-center gap-2.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={`w-4 h-4 text-sky-400 shrink-0 ${
                isAnySyncing ? 'animate-spin' : ''
              }`}
            />
            <div>
              <div className="font-bold">Synchroniser</div>
              <div className="text-[10px] font-mono text-[#94A3B8]">Cloud Firestore</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onLogout();
            }}
            className="p-3.5 rounded-xl border bg-rose-500/12 border-rose-500/30 text-rose-300 text-left flex items-center gap-2.5 cursor-pointer"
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
          onClick={onClose}
          className="w-full py-3 rounded-lg bg-[#181D27] border border-[#263040] text-xs font-semibold text-[#CBD5E1] cursor-pointer"
        >
          Fermer le menu
        </button>
      </div>
    </div>
  );
};
