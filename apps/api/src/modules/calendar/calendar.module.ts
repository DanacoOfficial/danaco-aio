import { Module } from '@nestjs/common'
import { CalendarController } from './calendar.controller.js'
import { CalendarService } from './calendar.service.js'

/**
 * Moduł kalendarza — kalendarze i wydarzenia (model Calendar/CalendarEvent).
 * Trasy /api/calendar za globalnym AuthGuard (CoreModule). Wszystko scopowane po tenantId+userId.
 * Powtórzenia: przechowywany iCal RRULE; MVP rozwija proste DAILY/WEEKLY do instancji w zakresie.
 */
@Module({
  controllers: [CalendarController],
  providers: [CalendarService],
  exports: [CalendarService],
})
export class CalendarModule {}
