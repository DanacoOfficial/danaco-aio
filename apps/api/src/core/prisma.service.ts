import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common'
import { PrismaClient } from '@prisma/client'

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name)

  async onModuleInit() {
    try {
      await this.$connect()
      this.logger.log('Połączono z PostgreSQL')
    } catch (e) {
      this.logger.error('Brak połączenia z PostgreSQL', e as Error)
      throw e
    }
  }

  async onModuleDestroy() {
    await this.$disconnect()
  }
}
