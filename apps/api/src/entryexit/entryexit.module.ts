import { Module } from '@nestjs/common'
import { EntryExitService } from './entryexit.service'
@Module({
  providers: [EntryExitService],
  exports:   [EntryExitService],
})
export class EntryExitModule {}