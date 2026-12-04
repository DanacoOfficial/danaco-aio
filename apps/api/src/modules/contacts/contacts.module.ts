// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Module } from '@nestjs/common'
import { ContactsController } from './contacts.controller.js'
import { ContactsService } from './contacts.service.js'

/**
 * Moduł Kontakty / CRM — kontakty współdzielone w obrębie tenanta (model Contact).
 * Trasy /api/contacts za globalnym AuthGuard (CoreModule). Wszystko scopowane po tenantId.
 * Import/eksport vCard 3.0/4.0 własnym parserem (bez nowych zależności).
 */
@Module({
  controllers: [ContactsController],
  providers: [ContactsService],
  exports: [ContactsService],
})
export class ContactsModule {}
