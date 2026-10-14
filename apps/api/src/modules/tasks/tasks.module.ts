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
