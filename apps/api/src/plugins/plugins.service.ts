// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common'
import { PrismaService } from '../core/prisma.service.js'
import type { AuthContext } from '../tenancy/types.js'
import type {
  PluginCapability,
  PluginManifest,
  PluginState,
} from '@danaco-aio/contracts'
// PluginDefinition i PluginSurface to typy autoringu/hosta — pochodzą z SDK
// (SDK stoi na kontraktach; kontrakty nie eksportują definicji wtyczki).
import type { PluginDefinition, PluginSurface } from '@danaco-aio/plugin-sdk'
import { PluginKvStore } from './kv.store.js'
import { buildHostApi, isInProcessExecutionAllowed } from './host.js'

/**
 * Wpis rejestru first-party: jak leniwie załadować definicję wtyczki.
 * Manifest trzymamy synchronicznie (do listowania bez ładowania kodu),
 * a `load()` dynamicznie importuje pakiet wtyczki dopiero gdy potrzebny.
 */
interface FirstPartyEntry {
  manifest: PluginManifest
  load: () => Promise<PluginDefinition>
}

/** Publiczny widok wtyczki dla API (zainstalowana lub dostępna). */
export interface PluginView {
  id: string
  manifest: PluginManifest
  installed: boolean
  state: PluginState | 'available'
  grantedCapabilities: PluginCapability[]
}

/**
 * PluginsService — host wtyczek first-party (per-tenant).
 *
 * Odpowiada za: rejestr dostępnych wtyczek first-party, instalację/włączanie/
 * wyłączanie (model InstalledPlugin), egzekwowanie zgody na zdolności
 * (capabilities) oraz realne uruchamianie hooków wtyczki przez host API.
 *
 * KRYTYCZNE (multi-tenant): KAŻDA operacja scopowana po auth.tenantId.
 * Rekord InstalledPlugin ma @@unique([tenantId, pluginId]).
 */
@Injectable()
export class PluginsService {
  private readonly logger = new Logger(PluginsService.name)

  /**
   * Rejestr wtyczek first-party (zaufanych, dostarczanych z platformą).
   * Manifest jest znany synchronicznie; sam kod ładowany leniwie przez dynamiczny
   * import pakietu — to realnie uruchamia wtyczkę (np. zapis/odczyt KV w onEnable).
   *
   * TODO (third-party): wtyczki zewnętrzne NIE mogą trafiać do tego rejestru
   * w obecnej formie (import in-process = brak sandboxa). Wymagają izolacji
   * (worker/vm/isolate) i osobnego kanału instalacji z weryfikacją podpisu.
   */
  private readonly firstParty: FirstPartyEntry[] = [
    {
      manifest: EXAMPLE_PLUGIN_MANIFEST,
      load: async () => {
        // Dynamiczny import pakietu wtyczki first-party. Eksport domyślny to
        // PluginDefinition zwrócony przez definePlugin(manifest, factory).
        const mod = (await import('@danaco-aio/example-plugin')) as {
          default: PluginDefinition
        }
        return mod.default
      },
    },
  ]

  constructor(
    private readonly prisma: PrismaService,
    private readonly kv: PluginKvStore,
  ) {}

  // ---------- rejestr / wyszukiwanie ----------

  private findFirstParty(pluginId: string): FirstPartyEntry {
    const entry = this.firstParty.find((e) => e.manifest.id === pluginId)
    if (!entry) throw new NotFoundException({ error: 'plugin_not_found' })
    return entry
  }

  /**
   * Brama bezpieczeństwa (R5): blokuje instalację/uruchomienie wtyczek innych niż
   * first-party, dopóki nie ma sandboxa izolującego (docs/PLUGIN-SANDBOX.md).
   * In-process third-party = pełny dostęp require/fs/net poza host API — niedopuszczalne.
   */
  private assertTrusted(manifest: PluginManifest): void {
    if (!isInProcessExecutionAllowed(manifest)) {
      this.logger.warn(`Zablokowano wtyczkę "${manifest.id}" (trust=${manifest.trust}) — brak sandboxa (R5)`)
      throw new BadRequestException({ error: 'untrusted_plugin_blocked' })
    }
  }

  /** Manifesty dostępne w katalogu first-party (bez ładowania kodu). */
  availableManifests(): PluginManifest[] {
    return this.firstParty.map((e) => e.manifest)
  }

  // ---------- lista per-tenant ----------

