import React, { useEffect, useState } from 'react';
import { getPublisherDomain } from '../lib/models/catalog.ts';

export const DEFAULT_FAVICON_URL_TEMPLATE =
  'https://www.google.com/s2/favicons?domain={domain}&sz={size}';

export type FaviconLoadState = 'loading' | 'loaded' | 'error';

// Module-level cache keyed by resolved favicon URL so re-renders never re-request failed or loaded domains.
const faviconStateCache = new Map<string, FaviconLoadState>();

export function buildFaviconUrl(
  domain: string,
  size: number,
  urlTemplate: string = DEFAULT_FAVICON_URL_TEMPLATE
): string {
  const cleanDomain = domain.trim().toLowerCase();
  if (!cleanDomain) return '';
  const requestSize = size <= 16 ? 32 : 64;
  return urlTemplate
    .replace(/\{domain\}/g, encodeURIComponent(cleanDomain))
    .replace(/\{size\}/g, String(requestSize));
}

export function getCachedFaviconState(key: string): FaviconLoadState | undefined {
  return faviconStateCache.get(key);
}

export function clearFaviconStateCache(): void {
  faviconStateCache.clear();
}

interface PublisherFaviconProps {
  publisher: string;
  domain?: string;
  size?: 16 | 18;
  decorative?: boolean;
  urlTemplate?: string;
  className?: string;
}

export const PublisherFavicon: React.FC<PublisherFaviconProps> = ({
  publisher,
  domain,
  size = 16,
  decorative = false,
  urlTemplate = DEFAULT_FAVICON_URL_TEMPLATE,
  className = '',
}) => {
  const resolvedDomain = (domain || getPublisherDomain(publisher) || '').trim().toLowerCase();
  const src = resolvedDomain ? buildFaviconUrl(resolvedDomain, size, urlTemplate) : '';
  const cacheKey = resolvedDomain ? `${urlTemplate}::${resolvedDomain}::${size}` : '';

  const [loadState, setLoadState] = useState<FaviconLoadState>(() => {
    if (!resolvedDomain) return 'error';
    return faviconStateCache.get(cacheKey) || 'loading';
  });

  useEffect(() => {
    if (!resolvedDomain || !cacheKey) {
      setLoadState('error');
      return;
    }
    const cached = faviconStateCache.get(cacheKey);
    if (cached) {
      setLoadState(cached);
    } else {
      faviconStateCache.set(cacheKey, 'loading');
      setLoadState('loading');
    }
  }, [resolvedDomain, cacheKey]);

  const initialLetter = (publisher || '?').trim().charAt(0).toUpperCase() || '?';
  const dimStyle: React.CSSProperties = {
    width: `${size}px`,
    height: `${size}px`,
  };
  const showImage = Boolean(src) && loadState === 'loaded';
  const shouldFetchImage = Boolean(src) && loadState !== 'error';

  return (
    <span
      style={dimStyle}
      aria-hidden={decorative ? true : undefined}
      className={`relative inline-flex items-center justify-center rounded-[4px] shrink-0 overflow-hidden select-none ${
        showImage
          ? 'bg-transparent'
          : 'bm-surface-subtle border border-[var(--border-hairline)] text-[var(--ink-secondary)] font-semibold leading-none'
      } ${className}`}
    >
      {!showImage && (
        <span
          className={size >= 18 ? 'text-[10px]' : 'text-[9px]'}
          aria-hidden="true"
        >
          {initialLetter}
        </span>
      )}

      {shouldFetchImage && (
        <img
          src={src}
          alt={publisher}
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => {
            if (cacheKey) faviconStateCache.set(cacheKey, 'loaded');
            setLoadState('loaded');
          }}
          onError={() => {
            if (cacheKey) faviconStateCache.set(cacheKey, 'error');
            setLoadState('error');
          }}
          className={
            showImage
              ? 'w-full h-full object-contain block'
              : 'absolute inset-0 w-full h-full opacity-0 pointer-events-none'
          }
        />
      )}
    </span>
  );
};
