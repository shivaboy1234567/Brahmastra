import React, { useCallback, useRef, useState } from 'react';
import { EFFORT_OPTIONS, EffortLevel } from '../types/chat.ts';

interface EffortSliderProps {
  value: EffortLevel;
  onChange: (effort: EffortLevel) => void;
  compact?: boolean;
  onAfterSelect?: () => void;
}

export function getEffortIndex(level: EffortLevel): number {
  const idx = EFFORT_OPTIONS.findIndex(o => o.level === level);
  return idx >= 0 ? idx : 1;
}

export function indexToEffortLevel(index: number): EffortLevel {
  const clamped = Math.max(0, Math.min(EFFORT_OPTIONS.length - 1, Math.round(index)));
  return EFFORT_OPTIONS[clamped].level;
}

export const EffortSlider: React.FC<EffortSliderProps> = ({
  value,
  onChange,
  compact = false,
  onAfterSelect,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const activeIndex = getEffortIndex(value);
  const maxIndex = EFFORT_OPTIONS.length - 1;
  const fraction = maxIndex > 0 ? activeIndex / maxIndex : 0;
  const currentOption = EFFORT_OPTIONS[activeIndex] || EFFORT_OPTIONS[1];

  const resolveLevelFromClientX = useCallback(
    (clientX: number): EffortLevel => {
      const el = trackRef.current;
      if (!el) return value;
      const rect = el.getBoundingClientRect();
      const pad = 16;
      const usableWidth = Math.max(1, rect.width - pad * 2);
      const rawRatio = (clientX - rect.left - pad) / usableWidth;
      const clampedRatio = Math.max(0, Math.min(1, rawRatio));
      return indexToEffortLevel(clampedRatio * maxIndex);
    },
    [maxIndex, value]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    const next = resolveLevelFromClientX(e.clientX);
    if (next !== value) {
      onChange(next);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    const next = resolveLevelFromClientX(e.clientX);
    if (next !== value) {
      onChange(next);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    setIsDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    let nextIdx = activeIndex;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      nextIdx = Math.min(maxIndex, activeIndex + 1);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      nextIdx = Math.max(0, activeIndex - 1);
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = maxIndex;
    } else {
      return;
    }
    e.preventDefault();
    const nextLevel = indexToEffortLevel(nextIdx);
    if (nextLevel !== value) {
      onChange(nextLevel);
    }
  };

  return (
    <div className={compact ? 'space-y-2' : 'space-y-3 select-none'}>
      {/* Active Effort Heading & Subtitle */}
      <div className={compact ? 'flex items-baseline justify-between gap-2' : 'text-center space-y-0.5'}>
        <div
          className={`font-semibold text-[#8F5E00] dark:text-[#F5B82E] ${
            compact ? 'text-xs' : 'text-sm'
          }`}
        >
          {currentOption.label}
        </div>
        <div className="text-[11px] text-[#5C5C57] dark:text-[#A4A4A0] truncate">
          {currentOption.desc}
        </div>
      </div>

      {/* Segmented Capsule Track Slider */}
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label="Reasoning effort"
        aria-valuemin={0}
        aria-valuemax={maxIndex}
        aria-valuenow={activeIndex}
        aria-valuetext={`${currentOption.label}: ${currentOption.desc}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={handleKeyDown}
        className="relative h-8 w-full rounded-full bg-[#E8E6DF] dark:bg-[#2A2D32] cursor-pointer touch-none select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B82E]"
      >
        {/* Filled Gold Capsule Segment */}
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-[#F5B82E] transition-[width] duration-150 ease-out"
          style={{
            width: `calc(32px + (100% - 32px) * ${fraction})`,
          }}
        />

        {/* Step Dots Inside Track */}
        {EFFORT_OPTIONS.map((opt, idx) => {
          const stopFraction = maxIndex > 0 ? idx / maxIndex : 0;
          const isFilled = idx < activeIndex;
          const isCurrent = idx === activeIndex;
          if (isCurrent) return null;

          return (
            <span
              key={opt.level}
              aria-hidden="true"
              className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full pointer-events-none transition-colors ${
                isFilled
                  ? 'bg-[#18181A]/35'
                  : 'bg-[#5C5C57]/45 dark:bg-[#A4A4A0]/40'
              }`}
              style={{
                left: `calc(16px + (100% - 32px) * ${stopFraction})`,
              }}
            />
          );
        })}

        {/* Elevated Circular Thumb */}
        <div
          aria-hidden="true"
          className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-[26px] h-[26px] rounded-full bg-white dark:bg-[#F3F3F0] border border-black/10 shadow-sm transition-[left,transform] duration-150 ease-out ${
            isDragging ? 'scale-105' : ''
          }`}
          style={{
            left: `calc(16px + (100% - 32px) * ${fraction})`,
          }}
        />
      </div>

      {/* Direct Tap Stop Labels */}
      <div className="grid grid-cols-4 gap-1">
        {EFFORT_OPTIONS.map(opt => {
          const isSelected = opt.level === value;
          return (
            <button
              key={opt.level}
              type="button"
              onClick={() => {
                onChange(opt.level);
                onAfterSelect?.();
              }}
              className={`py-1 rounded-lg text-[11px] text-center transition-colors cursor-pointer whitespace-nowrap ${
                isSelected
                  ? 'font-semibold text-[#18181A] dark:text-[#F3F3F0]'
                  : 'text-[#8A8A84] dark:text-[#777A80] hover:text-[#18181A] dark:hover:text-[#F3F3F0]'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
};
