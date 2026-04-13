import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { InsiderService } from './insider.service'
import { PrismaService } from '../prisma/prisma.service'

@Module({
  imports:   [ConfigModule],
  providers: [InsiderService],
  exports:   [InsiderService],
})
export class InsiderModule {}