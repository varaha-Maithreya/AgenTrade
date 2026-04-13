import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { DataSourceManager } from './data-source.manager'
import { DataSourceController } from './data-source.controller'

@Module({
  imports: [ConfigModule],
  controllers: [DataSourceController],
  providers: [DataSourceManager],
  exports: [DataSourceManager],
})
export class DataSourceModule {}
