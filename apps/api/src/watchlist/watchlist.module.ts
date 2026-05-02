import { Module } from '@nestjs/common'
import { WatchlistService } from './watchlist.service'
import { WatchlistController } from './watchlist.controller'
import { EntryExitService } from '../entryexit/entryexit.service'

import { PriceModule } from '../prices/price.module'
import { EntryExitModule } from '../entryexit/entryexit.module'
import { AuthModule } from '../auth/auth.module'

@Module({
  imports: [PriceModule, EntryExitModule, AuthModule],
  controllers: [WatchlistController],
  providers: [WatchlistService],
})
export class WatchlistModule {}