  /**
   * Lista wtyczek dla tenanta: zainstalowane (z bazy) + pozostałe dostępne
   * first-party (jako 'available'). Zainstalowane mają pierwszeństwo.
   */
  async list(auth: AuthContext): Promise<{ plugins: PluginView[] }> {
    const installed = await this.prisma.installedPlugin.findMany({
      where: { tenantId: auth.tenantId },
      orderBy: { installedAt: 'asc' },
    })
    const installedIds = new Set(installed.map((r) => r.pluginId))

    const fromDb: PluginView[] = installed.map((r) => ({
      id: r.pluginId,
      manifest: r.manifestJson as unknown as PluginManifest,
      installed: true,
      state: r.state as PluginState,
      grantedCapabilities: (r.grantedJson as unknown as PluginCapability[]) ?? [],
    }))

    const available: PluginView[] = this.firstParty
      .filter((e) => !installedIds.has(e.manifest.id))
      .map((e) => ({
        id: e.manifest.id,
        manifest: e.manifest,
        installed: false,
        state: 'available' as const,
        grantedCapabilities: [],
      }))

    return { plugins: [...fromDb, ...available] }
  }

  /** Powierzchnie UI wtyczki (do budowy nawigacji w powłoce frontu). */
  async surfaces(auth: AuthContext, pluginId: string): Promise<{ surfaces: PluginSurface[] }> {
    const manifest = await this.resolveManifest(auth, pluginId)
    const surfaces: PluginSurface[] = (manifest.surfaces ?? []).map((s) => ({
      zone: s.zone,
      entry: s.entry,
      title: s.title,
      icon: s.icon,
    }))
    return { surfaces }
  }

  /**
   * Manifest dla danego pluginId: z rekordu instalacji (jeśli zainstalowany),
   * w przeciwnym razie z katalogu first-party.
   */
  private async resolveManifest(auth: AuthContext, pluginId: string): Promise<PluginManifest> {
    const row = await this.prisma.installedPlugin.findUnique({
      where: { tenantId_pluginId: { tenantId: auth.tenantId, pluginId } },
    })
    if (row) return row.manifestJson as unknown as PluginManifest
    return this.findFirstParty(pluginId).manifest
  }

  // ---------- instalacja ----------

  /**
   * Instalacja wtyczki first-party dla tenanta. Domyślnie przyznaje WSZYSTKIE
   * zdolności z manifestu (first-party = zaufane). UI może później zawęzić zgodę.
   * Stan początkowy: 'installed' (nieaktywna — onEnable wołane dopiero w enable()).
   */
  async install(auth: AuthContext, pluginId: string): Promise<PluginView> {
    const entry = this.findFirstParty(pluginId)
    const manifest = entry.manifest
    this.assertTrusted(manifest)

    const existing = await this.prisma.installedPlugin.findUnique({
      where: { tenantId_pluginId: { tenantId: auth.tenantId, pluginId } },
    })
    if (existing) {
      throw new BadRequestException({ error: 'plugin_already_installed' })
    }

    const granted = [...manifest.capabilities]
    const row = await this.prisma.installedPlugin.create({
      data: {
        tenantId: auth.tenantId,
        pluginId,
        manifestJson: manifest as unknown as object,
        grantedJson: granted as unknown as object,
        state: 'installed',
      },
    })
    this.logger.log(`Zainstalowano wtyczkę "${pluginId}" dla tenanta ${auth.tenantId}`)
    return this.toView(row)
  }

  // ---------- włączanie / wyłączanie ----------

  /**
   * Włącza wtyczkę: ładuje definicję, buduje host API (scoped tenantId+pluginId),
   * tworzy kontekst z FAKTYCZNIE przyznanymi zdolnościami i woła hook onEnable.
   * To realnie uruchamia kod wtyczki (np. licznik w KV).
   */
  async enable(auth: AuthContext, pluginId: string): Promise<PluginView> {
    const row = await this.requireInstalled(auth, pluginId)
    const granted = (row.grantedJson as unknown as PluginCapability[]) ?? []

    const def = await this.findFirstParty(pluginId).load()
    this.assertTrusted(def.manifest)
    this.assertCapabilitiesConsistent(def.manifest, granted)

    try {
      const hooks = await this.invokeFactory(auth.tenantId, def, granted)
      if (hooks.onEnable) await hooks.onEnable()
    } catch (err) {
      await this.prisma.installedPlugin.update({
        where: { tenantId_pluginId: { tenantId: auth.tenantId, pluginId } },
        data: { state: 'error' },
      })
      this.logger.error(`Błąd włączania wtyczki "${pluginId}" (tenant ${auth.tenantId})`, err as Error)
      throw new BadRequestException({ error: 'plugin_enable_failed' })
    }

    const updated = await this.prisma.installedPlugin.update({
      where: { tenantId_pluginId: { tenantId: auth.tenantId, pluginId } },
      data: { state: 'enabled' },
    })
    this.logger.log(`Włączono wtyczkę "${pluginId}" dla tenanta ${auth.tenantId}`)
    return this.toView(updated)
  }

