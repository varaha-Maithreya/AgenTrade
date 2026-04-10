import { Controller, Get, Patch, Param, Query } from '@nestjs/common'
import { SignalsService } from './signals.service'

@Controller('api/signals')
export class SignalsController {
  constructor(private signalsService: SignalsService) {}

  // GET http://localhost:3001/api/signals
  // GET http://localhost:3001/api/signals?label=STRONG_BUY&limit=20
  // GET http://localhost:3001/api/signals?ticker=NVDA
  @Get()
  async getSignals(
    @Query('limit')  limit?: string,
    @Query('label')  label?: string,
    @Query('ticker') ticker?: string,
  ) {
    return this.signalsService.getSignals({
      limit:  limit  ? parseInt(limit)  : 50,
      label:  label  || undefined,
      ticker: ticker || undefined,
    })
  }

  // GET http://localhost:3001/api/signals/alerts
  @Get('alerts')
  async getAlerts(
    @Query('unread') unread?: string,
    @Query('limit')  limit?: string,
  ) {
    return this.signalsService.getAlerts({
      unreadOnly: unread === 'true',
      limit:      limit ? parseInt(limit) : 50,
    })
  }

  // PATCH http://localhost:3001/api/signals/alerts/:id/read
  @Patch('alerts/:id/read')
  async markRead(@Param('id') id: string) {
    return this.signalsService.markAlertRead(id)
  }

  // PATCH http://localhost:3001/api/signals/alerts/read-all
  @Patch('alerts/read-all')
  async markAllRead() {
    return this.signalsService.markAllAlertsRead()
  }
}