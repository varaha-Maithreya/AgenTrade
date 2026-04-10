import { Module } from '@nestjs/common'
import { StreamController } from './stream.controller'
import { PrismaService } from '../prisma/prisma.service'

@Module({
  controllers: [StreamController],
  providers:   [PrismaService],
})
export class StreamModule {}
