// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import 'reflect-metadata'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { NestFactory } from '@nestjs/core'
import { Logger } from '@nestjs/common'
import type { NestExpressApplication } from '@nestjs/platform-express'
import type { Request, Response, NextFunction } from 'express'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'
import { pinoHttp } from 'pino-http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { AppModule } from './app.module.js'
import { AppConfig } from './core/config.service.js'
import { AllExceptionsFilter } from './core/all-exceptions.filter.js'
import { SESSION_COOKIE } from './tenancy/auth.guard.js'

async function bootstrap() {
  // rawBody:true -> req.rawBody (surowe bajty) dla weryfikacji podpisu webhooków Meta
  // (HMAC liczony z DOKŁADNIE oryginalnych bajtów, nie z ponownego JSON.stringify).
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: false,
    rawBody: true,
  })
  const cfg = app.get(AppConfig)
  const logger = new Logger('bootstrap')

  app.set('trust proxy', 1)

  // Structured request logging (pino). Redagujemy ciasteczka/Authorization (bez wycieku sekretów),
  // NIE logujemy ciał. Pomijamy szum health/metrics. status>=500 -> error, >=400 -> warn.
  app.use(
    pinoHttp({
      autoLogging: {
        ignore: (req: IncomingMessage) =>
          req.url === '/health' || req.url === '/metrics' || req.url === '/api/metrics',
      },
      redact: {
        paths: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]'],
        remove: true,
      },
      customLogLevel: (_req: IncomingMessage, res: ServerResponse, err?: Error) =>
        err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
    }),
  )

  // Allowlista hostów/originów (CORS + CSRF) z konfiguracji (APP_HOSTS + APP_ORIGIN).
  const allowedHosts = new Set<string>([...cfg.allowedHosts, 'localhost', '127.0.0.1'])
  const allowedOrigins = new Set<string>([cfg.appOrigin, ...cfg.allowedHosts.map((h) => `https://${h}`)])
  const hostOf = (u?: string | null): string | null => {
    if (!u) return null
    try { return new URL(u).hostname.toLowerCase() } catch { return null }
  }

  // CSP realny (audyt R11) — dopasowany do SPA: zewnętrzne /assets ('self') + Google Fonts.
  app.use(
    helmet({
      crossOriginEmbedderPolicy: false,
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          imgSrc: ["'self'", 'data:', 'https:'],
          connectSrc: ["'self'"],
          frameAncestors: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          objectSrc: ["'none'"],
        },
      },
    }),
  )

  // CORS — jawna allowlista (zamiast braku konfiguracji). Cookies cross-origin tylko z allowlisty.
  app.enableCors({
    origin: (origin, cb) => {
      if (!origin || allowedOrigins.has(origin)) return cb(null, true)
      const h = hostOf(origin)
      cb(null, !!h && allowedHosts.has(h))
    },
    credentials: true,
  })

  app.use(cookieParser())

  // CSRF (audyt R6): cookie sesji jest sameSite=lax. Chronimy mutacje NIOSĄCE cookie sesji —
  // Origin/Referer musi wskazywać dozwolony host. Webhooki Meta (bez cookie) oraz login/rejestracja
  // (jeszcze bez sesji) nie są dotknięte. GET-y pomijamy (nie zmieniają stanu).
  const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (!MUTATING.has(req.method)) return next()
    if (!req.cookies?.[SESSION_COOKIE]) return next()
    const src = hostOf(req.headers.origin) ?? hostOf(req.headers.referer)
    if (src && allowedHosts.has(src)) return next()
    return res.status(403).json({ error: 'csrf_origin' })
  })

  app.setGlobalPrefix('api', { exclude: ['health', 'metrics'] })
  // Walidacja wejscia realizowana przez zod w warstwie serwisow (bez class-validator).
  app.useGlobalFilters(new AllExceptionsFilter())

  // Serwowanie zbudowanego frontendu (SPA) z apps/web/dist — staging samowystarczalny.
  const here = path.dirname(fileURLToPath(import.meta.url))
  const webDist = path.resolve(here, '../../web/dist')
  if (fs.existsSync(path.join(webDist, 'index.html'))) {
    // Zasoby z hashem w nazwie (assets/*) sa niezmienne -> cache na rok.
    app.useStaticAssets(webDist, {
      setHeaders: (res, p) => {
        if (p.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
        } else {
          res.setHeader('Cache-Control', 'no-store, must-revalidate')
        }
      },
    })
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.method !== 'GET' || req.path.startsWith('/api') || req.path === '/health' || req.path === '/metrics') return next()
      if (path.extname(req.path)) return next() // pliki statyczne obsluzone wyzej
      // index.html (powloka SPA) NIGDY z cache — inaczej stary bundle (stale hash) zostaje w przegladarce.
      res.setHeader('Cache-Control', 'no-store, must-revalidate')
      res.sendFile(path.join(webDist, 'index.html'))
    })
    logger.log(`SPA serwowane z ${webDist}`)
  } else {
    logger.warn('Brak apps/web/dist — frontend nie bedzie serwowany (zbuduj: pnpm --filter @danaco-aio/web build)')
  }

  // twarde przechwycenie awarii procesu (audyt: brak tego = realny crash)
  process.on('unhandledRejection', (r) => logger.error(`unhandledRejection: ${String(r)}`))
  process.on('uncaughtException', (e) => logger.error(`uncaughtException: ${e?.message}`, e?.stack))

  // LISTEN_HOST zaweza nasluch (produkcja: 127.0.0.1 za Caddy, audyt 07.10.2026);
  // bez zmiennej Nest slucha na wszystkich interfejsach (tor kontenerowy).
  const host = process.env.LISTEN_HOST || undefined
  await app.listen(cfg.port, host as string, () =>
    logger.log(`Danaco AiO API ${host ?? '*'}:${cfg.port} env=${cfg.env} v${cfg.version}`),
  )
}
bootstrap()
