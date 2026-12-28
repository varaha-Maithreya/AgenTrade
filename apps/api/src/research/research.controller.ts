import { BadRequestException, Body, Controller, Get, Param, Post, Query } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import { ResearchService } from './research.service'
import { CUES, LAB_DEFAULTS } from './signal-lab'
import { GATE_RULES } from './trend-gate'

const TICKER = /^[A-Z0-9.\-^=]{1,15}$/

function parseTickers(raw: unknown, max = 50): string[] {
  const list = Array.isArray(raw) ? raw : String(raw ?? '').split(/[\s,]+/)
  const tickers = [...new Set(list.map(t => String(t).toUpperCase().trim()).filter(t => TICKER.test(t)))]
  if (!tickers.length) throw new BadRequestException('tickers is required')
  if (tickers.length > max) throw new BadRequestException(`At most ${max} tickers`)
  return tickers
}

@ApiTags('research')
@Controller('api/research')
export class ResearchController {
  constructor(private readonly research: ResearchService) {}

  @ApiOperation({ summary: 'Cues the lab can test, its pass rules and the gate rules' })
  @Get('cues')
  cues() {
    return { cues: CUES, labRules: LAB_DEFAULTS, gateRules: GATE_RULES }
  }

  @ApiOperation({ summary: 'Test every cue against forward returns on a panel of tickers' })
  @Post('lab/run')
  async runLab(@Body() body: { tickers: string[] | string; years?: number; benchmark?: string; download?: boolean }) {
    const tickers = parseTickers(body.tickers, 40)
    const benchmark = body.benchmark ? String(body.benchmark).toUpperCase().trim() : 'SPY'
    if (!TICKER.test(benchmark)) throw new BadRequestException('invalid benchmark')
    return this.research.runLab({ tickers, years: Number(body.years) || 10, benchmark, download: body.download })
  }

  @ApiOperation({ summary: 'The last signal lab report' })
  @Get('lab')
  async lab() {
    return { report: await this.research.getReport() }
  }

  @ApiOperation({ summary: 'Today’s cue readings for a ticker, combined using only promoted cues' })
  @Get('cues/:ticker')
  async cuesFor(@Param('ticker') ticker: string) {
    const t = ticker.toUpperCase()
    if (!TICKER.test(t)) throw new BadRequestException('invalid ticker')
    return { result: await this.research.cuesFor(t) }
  }

  @ApiOperation({ summary: 'Replay the trend rule over 10 years and say whether the paper loop may buy this ticker' })
  @Get('gate/:ticker')
  async gate(@Param('ticker') ticker: string, @Query('refresh') refresh?: string) {
    const t = ticker.toUpperCase()
    if (!TICKER.test(t)) throw new BadRequestException('invalid ticker')
    return this.research.gate(t, { refresh: refresh === 'true' })
  }

  @ApiOperation({ summary: 'Rank growth candidates by the gate, proven cues and momentum' })
  @Post('candidates')
  async candidates(@Body() body: { tickers: string[] | string; download?: boolean }) {
    return this.research.candidates(parseTickers(body.tickers), { download: body.download })
  }
}
