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
