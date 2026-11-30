import React from 'react';

interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  variant?: 'primary' | 'gold' | 'surface' | 'ghost' | 'danger' | 'active';
  size?: 'xs' | 'sm' | 'md' | 'lg';
  tooltipPos?: 'top' | 'right' | 'bottom';
  badge?: string | number;
  children: React.ReactNode;
}

export const IconButton: React.FC<IconButtonProps> = ({
  label,
  variant = 'surface',
  size = 'md',
  tooltipPos = 'top',
  badge,
  className = '',
  children,
  ...props
}) => {
  const sizeClasses = {
    xs: 'w-7 h-7 rounded-md',
    sm: 'w-8 h-8 rounded-lg',
    md: 'w-9 h-9 rounded-lg',
    lg: 'w-10 h-10 rounded-lg',
  }[size];

  const variantClasses = {
    primary:
      'bg-emerald-500 text-[#05120D] hover:bg-emerald-400 border border-emerald-300/40 shadow-[0_1px_12px_rgba(16,185,129,0.22)]',
    gold:
      'bg-[#E5A93C] text-[#110C04] hover:bg-[#EEB854] border border-[#F5CC7B]/50 shadow-[0_1px_12px_rgba(229,169,60,0.22)]',
    surface:
      'bg-[#181D27] text-[#CBD5E1] hover:text-[#F1F5F9] hover:bg-[#1E2532] border border-[#263040] hover:border-[#36445A]',
    ghost:
      'bg-transparent text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#181D27] border border-transparent hover:border-[#222A36]',
    danger:
      'bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 hover:text-rose-300 border border-rose-500/30',
    active:
      'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 shadow-[inset_0_0_0_1px_rgba(16,185,129,0.14)]',
  }[variant];

  return (
    <button
      type={props.type || 'button'}
      aria-label={label}
      data-tooltip={label}
      data-tooltip-pos={tooltipPos === 'top' ? undefined : tooltipPos}
      className={`relative inline-flex items-center justify-center shrink-0 transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A93C]/70 ${sizeClasses} ${variantClasses} ${className}`}
      {...props}
    >
      {children}
      {badge !== undefined && badge !== '' && (
        <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-md bg-[#E5A93C] text-[#07090C] text-[10px] font-mono font-bold leading-none inline-flex items-center justify-center border border-[#07090C]">
          {badge}
        </span>
      )}
    </button>
  );
};
