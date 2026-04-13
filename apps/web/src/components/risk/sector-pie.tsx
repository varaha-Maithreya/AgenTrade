'use client'

interface SectorPieProps {
  data: { sector: string; weight: number }[]
}

const COLORS = [
  '#3b82f6', '#22c55e', '#f59e0b', '#ef4444', '#8b5cf6',
  '#ec4899', '#06b6d4', '#84cc16', '#f97316', '#6366f1',
]

export function SectorPieChart({ data }: SectorPieProps) {
  const total = data.reduce((sum, d) => sum + d.weight, 0)
  
  const sortedData = [...data].sort((a, b) => b.weight - a.weight).slice(0, 8)
  
  const radius = 70
  const circumference = 2 * Math.PI * radius
  
  let accumulatedOffset = 0
  
  if (!data.length) {
    return (
      <div className="py-4 text-center">
        <p className="text-xs text-text-muted">Add holdings to see sector breakdown</p>
      </div>
    )
  }

  return (
    <div className="flex items-center gap-4">
      {/* Pie Chart */}
      <div className="relative w-32 h-32 shrink-0">
        <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
          {sortedData.map((item, i) => {
            const percent = (item.weight / total) * 100
            const strokeDasharray = `${(percent / 100) * circumference} ${circumference}`
            const strokeDashoffset = -accumulatedOffset
            accumulatedOffset += (percent / 100) * circumference
            
            return (
              <circle
                key={item.sector}
                cx="50"
                cy="50"
                r={radius}
                fill="none"
                stroke={COLORS[i % COLORS.length]}
                strokeWidth="20"
                strokeDasharray={strokeDasharray}
                strokeDashoffset={strokeDashoffset}
                className="transition-all hover:opacity-80"
              />
            )
          })}
        </svg>
        
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-lg font-bold text-text-primary">{total.toFixed(0)}%</span>
          <span className="text-[10px] text-text-muted">Total</span>
        </div>
      </div>
      
      {/* Legend */}
      <div className="space-y-1.5">
        {sortedData.map((item, i) => (
          <div key={item.sector} className="flex items-center gap-2 text-xs">
            <span 
              className="w-2.5 h-2.5 rounded-full shrink-0" 
              style={{ backgroundColor: COLORS[i % COLORS.length] }}
            />
            <span className="text-text-secondary truncate max-w-[80px]">{item.sector}</span>
            <span className="text-text-primary font-medium ml-auto">{item.weight.toFixed(1)}%</span>
          </div>
        ))}
      </div>
    </div>
  )
}