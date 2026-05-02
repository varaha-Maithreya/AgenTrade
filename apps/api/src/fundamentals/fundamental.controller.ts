import { Controller, Get, Param } from '@nestjs/common'
import { FundamentalService } from './fundamental.service'

@Controller('api/fundamentals')
export class FundamentalController {
  constructor(private readonly fundamentalService: FundamentalService) {}

  @Get(':ticker/expanded')
  async getExpandedFundamentals(@Param('ticker') ticker: string) {
    return this.fundamentalService.getExpandedFundamentals(ticker)
  }
}
