import { Controller, Get } from '@nestjs/common'
import { DataSourceManager } from './data-source.manager'

@Controller('api/data-sources')
export class DataSourceController {
  constructor(private readonly manager: DataSourceManager) {}

  @Get('status')
  getStatus() {
    return this.manager.getStatus()
  }
}
