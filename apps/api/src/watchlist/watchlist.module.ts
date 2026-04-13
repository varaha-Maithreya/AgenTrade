import { Module } from '@nestjs/common'
import { WatchlistService } from './watchlist.service'
import { WatchlistController } from './watchlist.controller'
import { PrismaService } from '../prisma/prisma.service'
import { EntryExitService } from '../entryexit/entryexit.service'

import { PriceModule } from '../prices/price.module'
import { EntryExitModule } from '../entryexit/entryexit.module'

@Module({
  imports: [PriceModule, EntryExitModule],
  controllers: [WatchlistController],
  providers: [WatchlistService],
})
export class WatchlistModule {}