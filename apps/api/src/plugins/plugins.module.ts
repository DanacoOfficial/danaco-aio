import { Module } from '@nestjs/common'
import { PluginsController } from './plugins.controller.js'
import { PluginsService } from './plugins.service.js'
import { PluginKvStore } from './kv.store.js'

/**
 * Host wtyczek/rozszerzeń (platforma — first-party).
 *
 * Dostarcza: rejestr i instalację wtyczek per-tenant (model InstalledPlugin),
 * magazyn KV per-(tenant,plugin) (PluginKvStore) oraz host API wstrzykiwane do
 * wtyczek (host.ts: storage.kv, http.fetch z allowlistą hostów, events, log).
 *
 * Strażniki (AuthGuard/PermissionsGuard) są globalne (CoreModule) — kontroler
 * deklaruje wymagane uprawnienia przez @RequirePermissions('plugins.manage').
 *
 * TODO (third-party): wtyczki zewnętrzne wymagają sandboxa (izolacja procesu/vm,
 * limity zasobów, weryfikacja podpisu). Obecnie wyłącznie first-party (trusted).
 */
@Module({
  controllers: [PluginsController],
  providers: [PluginsService, PluginKvStore],
  exports: [PluginsService],
})
export class PluginsModule {}