  /** Wyłącza wtyczkę: woła hook onDisable i ustawia stan 'disabled'. */
  async disable(auth: AuthContext, pluginId: string): Promise<PluginView> {
    const row = await this.requireInstalled(auth, pluginId)
    const granted = (row.grantedJson as unknown as PluginCapability[]) ?? []

    try {
      const def = await this.findFirstParty(pluginId).load()
      const hooks = await this.invokeFactory(auth.tenantId, def, granted)
      if (hooks.onDisable) await hooks.onDisable()
    } catch (err) {
      // Błąd onDisable nie blokuje wyłączenia — logujemy i kontynuujemy.
      this.logger.warn(`Błąd onDisable wtyczki "${pluginId}" (tenant ${auth.tenantId}): ${String(err)}`)
    }

    const updated = await this.prisma.installedPlugin.update({
      where: { tenantId_pluginId: { tenantId: auth.tenantId, pluginId } },
      data: { state: 'disabled' },
    })
    this.logger.log(`Wyłączono wtyczkę "${pluginId}" dla tenanta ${auth.tenantId}`)
    return this.toView(updated)
  }

  // ---------- pomocnicze ----------

  /**
   * Buduje host API i kontekst, a następnie woła fabrykę wtyczki.
   * Host API jest scopowane po (tenantId, pluginId); KV przez PluginKvStore.
   */
  private async invokeFactory(
    tenantId: string,
    def: PluginDefinition,
    grantedCapabilities: PluginCapability[],
  ) {
    const host = buildHostApi({
      tenantId,
      manifest: def.manifest,
      grantedCapabilities,
      kv: this.kv,
      logger: this.logger,
    })
    return def.factory({ host, tenantId, grantedCapabilities })
  }

  /**
   * Egzekwuje zgodność zgody: przyznane zdolności muszą być podzbiorem tych,
   * o które wtyczka prosi w manifeście (nie można przyznać więcej, niż żądano).
   */
  private assertCapabilitiesConsistent(
    manifest: PluginManifest,
    granted: PluginCapability[],
  ): void {
    const requested = new Set(manifest.capabilities)
    for (const cap of granted) {
      if (!requested.has(cap)) {
        throw new BadRequestException({ error: 'capability_not_requested', detail: cap })
      }
    }
  }

  private async requireInstalled(auth: AuthContext, pluginId: string) {
    const row = await this.prisma.installedPlugin.findUnique({
      where: { tenantId_pluginId: { tenantId: auth.tenantId, pluginId } },
    })
    if (!row) throw new NotFoundException({ error: 'plugin_not_installed' })
    return row
  }

  private toView(row: {
    pluginId: string
    manifestJson: unknown
    grantedJson: unknown
    state: string
  }): PluginView {
    return {
      id: row.pluginId,
      manifest: row.manifestJson as unknown as PluginManifest,
      installed: true,
      state: row.state as PluginState,
      grantedCapabilities: (row.grantedJson as unknown as PluginCapability[]) ?? [],
    }
  }
}

/**
 * Manifest wtyczki przykładowej — lustro packages/example-plugin/src/manifest.ts.
 * Trzymany lokalnie, by listować katalog first-party BEZ dynamicznego importu kodu
 * (import następuje dopiero przy install/enable). Kształt zgodny z PluginManifest.
 */
const EXAMPLE_PLUGIN_MANIFEST: PluginManifest = {
  id: 'hello-danaco',
  name: 'Witaj, Danaco',
  version: '0.1.0',
  publisher: 'Danaco Group',
  description:
    'Minimalna przykładowa wtyczka pokazująca SDK: panel w powłoce oraz licznik w magazynie KV.',
  trust: 'first-party',
  capabilities: ['ui.surface', 'storage.kv'],
  surfaces: [
    {
      zone: 'module',
      entry: './ui/HelloPanel',
      title: 'Witaj, Danaco',
      icon: 'sparkles',
    },
  ],
  minPlatformVersion: '0.1.0',
}
