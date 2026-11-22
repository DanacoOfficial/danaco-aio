// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common'
import type { Task, TaskList } from '@prisma/client'
import { PrismaService } from '../../core/prisma.service.js'
import type { AuthContext } from '../../tenancy/types.js'
import {
  listCreateSchema,
  listUpdateSchema,
  taskCreateSchema,
  taskQuerySchema,
  taskUpdateSchema,
} from './dto.js'
import { z } from 'zod'

/**
 * TasksService — logika modułu zadań (listy + zadania).
 * KRYTYCZNE: każde zapytanie domenowe scopowane po tenantId (izolacja multi-tenant),
 * dodatkowo po userId (zadania należą do użytkownika). Przy pierwszym użyciu
 * tworzona jest domyślna lista zadań.
 */
@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name)

  constructor(private readonly prisma: PrismaService) {}

  /** Walidacja zod -> spójny 400 (zamiast 500 z surowym ZodError). */
  private parse<S extends z.ZodTypeAny>(schema: S, input: unknown): z.infer<S> {
    const r = schema.safeParse(input)
    if (!r.success) throw new BadRequestException({ error: 'invalid', detail: r.error.flatten() })
    return r.data
  }

  // ---------- listy zadań ----------

  /** Pobiera listę SCOPOWANĄ po tenantId+userId; 404 gdy obca/nieistniejąca. */
  private async loadList(auth: AuthContext, listId: string): Promise<TaskList> {
    const list = await this.prisma.taskList.findFirst({
      where: { id: listId, tenantId: auth.tenantId, userId: auth.userId },
    })
    if (!list) throw new NotFoundException({ error: 'list_not_found' })
    return list
  }

  /**
   * Zwraca domyślną (najstarszą) listę użytkownika, tworząc ją przy pierwszym użyciu.
   * Scope: tenantId+userId.
   */
  async ensureDefaultList(auth: AuthContext): Promise<TaskList> {
    const existing = await this.prisma.taskList.findFirst({
      where: { tenantId: auth.tenantId, userId: auth.userId },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    })
    if (existing) return existing
    return this.prisma.taskList.create({
      data: { tenantId: auth.tenantId, userId: auth.userId, name: 'Zadania' },
    })
  }

  async listLists(auth: AuthContext) {
    // Zapewnij istnienie domyślnej listy przy pierwszym użyciu.
    await this.ensureDefaultList(auth)
    const lists = await this.prisma.taskList.findMany({
      where: { tenantId: auth.tenantId, userId: auth.userId },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    })
    return { lists }
  }

  async createList(auth: AuthContext, body: unknown) {
    const data = this.parse(listCreateSchema, body)
    const list = await this.prisma.taskList.create({
      data: {
        tenantId: auth.tenantId,
        userId: auth.userId,
        name: data.name,
        ...(data.color !== undefined ? { color: data.color } : {}),
        ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
      },
    })
    return { list }
  }

  async updateList(auth: AuthContext, listId: string, body: unknown) {
    await this.loadList(auth, listId)
    const data = this.parse(listUpdateSchema, body)
    const list = await this.prisma.taskList.update({
      where: { id: listId },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.color !== undefined ? { color: data.color } : {}),
        ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
      },
    })
    return { list }
  }

  async deleteList(auth: AuthContext, listId: string) {
    await this.loadList(auth, listId)
    // Nie pozwól usunąć ostatniej listy — użytkownik zawsze musi mieć gdzie trzymać zadania.
    const count = await this.prisma.taskList.count({
      where: { tenantId: auth.tenantId, userId: auth.userId },
    })
    if (count <= 1) throw new BadRequestException({ error: 'cannot_delete_last_list' })
    // onDelete: Cascade na Task usuwa powiązane zadania.
    await this.prisma.taskList.delete({ where: { id: listId } })
    return { ok: true }
  }

  // ---------- zadania ----------

  /** Pobiera zadanie SCOPOWANE po tenantId+userId; 404 gdy obce/nieistniejące. */
  private async loadTask(auth: AuthContext, taskId: string): Promise<Task> {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, tenantId: auth.tenantId, userId: auth.userId },
    })
    if (!task) throw new NotFoundException({ error: 'task_not_found' })
    return task
  }

  /** Publiczny kształt zadania (daty jako ISO lub null). */
  private publicTask(t: Task) {
    return {
      id: t.id,
      listId: t.listId,
      title: t.title,
      notes: t.notes,
      status: t.status,
      priority: t.priority,
      dueAt: t.dueAt ? t.dueAt.toISOString() : null,
      doneAt: t.doneAt ? t.doneAt.toISOString() : null,
      sortOrder: t.sortOrder,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    }
  }

  /**
   * Lista zadań. Filtr opcjonalny po liście (zwalidowany scope) oraz statusie.
   * Scope: tenantId+userId. Sortowanie po sortOrder, potem dacie utworzenia.
   */
  async listTasks(auth: AuthContext, query: unknown) {
    const q = this.parse(taskQuerySchema, query)

    // Jeśli podano listę — zweryfikuj jej przynależność (404 gdy obca).
    if (q.list) await this.loadList(auth, q.list)

    const tasks = await this.prisma.task.findMany({
      where: {
        tenantId: auth.tenantId,
        userId: auth.userId,
        ...(q.list ? { listId: q.list } : {}),
        ...(q.status ? { status: q.status } : {}),
      },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    })
    return { tasks: tasks.map((t) => this.publicTask(t)) }
  }

  async createTask(auth: AuthContext, body: unknown) {
    const data = this.parse(taskCreateSchema, body)

    // Wybór listy: podana (zwalidowany scope) lub domyślna (tworzona przy pierwszym użyciu).
    const list = data.list ? await this.loadList(auth, data.list) : await this.ensureDefaultList(auth)

    const status = data.status ?? 'todo'
    const task = await this.prisma.task.create({
      data: {
        tenantId: auth.tenantId,
        userId: auth.userId,
        listId: list.id,
        title: data.title,
        notes: data.notes ?? null,
        status,
        priority: data.priority ?? 'normal',
        dueAt: data.dueAt ?? null,
        // doneAt ustawiane tylko gdy zadanie startuje jako wykonane.
        doneAt: status === 'done' ? new Date() : null,
        ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
      },
    })
    return { task: this.publicTask(task) }
  }

  async updateTask(auth: AuthContext, taskId: string, body: unknown) {
    const current = await this.loadTask(auth, taskId)
    const data = this.parse(taskUpdateSchema, body)

    // Zmiana listy — zweryfikuj, że docelowa należy do użytkownika.
    if (data.list && data.list !== current.listId) {
      await this.loadList(auth, data.list)
    }

    // Przejście statusu: ustaw doneAt przy wejściu w 'done', wyczyść przy wyjściu z 'done'.
    let doneAtPatch: { doneAt?: Date | null } = {}
    if (data.status !== undefined && data.status !== current.status) {
      if (data.status === 'done') doneAtPatch = { doneAt: new Date() }
      else if (current.status === 'done') doneAtPatch = { doneAt: null }
    }

    const task = await this.prisma.task.update({
      where: { id: taskId },
      data: {
        ...(data.list !== undefined ? { listId: data.list } : {}),
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.notes !== undefined ? { notes: data.notes } : {}),
        ...(data.status !== undefined ? { status: data.status } : {}),
        ...(data.priority !== undefined ? { priority: data.priority } : {}),
        ...(data.dueAt !== undefined ? { dueAt: data.dueAt } : {}),
        ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
        ...doneAtPatch,
      },
    })
    return { task: this.publicTask(task) }
  }

  async deleteTask(auth: AuthContext, taskId: string) {
    await this.loadTask(auth, taskId)
    await this.prisma.task.delete({ where: { id: taskId } })
    return { ok: true }
  }
}
