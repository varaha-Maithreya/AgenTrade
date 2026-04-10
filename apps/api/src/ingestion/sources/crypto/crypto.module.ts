import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { CryptoService } from './crypto.service'
import { CryptoController } from './crypto.controller'
import { CryptoScheduler } from './crypto.scheduler'
import { PrismaService } from '../../../prisma/prisma.service'

@Module({
  imports: [ConfigModule],
  controllers: [CryptoController],
  providers: [CryptoService, CryptoScheduler, PrismaService],
  exports: [CryptoService],
})
export class CryptoModule {}
