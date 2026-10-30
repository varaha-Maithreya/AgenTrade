import { promises as fs } from 'fs'
import * as os from 'os'
import * as path from 'path'
import { ConfigService } from '@nestjs/config'
import { PaperAccountService } from '../paper-account.service'

describe('PaperAccountService', () => {
  let dir: string
  const make = (env: Record<string, string> = {}) =>
    new PaperAccountService({ get: (k: string) => ({ PAPER_STATE_PATH: path.join(dir, 'acct.json'), PAPER_STARTING_CASH: '10000', ...env })[k] } as unknown as ConfigService)

  beforeEach(async () => { dir = await fs.mkdtemp(path.join(os.tmpdir(), 'paper-')) })
  afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }) })

  it('fills a buy and a sell, tracking cash, stop and realised P&L', async () => {
    const acct = make()
    const buy = await acct.submit({ side: 'BUY', ticker: 'AAA', shares: 9, price: 100, reason: 'rule' }, { AAA: 100 })
    expect(buy.order.status).toBe('filled')
    const s = await acct.get()
    expect(s.positions.AAA.shares).toBe(9)
    expect(s.positions.AAA.stopPrice).toBeCloseTo(s.positions.AAA.avgPrice * 0.92, 6)

    const sell = await acct.submit({ side: 'SELL', ticker: 'AAA', shares: 9, price: 110, reason: 'rule' }, { AAA: 110 })
    expect(sell.order.realizedPnl).toBeGreaterThan(80)
    expect((await acct.get()).positions.AAA).toBeUndefined()
  })

  it('records rejected orders without changing the account', async () => {
    const acct = make()
    const r = await acct.submit({ side: 'BUY', ticker: 'AAA', shares: 50, price: 100, reason: 'rule' }, { AAA: 100 })
    expect(r.order.status).toBe('rejected')
    expect((await acct.get()).cash).toBe(10000)
  })

  it('persists state across instances', async () => {
    await make().submit({ side: 'BUY', ticker: 'AAA', shares: 5, price: 100, reason: 'rule' }, { AAA: 100 })
    expect((await make().get()).positions.AAA.shares).toBe(5)
  })

  it('halts on drawdown and only a reset clears it', async () => {
    const acct = make()
    await acct.submit({ side: 'BUY', ticker: 'AAA', shares: 9, price: 100, reason: 'rule' }, { AAA: 100 })
    await acct.mark({ AAA: 100 })
    const s = await acct.get()
    s.peakEquity = 20_000
    await acct.mark({ AAA: 100 })
    expect((await acct.get()).haltedReason).toMatch(/drawdown/)
    expect((await acct.reset()).haltedReason).toBeNull()
  })

  it('cannot turn the kill switch off while the env forces it on', async () => {
    const acct = make({ TRADING_KILL_SWITCH: 'true' })
    expect((await acct.get()).killSwitch).toBe(true)
    await expect(acct.setKillSwitch(false)).rejects.toThrow(/TRADING_KILL_SWITCH/)
  })
})
