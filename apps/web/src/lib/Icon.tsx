// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Icon — zestaw ikon SVG (stroke, currentColor) w stylu Lucide. Zastępuje emoji/glify
 * Unicode (zależne od fontu OS => sygnał „nie-premium"). Rozmiar przez prop `size`,
 * kolor dziedziczony z `currentColor` (spójny z tokenami tekstu).
 */
import type { CSSProperties } from 'react'

export type IconName =
  | 'shield'
  | 'mail'
  | 'message'
  | 'puzzle'
  | 'smartphone'
  | 'key'
  | 'check'
  | 'user'
  | 'calendar'
  | 'list'
  | 'contacts'
  | 'sparkles'
  | 'inbox'
  | 'globe'
  | 'refresh'
  | 'paperclip'
  | 'star'
  | 'settings'
  | 'reply'
  | 'reply-all'
  | 'forward'
  | 'archive'
  | 'alert'
  | 'trash'
  | 'plus'
  | 'compass'
  | 'download'
  | 'send'
  | 'bell'
  | 'clock'

const PATHS: Record<IconName, JSX.Element> = {
  shield: <path d="M12 3 5 6v5c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6l-7-3Z" />,
  mail: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m4 7 8 6 8-6" />
    </>
  ),
  message: <path d="M21 12a8 8 0 0 1-11.5 7.2L4 20l1-4.8A8 8 0 1 1 21 12Z" />,
  puzzle: <path d="M10 3v3a2 2 0 0 0 4 0V3h4v4h3a2 2 0 0 1 0 4h-3v4h-4a2 2 0 0 0-4 0H6v-4H3a2 2 0 0 1 0-4h3V3h4Z" />,
  smartphone: (
    <>
      <rect x="7" y="3" width="10" height="18" rx="2" />
      <path d="M11 18h2" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="15" r="4" />
      <path d="m11 12 8-8m-3 0 3 3m-6 1 2 2" />
    </>
  ),
  check: <path d="m5 12 5 5 9-11" />,
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M5 21a7 7 0 0 1 14 0" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 9h18M8 3v4M16 3v4" />
    </>
  ),
  list: <path d="M8 6h12M8 12h12M8 18h12M3.5 6h.01M3.5 12h.01M3.5 18h.01" />,
  contacts: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="9" cy="11" r="2.2" />
      <path d="M5.5 16a3.5 3.5 0 0 1 7 0M15 9h3M15 13h3" />
    </>
  ),
  sparkles: <path d="M12 3l1.8 4.7L18.5 9l-4.7 1.8L12 15l-1.8-4.2L5.5 9l4.7-1.3L12 3Z" />,
  inbox: (
    <>
      <path d="M4 13h4l1.5 3h5L16 13h4" />
      <path d="M5 13 7 5h10l2 8v5a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-5Z" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" />
    </>
  ),
  refresh: <path d="M21 12a9 9 0 1 1-3-6.7M21 4v4h-4" />,
  paperclip: <path d="M20 11.5 11.5 20a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9 9a2 2 0 0 1-3-3l8-8" />,
  star: <path d="m12 3 2.6 5.7 6.4.7-4.8 4.3 1.3 6.3L12 17l-5.5 3 1.3-6.3L3 9.4l6.4-.7L12 3Z" />,
  settings: (
    <>
      <path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h7M15 18h5" />
      <circle cx="15" cy="6" r="2" />
      <circle cx="9" cy="12" r="2" />
      <circle cx="13" cy="18" r="2" />
    </>
  ),
  reply: <path d="M9 7 4 12l5 5M4 12h10a6 6 0 0 1 6 6v1" />,
  'reply-all': <path d="M7 7 2 12l5 5M11 7 6 12l5 5M6 12h9a5 5 0 0 1 5 5v1" />,
  forward: <path d="m15 7 5 5-5 5M20 12H10a6 6 0 0 0-6 6v1" />,
  archive: (
    <>
      <rect x="3" y="4" width="18" height="4" rx="1" />
      <path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4" />
    </>
  ),
  alert: <path d="M12 3 2 20h20L12 3ZM12 10v5M12 18h.01" />,
  trash: <path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13M10 11v6M14 11v6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  compass: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m15.5 8.5-2 5-5 2 2-5 5-2Z" />
    </>
  ),
  download: <path d="M12 4v11m0 0 4-4m-4 4-4-4M5 19h14" />,
  send: <path d="M22 2 11 13M22 2 15 22l-4-9-9-4 20-7Z" />,
  bell: <path d="M6 9a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6M10 20a2 2 0 0 0 4 0" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
}

export function Icon({
  name,
  size = 20,
  strokeWidth = 1.8,
  filled = false,
  className,
  style,
  title,
}: {
  name: IconName
  size?: number
  strokeWidth?: number
  filled?: boolean
  className?: string
  style?: CSSProperties
  title?: string
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={style}
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
      focusable="false"
    >
      {title ? <title>{title}</title> : null}
      {PATHS[name]}
    </svg>
  )
}
