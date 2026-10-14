import { Global, Module } from '@nestjs/common'
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core'
import { AppConfig } from './config.service.js'
import { PrismaService } from './prisma.service.js'
import { CryptoService } from './crypto.service.js'
import { HealthController } from './health.controller.js'
import { MetricsService } from './metrics.service.js'
import { MetricsInterceptor } from './metrics.interceptor.js'
import { AuthGuard } from '../tenancy/auth.guard.js'
import { PermissionsGuard } from '../tenancy/current-auth.decorator.js'

/**
 * Moduł rdzenia — globalny: config, baza, krypto oraz guardy tenancy (AuthGuard/PermissionsGuard)
 * dostępne we wszystkich modułach, aby @UseGuards w kontrolerach rozwiązywały się przez DI
 * bez powielania providerów w każdym module.
 *
 * AuthGuard rejestrowany dodatkowo jako APP_GUARD (globalny, secure-by-default): każda trasa
 * wymaga sesji, o ile nie ma @Public(). useExisting -> ta sama instancja co w @UseGuards.
 */
@Global()
@Module({
  providers: [
    AppConfig,
    PrismaService,
    CryptoService,
    MetricsService,
    AuthGuard,
    PermissionsGuard,
    { provide: APP_GUARD, useExisting: AuthGuard },
    { provide: APP_INTERCEPTOR, useClass: MetricsInterceptor },
  ],
  controllers: [HealthController],
  exports: [AppConfig, PrismaService, CryptoService, MetricsService, AuthGuard, PermissionsGuard],
})
export class CoreModule {}
