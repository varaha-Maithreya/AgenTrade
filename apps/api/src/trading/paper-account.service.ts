import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { promises as fs } from 'fs'
import * as path from 'path'
import {
  AccountSnapshot, GuardResult, OrderRequest, RiskLimits,
  checkOrder, equityOf, limitsFromEnv,
} from './risk-guard'

export interface PaperOrder {
  at: string
  side: 'BUY' | 'SELL'
  ticker: string
  shares: number
  price: number
  reason: OrderRequest['reason']
  status: 'filled' | 'rejected'
  notes: string[]
  realizedPnl?: number
}

export interface PaperAccountState extends AccountSnapshot {
  startingCash: number
  /** Trading day (America/New_York) the daily counters belong to */
  day: string
  createdAt: string
  orders: PaperOrder[]
  equityHistory: { date: string; equity: number }[]
}

const SLIPPAGE = 0.0005
const MAX_ORDERS_KEPT = 1000

export const nyDate = (d = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)

/**
 * Simulated brokerage account. It never talks to a broker; it keeps cash,
 * positions and an order log in a JSON file so the paper record survives
 * restarts and can be compared against backtests later.
 */
@Injectable()
export class PaperAccountService {
  private readonly logger = new Logger(PaperAccountService.name)
  private readonly file: string
  readonly limits: RiskLimits
  private state: PaperAccountState | null = null
  private writing: Promise<void> = Promise.resolve()

  constructor(private config: ConfigService) {
    this.file = path.resolve(this.config.get<string>('PAPER_STATE_PATH') || path.join(process.cwd(), 'data', 'paper-account.json'))
    this.limits = limitsFromEnv(key => this.config.get<string>(key))
  }

  private fresh(cash: number): PaperAccountState {
    return {
      cash, startingCash: cash, positions: {}, dayStartEquity: cash, peakEquity: cash,
      tradesToday: 0, killSwitch: this.envKillSwitch(), haltedReason: null,
      day: nyDate(), createdAt: new Date().toISOString(), orders: [], equityHistory: [],
    }
  }

  private envKillSwitch() {
    return String(this.config.get('TRADING_KILL_SWITCH') ?? '').toLowerCase() === 'true'
  }

  async get(): Promise<PaperAccountState> {
    if (this.state) return this.state
    try {
      this.state = JSON.parse(await fs.readFile(this.file, 'utf8')) as PaperAccountState
    } catch {
      this.state = this.fresh(Number(this.config.get('PAPER_STARTING_CASH')) || 10000)
      await this.save()
    }
    // The env kill switch always wins over saved state
    if (this.envKillSwitch()) this.state.killSwitch = true
    return this.state
  }

  private async save() {
    const snapshot = JSON.stringify(this.state, null, 2)
    this.writing = this.writing.then(async () => {
      await fs.mkdir(path.dirname(this.file), { recursive: true })
      const tmp = `${this.file}.tmp`
      await fs.writeFile(tmp, snapshot, 'utf8')
      await fs.rename(tmp, this.file)
    }).catch(err => this.logger.error(`Could not save paper account: ${err?.message ?? err}`))
    await this.writing
  }

  /** Roll daily counters, update peak equity and trip the drawdown halt. */
  async mark(prices: Record<string, number>): Promise<{ equity: number; state: PaperAccountState }> {
    const s = await this.get()
    const equity = equityOf(s, prices)
    const today = nyDate()
    if (s.day !== today) {
      s.day = today
      s.tradesToday = 0
      s.dayStartEquity = equity
    }
    s.peakEquity = Math.max(s.peakEquity, equity)
    const dd = s.peakEquity > 0 ? (s.peakEquity - equity) / s.peakEquity : 0
    if (!s.haltedReason && dd >= this.limits.maxDrawdownPct) {
      s.haltedReason = `drawdown of ${(dd * 100).toFixed(2)}% from peak on ${today}. Review, then reset to resume.`
      this.logger.warn(`Paper trading halted: ${s.haltedReason}`)
    }
    const last = s.equityHistory[s.equityHistory.length - 1]
    if (last?.date === today) last.equity = equity
    else s.equityHistory.push({ date: today, equity })
    await this.save()
    return { equity, state: s }
  }

  async submit(order: OrderRequest, prices: Record<string, number>): Promise<{ order: PaperOrder; guard: GuardResult }> {
    const s = await this.get()
    const fillPrice = order.side === 'BUY' ? order.price * (1 + SLIPPAGE) : order.price * (1 - SLIPPAGE)
    const guard = checkOrder(s, { ...order, price: fillPrice }, prices, this.limits)
    const record: PaperOrder = {
      at: new Date().toISOString(), side: order.side, ticker: order.ticker, shares: order.shares,
      price: Number(fillPrice.toFixed(4)), reason: order.reason,
      status: guard.allowed ? 'filled' : 'rejected', notes: guard.reasons,
    }

    if (guard.allowed) {
      if (order.side === 'BUY') {
        const pos = s.positions[order.ticker]
        const shares = (pos?.shares ?? 0) + order.shares
        const avgPrice = ((pos ? pos.shares * pos.avgPrice : 0) + order.shares * fillPrice) / shares
        s.positions[order.ticker] = {
          ticker: order.ticker, shares, avgPrice,
          stopPrice: avgPrice * (1 - this.limits.stopLossPct),
          openedAt: pos?.openedAt ?? record.at,
        }
        s.cash -= order.shares * fillPrice
      } else {
        const pos = s.positions[order.ticker]
        s.cash += order.shares * fillPrice
        record.realizedPnl = Number(((fillPrice - pos.avgPrice) * order.shares).toFixed(2))
        pos.shares -= order.shares
        if (pos.shares <= 1e-9) delete s.positions[order.ticker]
      }
      s.tradesToday += 1
    }

    s.orders.push(record)
    if (s.orders.length > MAX_ORDERS_KEPT) s.orders.splice(0, s.orders.length - MAX_ORDERS_KEPT)
    await this.save()
    this.logger.log(`Paper ${record.side} ${record.shares} ${record.ticker} @ ${record.price}: ${record.status}${record.notes.length ? ` (${record.notes.join(' ')})` : ''}`)
    return { order: record, guard }
  }

  async setKillSwitch(on: boolean) {
    const s = await this.get()
    if (!on && this.envKillSwitch()) {
      throw new Error('TRADING_KILL_SWITCH=true is set in the environment. Remove it to turn the kill switch off.')
    }
    s.killSwitch = on
    await this.save()
    return s
  }

  /** Start over with fresh cash. Clears the drawdown halt and history. */
  async reset(startingCash?: number) {
    this.state = this.fresh(startingCash && startingCash > 0 ? startingCash : this.state?.startingCash ?? 10000)
    await this.save()
    return this.state
  }
}
