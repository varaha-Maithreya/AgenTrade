import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { IPOService } from './ipo.service'
import { IPOController } from './ipo.controller'
import { IPOScheduler } from './ipo.scheduler'
import { PrismaService } from '../../../prisma/prisma.service'

@Module({
  imports: [ConfigModule],
  controllers: [IPOController],
  providers: [IPOService, IPOScheduler, PrismaService],
  exports: [IPOService],
})
export class IPOModule {}
