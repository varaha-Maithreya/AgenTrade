import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { promises as fs } from 'fs'
import * as path from 'path'
import { PrismaService } from '../prisma/prisma.service'
import { PriceService } from '../prices/price.service'
import { Bar } from '../quant/backtest-engine'
import {
  CueScore, DailyBar, LabOptions, LabReport, TickerData, buildCues, runSignalLab, scoreToday,
} from './signal-lab'
import { GateResult, evaluateGate } from './trend-gate'

export interface Candidate {
  ticker: string
  gate: GateResult
  cues: CueScore | null
  momentum12_1Pct: number | null
  return1yPct: number | null
  volatilityPct: number | null
  /** Passed the gate and the proven cues are not negative */
  eligible: boolean
  rankScore: number
  notes: string[]
}

const DAY_MS = 86_400_000
const dateKey = (d: Date) => d.toISOString().slice(0, 10)

/**
 * Research lab: tests sentiment and "hidden" cues against history, checks the
 * trend rule ticker by ticker before the paper loop may buy, and ranks growth
 * candidates using only what has passed those tests.
 */
@Injectable()
export class ResearchService {
  private readonly logger = new Logger(ResearchService.name)
  private readonly file: string
  private report: LabReport | null = null
  private loaded = false
  private gateCache = new Map<string, GateResult>()

  constructor(
    private readonly prisma: PrismaService,
    private readonly prices: PriceService,
    private readonly config: ConfigService,
  ) {
    this.file = path.resolve(this.config.get<string>('SIGNAL_LAB_PATH') || path.join(process.cwd(), 'data', 'signal-lab.json'))
  }

  // ── Data loading ────────────────────────────────────────────────────────────

  async loadBars(ticker: string, from?: Date): Promise<DailyBar[]> {
    const rows = await this.prisma.priceHistory.findMany({
      where: { ticker, interval: '1d', ...(from ? { date: { gte: from } } : {}) },
      orderBy: { date: 'asc' },
      select: { date: true, open: true, high: true, low: true, close: true, volume: true },
    })
    const seen = new Set<string>()
    const bars: DailyBar[] = []
    for (const r of rows) {
      const d = dateKey(r.date)
      if (seen.has(d) || !(r.close > 0)) continue
      seen.add(d)
      bars.push({ date: d, open: r.open, high: r.high, low: r.low, close: r.close, volume: r.volume ?? 0 })
    }
    return bars
  }

  async loadTicker(ticker: string, from?: Date): Promise<TickerData> {
    const since = from ?? new Date(0)
    const [bars, articles, insiders, earnings, shorts] = await Promise.all([
      this.loadBars(ticker, from),
      this.prisma.articleCompany.findMany({
        where: { ticker, article: { publishedAt: { gte: since }, sentimentScore: { not: null } } },
        select: { relevanceScore: true, article: { select: { publishedAt: true, sentimentScore: true, sourceReliability: true } } },
      }),
      this.prisma.insiderTransaction.findMany({
        where: { ticker, filingDate: { gte: since }, transactionType: { in: ['buy', 'sell'] }, isOpenMarket: true },
        select: { filingDate: true, insiderName: true, transactionType: true },
      }),
      this.prisma.earningsEvent.findMany({
        where: { ticker, reportDate: { gte: since }, surprisePct: { not: null } },
        select: { reportDate: true, surprisePct: true },
      }),
      this.prisma.darkPoolActivity.findMany({
        where: { ticker, date: { gte: since } },
        select: { date: true, darkPoolPct: true, shortRatio: true },
      }),
    ])
    return {
      ticker,
      bars,
      news: articles.map(a => ({
        date: dateKey(a.article.publishedAt),
        sentiment: Number(a.article.sentimentScore),
        weight: Math.max(0.05, (a.relevanceScore ?? 0.5) * (a.article.sourceReliability ?? 0.7)),
      })),
      insiders: insiders.map(i => ({ date: dateKey(i.filingDate), insider: i.insiderName, side: i.transactionType === 'buy' ? 'BUY' as const : 'SELL' as const })),
      earnings: earnings.map(e => ({ date: dateKey(e.reportDate), surprisePct: Number(e.surprisePct) })),
      shorts: shorts.map(s => ({ date: dateKey(s.date), darkPoolPct: s.darkPoolPct, shortRatio: s.shortRatio })),
    }
  }

