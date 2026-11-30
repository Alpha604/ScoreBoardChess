import React from 'react';

interface ChessCrestProps {
  className?: string;
}

/**
 * Emblème géométrique sur mesure FIDE Chess Ledger :
 * Couronne royale Staunton inscrite dans une case d'échiquier chanfreinée.
 */
export const ChessCrest: React.FC<ChessCrestProps> = ({ className = 'w-6 h-6' }) => {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M6.5 3.5H25.5L28.5 6.5V25.5L25.5 28.5H6.5L3.5 25.5V6.5L6.5 3.5Z"
        stroke="currentColor"
        strokeOpacity="0.35"
        strokeWidth="1.25"
      />
      <path
        d="M16 6V10.5M13.8 8.2H18.2"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <path
        d="M9.5 22.5L11.2 13.8L14.2 16.3L16 11.5L17.8 16.3L20.8 13.8L22.5 22.5H9.5Z"
        fill="currentColor"
        fillOpacity="0.16"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M8.5 25H23.5"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
};
