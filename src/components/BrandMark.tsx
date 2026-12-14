import React from 'react';

interface BrandMarkProps {
  className?: string;
}

/**
 * Clean geometric Brahmāstra emblem used subtly in sidebar and empty chat state.
 */
export const BrandMark: React.FC<BrandMarkProps> = ({ className = 'w-6 h-6' }) => (
  <svg
    viewBox="0 0 28 28"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <circle
      cx="14"
      cy="14"
      r="11.5"
      stroke="currentColor"
      strokeWidth="1.5"
      className="text-black/12 dark:text-white/14"
    />
    <path
      d="M14 5.5L16.35 11.65L22.5 14L16.35 16.35L14 22.5L11.65 16.35L5.5 14L11.65 11.65L14 5.5Z"
      fill="#F5B82E"
    />
    <circle cx="14" cy="14" r="2" fill="currentColor" className="text-[#FAF9F6] dark:text-[#141416]" />
  </svg>
);
