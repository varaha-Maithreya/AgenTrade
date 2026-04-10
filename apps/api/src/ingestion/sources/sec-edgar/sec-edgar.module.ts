import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { SecEdgarService } from './sec-edgar.service'
import { SecEdgarController } from './sec-edgar.controller'
import { PrismaService } from '../../../prisma/prisma.service'

@Module({
  imports: [ConfigModule],
  controllers: [SecEdgarController],
  providers: [SecEdgarService, PrismaService],
  exports: [SecEdgarService],
})
export class SecEdgarModule {}
