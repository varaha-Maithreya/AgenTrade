import { Controller, Post, Get } from '@nestjs/common'
import { SectorSyncService } from './sector-sync.service'

@Controller('admin/sector-sync')
export class SectorSyncController {
  constructor(private readonly sectorSync: SectorSyncService) {}

  /**
   * POST /api/admin/sector-sync/run
   * Manually triggers a full sector company sync from FMP.
   */
  @Post('run')
  async triggerSync() {
    const result = await this.sectorSync.syncAll()
    return { ok: true, ...result }
  }

  /**
   * GET /api/admin/sector-sync/status
   * Returns the mapping of sector slugs → FMP query configs (for inspection).
   */
  @Get('status')
  getStatus() {
    return { message: 'Use POST /api/admin/sector-sync/run to trigger a sync' }
  }
}
