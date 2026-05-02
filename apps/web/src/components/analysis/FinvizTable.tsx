
'use client'

import { useEffect, useState } from 'react'
import { fetchAPI } from '@/lib/api'

export function FinvizTable({ ticker }: { ticker: string }) {
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetchAPI<any>(`/fundamentals/${ticker}/expanded`)
      .then((res) => {
        setData(res)
        setLoading(false)
      })
      .catch(() => {
        setLoading(false)
      })
  }, [ticker])

  if (loading) return <div className='py-4 text-center text-sm text-text-muted'>Loading deep fundamentals...</div>
  if (!data) return null

  const formatNum = (val: any, suffix = '') => {
    if (val == null) return '-'
    if (typeof val === 'number') {
      if (Math.abs(val) >= 1e9) return (val / 1e9).toFixed(2) + 'B'
      if (Math.abs(val) >= 1e6) return (val / 1e6).toFixed(2) + 'M'
      return val.toFixed(2) + suffix
    }
    return val
  }

  const formatPct = (val: any) => {
    if (val == null) return '-'
    if (typeof val === 'number') return (val * 100).toFixed(2) + '%'
    return val
  }

  const rows = [
    [
      { label: 'Index', value: '-' },
      { label: 'P/E', value: formatNum(data.pe) },
      { label: 'EPS (ttm)', value: formatNum(data.epsTtm) },
      { label: 'Insider Own', value: formatPct(data.insiderOwn) },
      { label: 'Shs Outstand', value: formatNum(data.shsOutstand) },
      { label: 'Perf Week', value: formatPct(data.perfWeek) },
    ],
    [
      { label: 'Market Cap', value: formatNum(data.marketCap) },
      { label: 'Forward P/E', value: formatNum(data.forwardPe) },
      { label: 'EPS next Y', value: formatNum(data.epsNextY) },
      { label: 'Insider Trans', value: formatPct(data.insiderTrans) },
      { label: 'Shs Float', value: formatNum(data.shsFloat) },
      { label: 'Perf Month', value: formatPct(data.perfMonth) },
    ],
    [
      { label: 'Income', value: formatNum(data.income) },
      { label: 'PEG', value: formatNum(data.peg) },
      { label: 'EPS next Q', value: formatNum(data.epsNextQ) },
      { label: 'Inst Own', value: formatPct(data.instOwn) },
      { label: 'Short Float', value: formatPct(data.shortFloat) },
      { label: 'Perf Quarter', value: formatPct(data.perfQuarter) },
    ],
    [
      { label: 'Sales', value: formatNum(data.sales) },
      { label: 'P/S', value: formatNum(data.ps) },
      { label: 'EPS this Y', value: formatPct(data.epsThisY) },
      { label: 'Inst Trans', value: formatPct(data.instTrans) },
      { label: 'Short Ratio', value: formatNum(data.shortRatio) },
      { label: 'Perf Half Y', value: formatPct(data.perfHalfY) },
    ],
    [
      { label: 'Book/sh', value: formatNum(data.bookSh) },
      { label: 'P/B', value: formatNum(data.pb) },
      { label: 'EPS next 5Y', value: formatPct(data.epsNext5Y) },
      { label: 'ROA', value: formatPct(data.roa) },
      { label: 'Short Interest', value: formatNum(data.shortInterest) },
      { label: 'Perf YTD', value: formatPct(data.perfYTD) },
    ],
    [
      { label: 'Cash/sh', value: formatNum(data.cashSh) },
      { label: 'P/C', value: formatNum(data.pc) },
      { label: 'EPS past 3/5Y', value: formatPct(data.epsPast3_5Y) },
      { label: 'ROE', value: formatPct(data.roe) },
      { label: '52W High', value: '-' },
      { label: 'Perf Year', value: formatPct(data.perfYear) },
    ],
    [
      { label: 'Dividend', value: formatNum(data.dividendTtm) },
      { label: 'P/FCF', value: formatNum(data.pfcf) },
      { label: 'EPS Y/Y TTM', value: formatPct(data.epsYyTtm) },
      { label: 'ROIC', value: formatPct(data.roic) },
      { label: '52W Low', value: '-' },
      { label: 'Perf 3Y', value: formatPct(data.perf3Y) },
    ],
    [
      { label: 'Dividend %', value: formatPct(data.dividendYield) },
      { label: 'Quick Ratio', value: formatNum(data.quickRatio) },
      { label: 'Sales Y/Y TTM', value: formatPct(data.salesYyTtm) },
      { label: 'Gross Margin', value: formatPct(data.grossMargin) },
      { label: 'RSI (14)', value: formatNum(data.rsi14) },
      { label: 'Perf 5Y', value: formatPct(data.perf5Y) },
    ],
    [
      { label: 'Employees', value: data.employees },
      { label: 'Current Ratio', value: formatNum(data.currentRatio) },
      { label: 'EPS Q/Q', value: formatPct(data.epsQq) },
      { label: 'Oper. Margin', value: formatPct(data.operMargin) },
      { label: 'SMA20', value: formatPct(data.sma20) },
      { label: 'Perf 10Y', value: formatPct(data.perf10Y) },
    ],
    [
      { label: 'Option/Short', value: data.optionShort },
      { label: 'Debt/Eq', value: formatNum(data.debtEq) },
      { label: 'Sales Q/Q', value: formatPct(data.salesQq) },
      { label: 'Profit Margin', value: formatPct(data.profitMargin) },
      { label: 'SMA50', value: formatPct(data.sma50) },
      { label: 'Volatility', value: formatPct(data.volatility) },
    ],
    [
      { label: 'Sales Surpr', value: formatPct(data.salesSurprise) },
      { label: 'LT Debt/Eq', value: formatNum(data.ltDebtEq) },
      { label: 'Target Price', value: formatNum(data.targetPrice) },
      { label: 'Payout', value: formatPct(data.payoutRatio) },
      { label: 'SMA200', value: formatPct(data.sma200) },
      { label: 'Prev Close', value: formatNum(data.price) },
    ],
    [
      { label: 'EPS Surpr', value: formatPct(data.epsSurprise) },
      { label: 'Beta', value: formatNum(data.beta) },
      { label: 'Rel Volume', value: formatNum(data.relVolume) },
      { label: 'Avg Volume', value: formatNum(data.avgVolume) },
      { label: 'Volume', value: formatNum(data.volume) },
      { label: 'Change', value: formatPct(data.change) },
    ]
  ]

  return (
    <div className='overflow-x-auto rounded-lg border border-white/10 bg-[#0c121e] p-4 font-mono text-[11px] leading-tight'>
      <table className='w-full whitespace-nowrap text-left'>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className='border-b border-white/5 last:border-0'>
              {row.map((cell, j) => (
                <td key={j} className='px-2 py-1'>
                  <span className='text-text-muted mr-2'>{cell.label}</span>
                  <span className='text-white font-medium'>{cell.value}</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}