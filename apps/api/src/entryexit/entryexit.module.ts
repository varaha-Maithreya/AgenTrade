import { Module } from '@nestjs/common'
import { EntryExitService } from './entryexit.service'
import { PrismaService } from '../prisma/prisma.service'

@Module({
  providers: [EntryExitService, PrismaService],
  exports:   [EntryExitService],
})
export class EntryExitModule {}