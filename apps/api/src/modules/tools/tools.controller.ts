// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Controller, Get } from '@nestjs/common'

@Controller('tools')
export class ToolsController {
  @Get('ping')
  ping() {
    return { module: 'tools', ok: true, capabilities: ['scan', 'print', 'ocr'], requiresAgent: true }
  }
}
