// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/** Re-eksport typów tenancy z kontraktów dla wygody modułów backendu. */
export type Role = 'owner' | 'admin' | 'member' | 'guest'

export type Permission =
  | 'tenant.manage'
  | 'user.manage'
  | 'billing.manage'
  | 'mail.read'
  | 'mail.send'
  | 'mail.account.manage'
  | 'channels.manage'
  | 'plugins.install'
  | 'plugins.manage'
  | 'ai.use'
  | 'tools.use'

export interface AuthContext {
  tenantId: string
  userId: string
  role: Role
  permissions: Permission[]
}