  /** Make sure `years` of daily history is stored, downloading only when coverage is short. */
  async ensureHistory(ticker: string, years: number): Promise<string | null> {
    const first = await this.prisma.priceHistory.findFirst({ where: { ticker, interval: '1d' }, orderBy: { date: 'asc' }, select: { date: true } })
    const last = await this.prisma.priceHistory.findFirst({ where: { ticker, interval: '1d' }, orderBy: { date: 'desc' }, select: { date: true } })
    const want = Date.now() - years * 365.25 * DAY_MS
    const fresh = last && Date.now() - last.date.getTime() < 5 * DAY_MS
    if (first && fresh && first.date.getTime() <= want + 30 * DAY_MS) return null
    const res = await this.prices.downloadHistory(ticker, years)
    return res.stored > 0 ? null : `${ticker}: ${res.errors.join('; ') || 'no history found'}`
  }

  // ── Signal lab ─────────────────────────────────────────────────────────────

  async runLab(input: { tickers: string[]; years?: number; benchmark?: string; download?: boolean; options?: LabOptions }) {
    const tickers = [...new Set(input.tickers.map(t => t.toUpperCase().trim()).filter(Boolean))]
    const years = Math.min(Math.max(input.years ?? 10, 2), 30)
    const benchmark = (input.benchmark ?? 'SPY').toUpperCase().trim() || null
    const downloadErrors: string[] = []
    if (input.download !== false) {
      for (const t of [...tickers, ...(benchmark ? [benchmark] : [])]) {
        try {
          const err = await this.ensureHistory(t, years)
          if (err) downloadErrors.push(err)
        } catch (e: any) {
          downloadErrors.push(`${t}: ${e?.message ?? e}`)
        }
      }
    }
    const from = new Date(Date.now() - years * 365.25 * DAY_MS)
    const panel = (await Promise.all(tickers.map(t => this.loadTicker(t, from)))).filter(p => p.bars.length > 300)
    const skipped = tickers.filter(t => !panel.some(p => p.ticker === t))
    const benchBars = benchmark ? await this.loadBars(benchmark, from) : []

    const report = runSignalLab(panel, benchBars.length > 300 ? benchBars : null, input.options)
    report.benchmark = benchBars.length > 300 ? benchmark : null
    if (skipped.length) report.notes.unshift(`Skipped for lack of price history: ${skipped.join(', ')}.`)
    if (downloadErrors.length) report.notes.unshift(`Download problems: ${downloadErrors.join(' | ')}`)
    this.report = report
    this.loaded = true
    await this.save()
    this.logger.log(`Signal lab ran on ${panel.length} tickers; promoted: ${report.promoted.join(', ') || 'none'}`)
    return report
  }

  async getReport(): Promise<LabReport | null> {
    if (!this.loaded) {
      this.loaded = true
      try {
        this.report = JSON.parse(await fs.readFile(this.file, 'utf8')) as LabReport
      } catch {
        this.report = null
      }
    }
    return this.report
  }

  private async save() {
    try {
      await fs.mkdir(path.dirname(this.file), { recursive: true })
      await fs.writeFile(`${this.file}.tmp`, JSON.stringify(this.report), 'utf8')
      await fs.rename(`${this.file}.tmp`, this.file)
    } catch (err: any) {
      this.logger.error(`Could not save signal lab report: ${err?.message ?? err}`)
    }
  }

  /** Today's cue readings for a ticker, combined using only the cues the last lab run promoted. */
  async cuesFor(ticker: string): Promise<CueScore | null> {
    const report = await this.getReport()
    if (!report) return null
    const data = await this.loadTicker(ticker.toUpperCase(), new Date(Date.now() - 2 * 365.25 * DAY_MS))
    if (data.bars.length === 0) return null
    return scoreToday(data, report)
  }

