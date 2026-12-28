import { TradingLoopWorker } from '../trading-loop.worker'

function worker(gatePass: boolean, stance: string | null, env: Record<string, string> = {}) {
  const research = {
    gate: jest.fn().mockResolvedValue({ pass: gatePass, reasons: gatePass ? ['ok'] : ['Held-out Sharpe -0.20.'] }),
    cuesFor: jest.fn().mockResolvedValue(stance ? { stance, score: stance === 'negative' ? -1.2 : 0.8 } : null),
  }
  const config = { get: (k: string) => env[k] }
  const w = new TradingLoopWorker({} as any, {} as any, {} as any, {} as any, config as any, research as any)
  return { w, research }
}

describe('trading loop pre-trade history check', () => {
  it('blocks a buy when the ticker fails the history gate', async () => {
    const { w } = worker(false, null)
    const blocks = await w.preTradeBlocks('XYZ')
    expect(blocks[0]).toMatch(/History check failed/)
  })

  it('blocks a buy when proven cues point down', async () => {
    const { w } = worker(true, 'negative')
    expect((await w.preTradeBlocks('XYZ')).join(' ')).toMatch(/cues point down/)
  })

  it('allows a buy when the gate passes and cues are not negative', async () => {
    const { w } = worker(true, 'positive')
    expect(await w.preTradeBlocks('XYZ')).toEqual([])
  })

  it('can be switched off with TRADING_GATE_ENABLED=false', async () => {
    const { w, research } = worker(false, 'negative', { TRADING_GATE_ENABLED: 'false' })
    expect(await w.preTradeBlocks('XYZ')).toEqual([])
    expect(research.gate).not.toHaveBeenCalled()
  })

  it('treats a failed check as a block, not a pass', async () => {
    const { w, research } = worker(true, null)
    research.gate.mockRejectedValue(new Error('db down'))
    expect((await w.preTradeBlocks('XYZ'))[0]).toMatch(/could not run/)
  })
})
