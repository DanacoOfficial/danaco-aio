// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Module } from '@nestjs/common'
import { ToolsController } from './tools.controller.js'

/**
 * Centrum narzędzi — integracja ze sprzętem (druk/skan/OCR) przez agenta lokalnego
 * (powłoka desktop). STUB — protokół agent <-> backend w kolejnych fazach.
 */
@Module({ controllers: [ToolsController] })
export class ToolsModule {}
