import { Module } from '@nestjs/common'
import { WatchlistService } from './watchlist.service'
import { WatchlistController } from './watchlist.controller'
import { PrismaService } from '../prisma/prisma.service'
import { EntryExitService } from '../entryexit/entryexit.service'

@Module({
  controllers: [WatchlistController],
  providers: [WatchlistService, PrismaService, EntryExitService],
})
export class WatchlistModule {}