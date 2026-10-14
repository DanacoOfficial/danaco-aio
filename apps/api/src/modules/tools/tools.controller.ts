import { Controller, Get } from '@nestjs/common'

@Controller('tools')
export class ToolsController {
  @Get('ping')
  ping() {
    return { module: 'tools', ok: true, capabilities: ['scan', 'print', 'ocr'], requiresAgent: true }
  }
}
