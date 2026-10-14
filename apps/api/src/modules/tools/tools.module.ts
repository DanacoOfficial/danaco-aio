import { Module } from '@nestjs/common'
import { ToolsController } from './tools.controller.js'

/**
 * Centrum narzędzi — integracja ze sprzętem (druk/skan/OCR) przez agenta lokalnego
 * (powłoka desktop). STUB — protokół agent <-> backend w kolejnych fazach.
 */
@Module({ controllers: [ToolsController] })
export class ToolsModule {}
