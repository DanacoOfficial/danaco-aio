import type { Role, Permission } from './types.js'

const ALL: Permission[] = [
  'tenant.manage', 'user.manage', 'billing.manage',
  'mail.read', 'mail.send', 'mail.account.manage',
  'channels.manage', 'plugins.install', 'plugins.manage', 'ai.use', 'tools.use',
]

const MAP: Record<Role, Permission[]> = {
  owner: ALL,
  admin: ALL.filter((p) => p !== 'billing.manage'),
  member: ['mail.read', 'mail.send', 'mail.account.manage', 'channels.manage', 'ai.use', 'tools.use'],
  guest: ['mail.read'],
}

export function rolePermissions(role: Role): Permission[] {
  return MAP[role] ?? MAP.guest
}
