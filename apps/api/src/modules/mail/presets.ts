// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Presety dostawców poczty (migracja z danaco-mail/server/src/mail/presets.ts).
 * Produkt hostowany na OVH — dla nieznanej domeny proponujemy OVH (pola edytowalne).
 */
export interface ProviderPreset {
  id: string
  name: string
  domains: string[]
  imapHost: string
  imapPort: number
  imapSecure: boolean
  smtpHost: string
  smtpPort: number
  smtpSecure: boolean
  smtpStarttls: boolean
}

export const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: 'ovh',
    name: 'OVH (ssl0.ovh.net)',
    domains: [
      'ovh.net',
      'danaco-group.pl',
      'danaco-group.com.pl',
      'danacogroup.com.pl',
      'danacogroup.pl',
      'danaco-core.pl',
      'e-kancelaria.app',
    ],
    imapHost: 'ssl0.ovh.net',
    imapPort: 993,
    imapSecure: true,
    smtpHost: 'ssl0.ovh.net',
    smtpPort: 587,
    smtpSecure: false,
    smtpStarttls: true,
  },
  {
    id: 'gmail',
    name: 'Gmail / Google Workspace',
    domains: ['gmail.com', 'googlemail.com'],
    imapHost: 'imap.gmail.com',
    imapPort: 993,
    imapSecure: true,
    smtpHost: 'smtp.gmail.com',
    smtpPort: 465,
    smtpSecure: true,
    smtpStarttls: false,
  },
  {
    id: 'microsoft',
    name: 'Outlook / Microsoft 365',
    domains: ['outlook.com', 'hotmail.com', 'live.com', 'office365.com'],
    imapHost: 'outlook.office365.com',
    imapPort: 993,
    imapSecure: true,
    smtpHost: 'smtp.office365.com',
    smtpPort: 587,
    smtpSecure: false,
    smtpStarttls: true,
  },
  {
    id: 'generic',
    name: 'Inny dostawca (ręcznie)',
    domains: [],
    imapHost: '',
    imapPort: 993,
    imapSecure: true,
    smtpHost: '',
    smtpPort: 587,
    smtpSecure: false,
    smtpStarttls: true,
  },
]

export function presetForEmail(email: string): ProviderPreset | null {
  const dom = (email.split('@')[1] || '').toLowerCase()
  if (!dom) return null
  const match = PROVIDER_PRESETS.find((p) => p.domains.includes(dom))
  if (match) return match
  return PROVIDER_PRESETS.find((p) => p.id === 'ovh') || null
}
