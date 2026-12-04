// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Body, Controller, Delete, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common'
import { AuthGuard } from '../../tenancy/auth.guard.js'
import { CurrentAuth } from '../../tenancy/current-auth.decorator.js'
import type { AuthContext } from '../../tenancy/types.js'
import { TasksService } from './tasks.service.js'

/**
 * TasksController — cienki adapter HTTP nad TasksService. Trasy pod /api/tasks,
 * za AuthGuard, scopowane przez @CurrentAuth().tenantId (+ userId) — izolacja multi-tenant.
 * Walidacja zod realizowana w serwisie (spójny 400).
 */
@Controller('tasks')
@UseGuards(AuthGuard)
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Get('ping')
  ping() {
    return { module: 'tasks', ok: true }
  }

  // ---------- listy zadań ----------
  @Get('lists')
  listLists(@CurrentAuth() auth: AuthContext) {
    return this.tasks.listLists(auth)
  }

  @Post('lists')
  createList(@CurrentAuth() auth: AuthContext, @Body() body: unknown) {
    return this.tasks.createList(auth, body)
  }

  @Put('lists/:listId')
  updateList(@CurrentAuth() auth: AuthContext, @Param('listId') listId: string, @Body() body: unknown) {
    return this.tasks.updateList(auth, listId, body)
  }

  @Delete('lists/:listId')
  deleteList(@CurrentAuth() auth: AuthContext, @Param('listId') listId: string) {
    return this.tasks.deleteList(auth, listId)
  }

  // ---------- zadania ----------
  @Get('tasks')
  listTasks(@CurrentAuth() auth: AuthContext, @Query() query: unknown) {
    return this.tasks.listTasks(auth, query)
  }

  @Post('tasks')
  createTask(@CurrentAuth() auth: AuthContext, @Body() body: unknown) {
    return this.tasks.createTask(auth, body)
  }

  @Put('tasks/:taskId')
  updateTask(@CurrentAuth() auth: AuthContext, @Param('taskId') taskId: string, @Body() body: unknown) {
    return this.tasks.updateTask(auth, taskId, body)
  }

  @Delete('tasks/:taskId')
  deleteTask(@CurrentAuth() auth: AuthContext, @Param('taskId') taskId: string) {
    return this.tasks.deleteTask(auth, taskId)
  }
}
