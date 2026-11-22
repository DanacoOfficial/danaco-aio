// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/** Model wielodostępu (multi-tenant SaaS). Każdy rekord domenowy należy do organizacji. */

export type TenantId = string
export type UserId = string

/** Role w obrębie organizacji (RBAC). */
export enum Role {
  OWNER = 'owner',
  ADMIN = 'admin',
  MEMBER = 'member',
  GUEST = 'guest',
}

/** Uprawnienia granularne — moduły deklarują własne; tu zestaw bazowy platformy. */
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

/** Kontekst żądania po uwierzytelnieniu — wstrzykiwany do warstwy serwisów. */
export interface AuthContext {
  tenantId: TenantId
  userId: UserId
  role: Role
  permissions: Permission[]
}

export interface Tenant {
  id: TenantId
  name: string
  slug: string
  plan: 'trial' | 'standard' | 'pro' | 'enterprise'
  createdAt: string
}

export interface User {
  id: UserId
  tenantId: TenantId
  email: string
  displayName: string
  role: Role
  createdAt: string
}
