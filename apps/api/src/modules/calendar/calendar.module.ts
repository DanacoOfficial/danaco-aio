// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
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
