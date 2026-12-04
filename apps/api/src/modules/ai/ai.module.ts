// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Module } from '@nestjs/common'
import { AiController } from './ai.controller.js'
import { ClaudeService } from './claude.service.js'
import { TranslateService } from './translate.service.js'
import { AuditService } from './audit.service.js'
import { RagService } from './rag.service.js'
import { McpServer } from './mcp/server.js'
import { McpController } from './mcp/mcp.controller.js'

/**
 * Moduł AI — integracja z Claude (HTTP Messages API + szkielet serwera MCP)
 * oraz tłumaczeniem (DeepL z fallbackiem na Claude).
 *
 * Wymaga z rdzenia: PrismaService (dla szkieletu MCP scopowanego po tenancie),
 * AppConfig, AuthGuard/PermissionsGuard — dostarczane globalnie przez CoreModule/TenancyModule
 * wpięte przez orkiestrator w app.module.ts.
 *
 * Brak ANTHROPIC_API_KEY NIE wywraca startu — wywołania zwracają 503 'ai_not_configured'.
 */
@Module({
  controllers: [AiController, McpController],
  providers: [ClaudeService, TranslateService, AuditService, RagService, McpServer],
  exports: [ClaudeService, TranslateService, AuditService, RagService, McpServer],
})
export class AiModule {}
