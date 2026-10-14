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
