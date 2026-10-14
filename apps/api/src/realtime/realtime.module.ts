import { Module } from '@nestjs/common'
import { RealtimeController } from './realtime.controller.js'
import { NotificationsService } from './notifications.service.js'
import { SseRegistry } from './sse.registry.js'

/**
 * RealtimeModule — kanał czasu rzeczywistego (SSE) + powiadomienia.
 *
 * - SseRegistry: rejestr otwartych połączeń SSE (Map per tenantId:userId).
 * - NotificationsService: zapis + push powiadomień (eksportowany, by inne moduły
 *   mogły powiadamiać użytkowników).
 * - RealtimeController: GET /api/realtime/stream oraz REST /api/notifications.
 *
 * Trasy za globalnym AuthGuard (CoreModule). Bez nowych zależności — natywne SSE.
 */
@Module({
  controllers: [RealtimeController],
  providers: [SseRegistry, NotificationsService],
  exports: [NotificationsService, SseRegistry],
})
export class RealtimeModule {}
