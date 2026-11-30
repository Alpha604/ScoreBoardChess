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
    xs: 'w-7 h-7 rounded-lg',
    sm: 'w-8 h-8 rounded-lg',
    md: 'w-9 h-9 rounded-xl',
    lg: 'w-11 h-11 rounded-xl',
  }[size];

  const variantClasses = {
    primary:
      'bg-emerald-500 text-[#06130E] hover:bg-emerald-400 border border-emerald-300/40 shadow-[0_1px_12px_rgba(16,185,129,0.22)]',
    gold:
      'bg-[#D4A853] text-[#110D05] hover:bg-[#E1B968] border border-[#ECC87E]/50 shadow-[0_1px_12px_rgba(212,168,83,0.22)]',
    surface:
      'bg-[#171C26] text-[#CBD5E1] hover:text-[#F3F5F8] hover:bg-[#1D2431] border border-[#242C3B] hover:border-[#344054]',
    ghost:
      'bg-transparent text-[#8F9CB0] hover:text-[#F3F5F8] hover:bg-[#171C26] border border-transparent',
    danger:
      'bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 hover:text-rose-300 border border-rose-500/25',
    active:
      'bg-emerald-500/12 text-emerald-300 border border-emerald-500/35 shadow-[inset_0_0_0_1px_rgba(16,185,129,0.12)]',
  }[variant];

  return (
    <button
      type={props.type || 'button'}
      aria-label={label}
      data-tooltip={label}
      data-tooltip-pos={tooltipPos === 'top' ? undefined : tooltipPos}
      className={`relative inline-flex items-center justify-center shrink-0 transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]/70 ${sizeClasses} ${variantClasses} ${className}`}
      {...props}
    >
      {children}
      {badge !== undefined && badge !== '' && (
        <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#D4A853] text-[#090B0E] text-[10px] font-mono font-bold leading-none inline-flex items-center justify-center border border-[#090B0E]">
          {badge}
        </span>
      )}
    </button>
  );
};