  // ── Pre-trade gate ─────────────────────────────────────────────────────────

  async gate(ticker: string, opts: { refresh?: boolean; download?: boolean } = {}): Promise<GateResult> {
    const t = ticker.toUpperCase()
    const key = `${t}:${dateKey(new Date())}`
    const cached = this.gateCache.get(key)
    if (cached && !opts.refresh) return cached

    if (opts.download !== false) {
      try {
        await this.ensureHistory(t, 10)
      } catch (err: any) {
        this.logger.warn(`History download failed for ${t}: ${err?.message ?? err}`)
      }
    }
    const daily = await this.loadBars(t, new Date(Date.now() - 10.5 * 365.25 * DAY_MS))
    const bars: Bar[] = daily.map(b => ({ date: new Date(`${b.date}T00:00:00Z`), open: b.open, high: b.high, low: b.low, close: b.close }))
    const result = evaluateGate(t, bars, daily.map(b => b.volume))
    for (const k of this.gateCache.keys()) if (k.startsWith(`${t}:`)) this.gateCache.delete(k)
    this.gateCache.set(key, result)
    return result
  }

  // ── Growth candidate screen ────────────────────────────────────────────────

  async candidates(tickers: string[], opts: { download?: boolean } = {}): Promise<{ candidates: Candidate[]; labRunAt: string | null; promotedCues: string[]; notes: string[] }> {
    const report = await this.getReport()
    const unique = [...new Set(tickers.map(t => t.toUpperCase().trim()).filter(Boolean))].slice(0, 50)
    const out: Candidate[] = []
    for (const t of unique) {
      const gate = await this.gate(t, { download: opts.download })
      const data = await this.loadTicker(t, new Date(Date.now() - 2 * 365.25 * DAY_MS))
      const cues = report && data.bars.length ? scoreToday(data, report) : null
      const raw = data.bars.length ? buildCues(data) : null
      const last = data.bars.length - 1
      const mom = raw?.momentum_12_1[last] ?? null
      const closes = data.bars.map(b => b.close)
      const ret1y = last >= 252 ? closes[last] / closes[last - 252] - 1 : null
      let vol: number | null = null
      if (last >= 60) {
        const rs = closes.slice(-61).map((c, i, a) => (i ? Math.log(c / a[i - 1]) : 0)).slice(1)
        const m = rs.reduce((a, b) => a + b, 0) / rs.length
        vol = Math.sqrt(rs.reduce((a, b) => a + (b - m) ** 2, 0) / (rs.length - 1)) * Math.sqrt(252)
      }
      const notes: string[] = []
      if (!cues || cues.score == null) notes.push('No proven sentiment or hidden cues yet; ranked on gate and momentum only.')
      if (cues?.stance === 'negative') notes.push('Proven cues currently point down.')
      const eligible = gate.pass && cues?.stance !== 'negative'
      // Proven cues lead when they exist; momentum breaks ties and fills in when they do not
      const rankScore = (gate.pass ? 10 : 0) + (cues?.score ?? 0) + Math.max(-1, Math.min(1, (mom ?? 0) * 2))
      out.push({
        ticker: t, gate, cues, eligible,
        momentum12_1Pct: mom == null ? null : +(mom * 100).toFixed(1),
        return1yPct: ret1y == null ? null : +(ret1y * 100).toFixed(1),
        volatilityPct: vol == null ? null : +(vol * 100).toFixed(1),
        rankScore: +rankScore.toFixed(3),
        notes,
      })
    }
    out.sort((a, b) => b.rankScore - a.rankScore)
    const notes = [
      'Eligible means the trend rule held up over 10 years including the held-out period, and no proven cue is negative. It is a shortlist to research, not a buy list.',
      'Keep any single stock within the bucket plan’s single-stock limit.',
    ]
    if (!report) notes.unshift('The signal lab has not been run yet, so sentiment and hidden cues are not used. Run it first.')
    return { candidates: out, labRunAt: report?.generatedAt ?? null, promotedCues: report?.promoted ?? [], notes }
  }
}
