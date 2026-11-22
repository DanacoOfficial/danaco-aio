// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { BadRequestException, NotFoundException } from '@nestjs/common'
import { TasksService } from './tasks.service.js'
import type { AuthContext } from '../../tenancy/types.js'

/** Mock PrismaService — tylko wykorzystywane metody. */
function makePrisma() {
  return {
    taskList: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    task: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
  }
}

const auth: AuthContext = { tenantId: 't1', userId: 'u1', role: 'member', permissions: [] }
const otherAuth: AuthContext = { tenantId: 't2', userId: 'u2', role: 'member', permissions: [] }

/** Pełny rekord zadania (z polami dat) — pomocnik do mocków. */
function taskRow(over: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'task1',
    tenantId: 't1',
    listId: 'list1',
    userId: 'u1',
    title: 'Zadanie',
    notes: null,
    status: 'todo',
    priority: 'normal',
    dueAt: null,
    doneAt: null,
    sortOrder: 0,
    createdAt: new Date('2026-06-01T08:00:00Z'),
    updatedAt: new Date('2026-06-01T08:00:00Z'),
    ...over,
  }
}

let prisma: ReturnType<typeof makePrisma>
let svc: TasksService

beforeEach(() => {
  prisma = makePrisma()
  svc = new TasksService(prisma as any)
})

describe('scoping multi-tenant', () => {
  it('listTasks filtruje po tenantId+userId', async () => {
    prisma.task.findMany.mockResolvedValue([])
    await svc.listTasks(auth, {})
    const where = prisma.task.findMany.mock.calls[0][0].where
    expect(where.tenantId).toBe('t1')
    expect(where.userId).toBe('u1')
  })

  it('listTasks z filtrem listy waliduje przynależność listy', async () => {
    prisma.taskList.findFirst.mockResolvedValue({ id: 'list1', tenantId: 't1', userId: 'u1' })
    prisma.task.findMany.mockResolvedValue([])
    await svc.listTasks(auth, { list: 'list1', status: 'doing' })
    const listWhere = prisma.taskList.findFirst.mock.calls[0][0].where
    expect(listWhere.tenantId).toBe('t1')
    expect(listWhere.userId).toBe('u1')
    const taskWhere = prisma.task.findMany.mock.calls[0][0].where
    expect(taskWhere.listId).toBe('list1')
    expect(taskWhere.status).toBe('doing')
  })

  it('updateTask obcego tenanta -> 404 (findFirst nie znajduje)', async () => {
    prisma.task.findFirst.mockResolvedValue(null)
    await expect(svc.updateTask(otherAuth, 'task1', { title: 'X' })).rejects.toBeInstanceOf(NotFoundException)
    const where = prisma.task.findFirst.mock.calls[0][0].where
    expect(where.tenantId).toBe('t2')
    expect(where.userId).toBe('u2')
    expect(prisma.task.update).not.toHaveBeenCalled()
  })

  it('deleteTask obcego tenanta -> 404', async () => {
    prisma.task.findFirst.mockResolvedValue(null)
    await expect(svc.deleteTask(auth, 'task-x')).rejects.toBeInstanceOf(NotFoundException)
    expect(prisma.task.delete).not.toHaveBeenCalled()
  })

  it('createTask na obcej liście -> 404', async () => {
    prisma.taskList.findFirst.mockResolvedValue(null)
    await expect(svc.createTask(auth, { title: 'X', list: 'obca' })).rejects.toBeInstanceOf(NotFoundException)
    expect(prisma.task.create).not.toHaveBeenCalled()
  })
})

