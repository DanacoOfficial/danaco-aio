// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Controller, Get, Param, Post, UseGuards } from '@nestjs/common'
import { AuthGuard } from '../tenancy/auth.guard.js'
import {
  CurrentAuth,
  PermissionsGuard,
  RequirePermissions,
} from '../tenancy/current-auth.decorator.js'
import type { AuthContext } from '../tenancy/types.js'
import { PluginsService } from './plugins.service.js'

/**
 * PluginsController — cienki adapter HTTP nad PluginsService (trasy pod /api/plugins).
 * Za AuthGuard + PermissionsGuard (globalne strażniki z CoreModule rejestrujemy
 * jawnie tu, by deklaratywne @RequirePermissions działały na tym kontrolerze).
 * Wszystkie operacje scopowane przez @CurrentAuth().tenantId (izolacja multi-tenant).
 * Zmiany (install/enable/disable) wymagają uprawnienia 'plugins.manage'.
 */
@Controller('plugins')
@UseGuards(AuthGuard, PermissionsGuard)
export class PluginsController {
  constructor(private readonly plugins: PluginsService) {}

  @Get('ping')
  ping() {
    return { module: 'plugins', ok: true }
  }

  /** Lista wtyczek: zainstalowane (per-tenant) + dostępne first-party. */
  @Get()
  list(@CurrentAuth() auth: AuthContext) {
    return this.plugins.list(auth)
  }

  /** Powierzchnie UI wtyczki (do nawigacji powłoki). */
  @Get(':id/surfaces')
  surfaces(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.plugins.surfaces(auth, id)
  }

  /** Instalacja wtyczki first-party dla tenanta. */
  @Post(':id/install')
  @RequirePermissions('plugins.manage')
  install(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.plugins.install(auth, id)
  }

  /** Włączenie wtyczki (uruchamia hook onEnable przez host API). */
  @Post(':id/enable')
  @RequirePermissions('plugins.manage')
  enable(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.plugins.enable(auth, id)
  }

  /** Wyłączenie wtyczki (uruchamia hook onDisable). */
  @Post(':id/disable')
  @RequirePermissions('plugins.manage')
  disable(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.plugins.disable(auth, id)
  }
}
