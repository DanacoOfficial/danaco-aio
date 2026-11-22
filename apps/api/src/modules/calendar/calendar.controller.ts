// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Body, Controller, Delete, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common'
import { AuthGuard } from '../../tenancy/auth.guard.js'
import { CurrentAuth } from '../../tenancy/current-auth.decorator.js'
import type { AuthContext } from '../../tenancy/types.js'
import { CalendarService } from './calendar.service.js'

/**
 * CalendarController — cienki adapter HTTP nad CalendarService. Trasy pod /api/calendar,
 * za AuthGuard, scopowane przez @CurrentAuth().tenantId (+ userId) — izolacja multi-tenant.
 * Walidacja zod realizowana w serwisie (spójny 400).
 */
@Controller('calendar')
@UseGuards(AuthGuard)
export class CalendarController {
  constructor(private readonly calendar: CalendarService) {}

  @Get('ping')
  ping() {
    return { module: 'calendar', ok: true }
  }

  // ---------- kalendarze ----------
  @Get('calendars')
  listCalendars(@CurrentAuth() auth: AuthContext) {
    return this.calendar.listCalendars(auth)
  }

  @Post('calendars')
  createCalendar(@CurrentAuth() auth: AuthContext, @Body() body: unknown) {
    return this.calendar.createCalendar(auth, body)
  }

  @Put('calendars/:calendarId')
  updateCalendar(
    @CurrentAuth() auth: AuthContext,
    @Param('calendarId') calendarId: string,
    @Body() body: unknown,
  ) {
    return this.calendar.updateCalendar(auth, calendarId, body)
  }

  @Delete('calendars/:calendarId')
  deleteCalendar(@CurrentAuth() auth: AuthContext, @Param('calendarId') calendarId: string) {
    return this.calendar.deleteCalendar(auth, calendarId)
  }

  // ---------- wydarzenia ----------
  @Get('events')
  listEvents(@CurrentAuth() auth: AuthContext, @Query() query: unknown) {
    return this.calendar.listEvents(auth, query)
  }

  @Post('events')
  createEvent(@CurrentAuth() auth: AuthContext, @Body() body: unknown) {
    return this.calendar.createEvent(auth, body)
  }

  @Put('events/:eventId')
  updateEvent(@CurrentAuth() auth: AuthContext, @Param('eventId') eventId: string, @Body() body: unknown) {
    return this.calendar.updateEvent(auth, eventId, body)
  }

  @Delete('events/:eventId')
  deleteEvent(@CurrentAuth() auth: AuthContext, @Param('eventId') eventId: string) {
    return this.calendar.deleteEvent(auth, eventId)
  }
}
