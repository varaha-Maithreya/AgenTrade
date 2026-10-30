import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { PriceService } from '../prices/price.service'
import { Bar, RebalanceFrequency, equityMetrics, simulatePortfolio, dateKey } from '../quant/backtest-engine'
import { BUCKET_TEMPLATES, Bucket, analyzePlan, normalizeBuckets, planWeights, validateBuckets } from './buckets.logic'

export interface SavePlanInput {
  name: string
  buckets: Bucket[]
  cash?: number
}

@Injectable()
export class BucketsService {
  constructor(
    private prisma: PrismaService,
    private prices: PriceService,
  ) {}

  templates() {
    return BUCKET_TEMPLATES
  }

  async list(userId: string) {
    return this.prisma.userBucketPlan.findMany({ where: { userId }, orderBy: { updatedAt: 'desc' } })
  }

  private async get(userId: string, id: string) {
    const plan = await this.prisma.userBucketPlan.findFirst({ where: { id, userId } })
    if (!plan) throw new NotFoundException('Bucket plan not found')
    return { ...plan, buckets: plan.buckets as unknown as Bucket[] }
  }

  async save(userId: string, input: SavePlanInput) {
    const name = String(input?.name || '').trim()
    if (!name) throw new BadRequestException('Give the plan a name')
    const buckets = normalizeBuckets(input.buckets ?? [])
    const errors = validateBuckets(buckets)
    if (errors.length) throw new BadRequestException(errors.join(' '))
    const cash = Math.max(Number(input.cash) || 0, 0)
    return this.prisma.userBucketPlan.upsert({
      where: { userId_name: { userId, name } },
      create: { userId, name, buckets: buckets as any, cash },
      update: { buckets: buckets as any, cash },
    })
  }

  async remove(userId: string, id: string) {
    await this.get(userId, id)
    await this.prisma.userBucketPlan.delete({ where: { id } })
    return { deleted: id }
  }

  /** Compare the plan with the user's real holdings, valued at the latest quotes. */
  async analyze(userId: string, id: string, newMoney?: number) {
    const plan = await this.get(userId, id)
    const holdings = await this.prisma.userPortfolioHolding.findMany({
      where: { userId },
      include: { company: { include: { quotes: { orderBy: { fetchedAt: 'desc' }, take: 1 } } } },
    })
    const missingPrice: string[] = []
    const valued = holdings.map(h => {
      const price = h.company.quotes[0]?.price ?? null
      const qty = h.quantity ?? 0
      if (price == null && qty > 0) missingPrice.push(h.ticker)
      // Without a live quote, fall back to cost so the holding still counts
      const value = qty * (price ?? h.avgCost ?? 0)
      return { ticker: h.ticker, value }
    })
    const result = analyzePlan(plan.buckets, valued, { cash: plan.cash, newMoney })
    if (missingPrice.length) result.warnings.push(`No live quote for ${missingPrice.join(', ')}; valued at cost.`)
    if (holdings.length === 0) result.warnings.push('No holdings in your portfolio yet. Add them on the Portfolio page to see how the plan compares.')
    return { plan, ...result }
  }

  /**
   * Backtest the plan's target mix (not your current holdings) against SPY,
   * with optional calendar rebalancing. Cash earns nothing.
   */
  async backtest(userId: string, id: string, opts: { years?: number; rebalance?: RebalanceFrequency; initialCapital?: number }) {
    const plan = await this.get(userId, id)
    const years = Math.min(Math.max(Number(opts.years) || 10, 1), 30)
    const rebalance: RebalanceFrequency = ['none', 'monthly', 'quarterly', 'yearly'].includes(String(opts.rebalance))
      ? (opts.rebalance as RebalanceFrequency) : 'quarterly'
    const initialCapital = Number(opts.initialCapital) > 0 ? Number(opts.initialCapital) : 10_000

    const end = new Date()
    const start = new Date(Date.UTC(end.getUTCFullYear() - years, end.getUTCMonth(), end.getUTCDate()))
    const weights = planWeights(plan.buckets)
    const tickers = [...new Set([...Object.keys(weights).filter(t => t !== 'CASH'), 'SPY'])]

    const barsByTicker: Record<string, Bar[]> = {}
    const warnings: string[] = []
    for (const t of tickers) {
      await this.prices.ensurePriceData(t, { startDate: start, endDate: end, interval: '1d' }).catch(() => null)
      const rows = await this.prisma.priceHistory.findMany({
        where: { ticker: t, interval: '1d', date: { gte: start, lte: end } },
        orderBy: { date: 'asc' },
        select: { date: true, open: true, high: true, low: true, close: true },
      })
      const byDay = new Map<string, Bar>()
      for (const r of rows) if (r.close > 0) byDay.set(dateKey(r.date), { date: new Date(`${dateKey(r.date)}T00:00:00Z`), open: r.open, high: r.high, low: r.low, close: r.close })
      barsByTicker[t] = [...byDay.values()]
      if (barsByTicker[t].length < 2) warnings.push(`No price history for ${t}; it was left out.`)
    }

    const anchor = barsByTicker.SPY?.length ? barsByTicker.SPY : Object.values(barsByTicker).find(b => b.length) ?? []
    if (weights.CASH) barsByTicker.CASH = anchor.map(b => ({ date: b.date, open: 1, high: 1, low: 1, close: 1 }))

    const planWeightsAvailable = Object.fromEntries(Object.entries(weights).filter(([t]) => (barsByTicker[t]?.length ?? 0) >= 2))
    const sim = simulatePortfolio(barsByTicker, planWeightsAvailable, { initialCapital, rebalance })
    // Allow a week for weekends and holidays before calling the start late
    if (sim.startDate && Date.parse(sim.startDate) - start.getTime() > 7 * 86_400_000) {
      warnings.push(`History only overlaps from ${sim.startDate}, set by the youngest ticker in the plan.`)
    }
    const spySim = simulatePortfolio(
      { SPY: (barsByTicker.SPY ?? []).filter(b => !sim.startDate || dateKey(b.date) >= sim.startDate) },
      { SPY: 1 }, { initialCapital },
    )

    const round = (m: ReturnType<typeof equityMetrics>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, Number(v.toFixed(2))]))
    return {
      planId: plan.id,
      years,
      rebalance,
      weights: planWeightsAvailable,
      plan: { ...round(equityMetrics(sim.equity, initialCapital)), equityCurve: sim.equity },
      spy: { ...round(equityMetrics(spySim.equity, initialCapital)), equityCurve: spySim.equity },
      warnings,
    }
  }
}
