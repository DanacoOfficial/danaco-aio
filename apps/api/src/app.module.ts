// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Module } from '@nestjs/common'
import { CoreModule } from './core/core.module.js'
import { AuthModule } from './auth/auth.module.js'
import { MailModule } from './modules/mail/mail.module.js'
import { ChannelsModule } from './modules/channels/channels.module.js'
import { AiModule } from './modules/ai/ai.module.js'
import { ToolsModule } from './modules/tools/tools.module.js'
import { PluginsModule } from './plugins/plugins.module.js'
import { JobsModule } from './jobs/jobs.module.js'
import { CalendarModule } from './modules/calendar/calendar.module.js'
import { ContactsModule } from './modules/contacts/contacts.module.js'
import { TasksModule } from './modules/tasks/tasks.module.js'
import { RealtimeModule } from './realtime/realtime.module.js'

/**
 * Modularny monolit Danaco AiO. Każdy moduł ma własne granice (kontroler/serwis/uprawnienia).
 * Nowe strefy (kalendarz, kontakty, zadania, przeglądarka, hub) dochodzą tu jako kolejne moduły.
 */
@Module({
  imports: [
    CoreModule,
    JobsModule,
    AuthModule,
    MailModule,
    ChannelsModule,
    AiModule,
    ToolsModule,
    PluginsModule,
    CalendarModule,
    ContactsModule,
    TasksModule,
    RealtimeModule,
  ],
})
export class AppModule {}
