// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Module } from '@nestjs/common'
import { TasksController } from './tasks.controller.js'
import { TasksService } from './tasks.service.js'

/**
 * Moduł zadań — listy zadań i zadania (model TaskList/Task).
 * Trasy /api/tasks za globalnym AuthGuard (CoreModule). Wszystko scopowane po tenantId+userId.
 * Statusy: todo | doing | done (doneAt ustawiane przy przejściu na done). Priorytety: low | normal | high.
 */
@Module({
  controllers: [TasksController],
  providers: [TasksService],
  exports: [TasksService],
})
export class TasksModule {}
