// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { z } from 'zod'

/** Walidacja wejścia modułu poczty (zod). Wszystkie pola UI po polsku. */

export const accountSchema = z.object({
  label: z.string().max(120).optional(),
  email: z.string().email(),
  fromName: z.string().max(120).optional(),
  replyTo: z.string().max(200).optional().or(z.literal('')),
  imapHost: z.string().min(1),
  imapPort: z.number().int().positive(),
  imapSecure: z.boolean().default(true),
  smtpHost: z.string().min(1),
  smtpPort: z.number().int().positive(),
  smtpSecure: z.boolean().default(false),
  smtpStarttls: z.boolean().default(true),
  username: z.string().min(1),
  password: z.string().min(1),
  color: z.string().max(20).optional(),
})
export type AccountInput = z.infer<typeof accountSchema>

export const accountUpdateSchema = accountSchema.partial()
export type AccountUpdateInput = z.infer<typeof accountUpdateSchema>

export const accountTestSchema = z.object({
  imapHost: z.string(),
  imapPort: z.number().int().positive(),
  imapSecure: z.boolean().default(true),
  smtpHost: z.string().optional(),
  smtpPort: z.number().int().positive().optional(),
  smtpSecure: z.boolean().optional(),
  smtpStarttls: z.boolean().optional(),
  username: z.string(),
  password: z.string(),
})
export type AccountTestInput = z.infer<typeof accountTestSchema>

export const listQuerySchema = z.object({
  folder: z.string().default('INBOX'),
  limit: z.coerce.number().int().positive().max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
  search: z.string().optional(),
})

export const messageQuerySchema = z.object({
  folder: z.string().default('INBOX'),
  uid: z.coerce.number().int().positive(),
  markSeen: z.coerce.boolean().default(true),
})

export const attachmentQuerySchema = z.object({
  folder: z.string().default('INBOX'),
  uid: z.coerce.number().int().positive(),
  index: z.coerce.number().int().min(0).default(0),
})

export const flagSchema = z.object({
  folder: z.string(),
  uid: z.number().int(),
  flag: z.string(),
  value: z.boolean(),
})

export const moveSchema = z.object({
  folder: z.string(),
  uid: z.number().int(),
  dest: z.string(),
})

export const deleteSchema = z.object({
  folder: z.string(),
  uid: z.number().int(),
})

export const sendSchema = z.object({
  to: z.array(z.string().email()).min(1),
  cc: z.array(z.string().email()).optional(),
  bcc: z.array(z.string().email()).optional(),
  subject: z.string().default(''),
  html: z.string().optional(),
  text: z.string().optional(),
  inReplyTo: z.string().optional(),
  references: z.array(z.string()).optional(),
  attachments: z
    .array(z.object({ filename: z.string(), contentBase64: z.string(), contentType: z.string().optional() }))
    .optional(),
  priority: z.enum(['high', 'normal', 'low']).optional(),
  sensitivity: z.string().optional(),
  readReceipt: z.boolean().optional(),
  replyTo: z.string().optional(),
})
export type SendInput = z.infer<typeof sendSchema>

/** Szkic — jak send, ale odbiorcy opcjonalni. */
export const draftSchema = sendSchema.partial({ to: true })

export const folderSchema = z.object({ path: z.string().min(1) })
export const folderRenameSchema = z.object({ path: z.string().min(1), newPath: z.string().min(1) })
export const folderActionSchema = z.object({ folder: z.string().min(1) })

export const bulkBaseSchema = z.object({ folder: z.string(), uids: z.array(z.number().int()).min(1) })
export const bulkFlagSchema = bulkBaseSchema.extend({ flag: z.string(), value: z.boolean() })
export const bulkMoveSchema = bulkBaseSchema.extend({ dest: z.string() })

export const prefsSchema = z.record(z.string(), z.any())
