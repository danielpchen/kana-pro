import type { ReactNode } from 'react';

/**
 * Japanese text. lang="ja" makes the browser pick Japanese glyph shapes even
 * when the interface is in Traditional Chinese (CJK fonts differ per locale).
 */
export function Jp({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span lang="ja" className={`jp ${className ?? ''}`}>
      {children}
    </span>
  );
}
