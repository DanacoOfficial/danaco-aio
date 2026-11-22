// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/** Spójna ikonografia kreskowa (stroke) + logomark Danaco — bez emoji, bez zależności. */
import type { CSSProperties } from 'react'

const base = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }

export function Logomark({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 44 44" aria-hidden="true">
      <rect x="1.5" y="1.5" width="41" height="41" rx="11" fill="#131d33" stroke="#fee45c" strokeWidth="1.4" />
      <text x="22" y="30" textAnchor="middle" fontFamily="Fraunces, Georgia, serif" fontSize="24" fontWeight="600" fill="#fee45c">D</text>
    </svg>
  )
}

export function IconMail({ style }: { style?: CSSProperties }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" style={style} aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2.5" {...base} />
      <path d="M4 7l8 5.5L20 7" {...base} />
    </svg>
  )
}

export function IconShield({ style }: { style?: CSSProperties }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" style={style} aria-hidden="true">
      <path d="M12 3l7 2.5v5.5c0 4.5-3 7.8-7 9.5-4-1.7-7-5-7-9.5V5.5L12 3z" {...base} />
      <path d="M9 12l2 2 4-4.5" {...base} />
    </svg>
  )
}

export function IconHub({ style }: { style?: CSSProperties }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" style={style} aria-hidden="true">
      <circle cx="12" cy="12" r="3" {...base} />
      <circle cx="5" cy="5" r="2" {...base} />
      <circle cx="19" cy="5" r="2" {...base} />
      <circle cx="5" cy="19" r="2" {...base} />
      <circle cx="19" cy="19" r="2" {...base} />
      <path d="M9.7 9.7L6.3 6.3M14.3 9.7l3.4-3.4M9.7 14.3l-3.4 3.4M14.3 14.3l3.4 3.4" {...base} />
    </svg>
  )
}

export function IconKey({ style }: { style?: CSSProperties }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" style={style} aria-hidden="true">
      <circle cx="8" cy="8" r="4.5" {...base} />
      <path d="M11.2 11.2L20 20M16 16l2.5-2.5M18.5 18.5L21 16" {...base} />
    </svg>
  )
}