describe('przejścia statusu', () => {
  it('createTask ze statusem done ustawia doneAt', async () => {
    prisma.taskList.findFirst.mockResolvedValue({ id: 'list1', tenantId: 't1', userId: 'u1' })
    prisma.task.create.mockImplementation(async ({ data }: any) => taskRow({ ...data, id: 'new' }))
    await svc.createTask(auth, { title: 'Gotowe', list: 'list1', status: 'done' })
    const data = prisma.task.create.mock.calls[0][0].data
    expect(data.status).toBe('done')
    expect(data.doneAt).toBeInstanceOf(Date)
  })

  it('createTask domyślnie todo bez doneAt', async () => {
    prisma.taskList.findFirst.mockResolvedValue({ id: 'list1', tenantId: 't1', userId: 'u1' })
    prisma.task.create.mockImplementation(async ({ data }: any) => taskRow({ ...data, id: 'new' }))
    await svc.createTask(auth, { title: 'Robocze', list: 'list1' })
    const data = prisma.task.create.mock.calls[0][0].data
    expect(data.status).toBe('todo')
    expect(data.doneAt).toBeNull()
  })

  it('updateTask todo -> done ustawia doneAt', async () => {
    prisma.task.findFirst.mockResolvedValue(taskRow({ status: 'todo', doneAt: null }))
    prisma.task.update.mockImplementation(async ({ data }: any) => taskRow({ ...data }))
    await svc.updateTask(auth, 'task1', { status: 'done' })
    const data = prisma.task.update.mock.calls[0][0].data
    expect(data.status).toBe('done')
    expect(data.doneAt).toBeInstanceOf(Date)
  })

  it('updateTask done -> todo czyści doneAt', async () => {
    prisma.task.findFirst.mockResolvedValue(taskRow({ status: 'done', doneAt: new Date('2026-06-02T00:00:00Z') }))
    prisma.task.update.mockImplementation(async ({ data }: any) => taskRow({ ...data, status: data.status ?? 'todo' }))
    await svc.updateTask(auth, 'task1', { status: 'todo' })
    const data = prisma.task.update.mock.calls[0][0].data
    expect(data.status).toBe('todo')
    expect(data.doneAt).toBeNull()
  })

  it('updateTask doing -> done ustawia doneAt', async () => {
    prisma.task.findFirst.mockResolvedValue(taskRow({ status: 'doing', doneAt: null }))
    prisma.task.update.mockImplementation(async ({ data }: any) => taskRow({ ...data }))
    await svc.updateTask(auth, 'task1', { status: 'done' })
    const data = prisma.task.update.mock.calls[0][0].data
    expect(data.doneAt).toBeInstanceOf(Date)
  })

  it('updateTask bez zmiany statusu nie dotyka doneAt', async () => {
    prisma.task.findFirst.mockResolvedValue(taskRow({ status: 'done', doneAt: new Date('2026-06-02T00:00:00Z') }))
    prisma.task.update.mockImplementation(async ({ data }: any) => taskRow({ ...data, status: 'done' }))
    await svc.updateTask(auth, 'task1', { title: 'Nowy tytuł' })
    const data = prisma.task.update.mock.calls[0][0].data
    expect('doneAt' in data).toBe(false)
  })

  it('updateTask done -> doing czyści doneAt', async () => {
    prisma.task.findFirst.mockResolvedValue(taskRow({ status: 'done', doneAt: new Date('2026-06-02T00:00:00Z') }))
    prisma.task.update.mockImplementation(async ({ data }: any) => taskRow({ ...data, status: 'doing' }))
    await svc.updateTask(auth, 'task1', { status: 'doing' })
    const data = prisma.task.update.mock.calls[0][0].data
    expect(data.doneAt).toBeNull()
  })

  it('updateTask z nieprawidłowym statusem -> 400', async () => {
    prisma.task.findFirst.mockResolvedValue(taskRow())
    await expect(svc.updateTask(auth, 'task1', { status: 'archived' })).rejects.toBeInstanceOf(BadRequestException)
    expect(prisma.task.update).not.toHaveBeenCalled()
  })
})

describe('listy zadań', () => {
  it('ensureDefaultList tworzy listę gdy brak jakiejkolwiek', async () => {
    prisma.taskList.findFirst.mockResolvedValue(null)
    prisma.taskList.create.mockResolvedValue({ id: 'list-def', tenantId: 't1', userId: 'u1', name: 'Zadania' })
    const list = await svc.ensureDefaultList(auth)
    expect(list.id).toBe('list-def')
    const data = prisma.taskList.create.mock.calls[0][0].data
    expect(data.tenantId).toBe('t1')
    expect(data.userId).toBe('u1')
  })

  it('createTask bez listy używa/tworzy domyślną', async () => {
    prisma.taskList.findFirst.mockResolvedValue(null)
    prisma.taskList.create.mockResolvedValue({ id: 'list-def', tenantId: 't1', userId: 'u1', name: 'Zadania' })
    prisma.task.create.mockImplementation(async ({ data }: any) => taskRow({ ...data, id: 'new' }))
    await svc.createTask(auth, { title: 'Bez listy' })
    const data = prisma.task.create.mock.calls[0][0].data
    expect(data.listId).toBe('list-def')
  })

  it('deleteList ostatniej listy -> 400', async () => {
    prisma.taskList.findFirst.mockResolvedValue({ id: 'list1', tenantId: 't1', userId: 'u1' })
    prisma.taskList.count.mockResolvedValue(1)
    await expect(svc.deleteList(auth, 'list1')).rejects.toBeInstanceOf(BadRequestException)
    expect(prisma.taskList.delete).not.toHaveBeenCalled()
  })

  it('deleteList obcego tenanta -> 404', async () => {
    prisma.taskList.findFirst.mockResolvedValue(null)
    await expect(svc.deleteList(auth, 'list-x')).rejects.toBeInstanceOf(NotFoundException)
  })

  it('deleteList przy >1 liście usuwa', async () => {
    prisma.taskList.findFirst.mockResolvedValue({ id: 'list1', tenantId: 't1', userId: 'u1' })
    prisma.taskList.count.mockResolvedValue(2)
    prisma.taskList.delete.mockResolvedValue({})
    const res = await svc.deleteList(auth, 'list1')
    expect(res).toEqual({ ok: true })
  })
})
