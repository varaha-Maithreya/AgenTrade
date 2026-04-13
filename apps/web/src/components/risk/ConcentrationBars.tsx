'use client'

import React from 'react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts'

interface ConcentrationBarsProps {
  data: { ticker: string; weight: number }[]
}

export function ConcentrationBars({ data }: ConcentrationBarsProps) {
  if (!data || data.length === 0) {
    return <div className="text-xs text-text-muted italic">No concentration data available.</div>
  }

  // Sort by weight descending
  const sortedData = [...data].sort((a, b) => b.weight - a.weight)

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={sortedData}
          layout="vertical"
          margin={{ top: 5, right: 30, left: 40, bottom: 5 }}
        >
          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#333" />
          <XAxis type="number" hide />
          <YAxis 
            dataKey="ticker" 
            type="category" 
            tick={{ fill: '#888', fontSize: 10 }}
            width={35}
          />
          <Tooltip
            cursor={{ fill: 'transparent' }}
            contentStyle={{ backgroundColor: '#1a1a1a', border: '1px solid #333' }}
            itemStyle={{ color: '#fff' }}
          />
          <Bar dataKey="weight" radius={[0, 4, 4, 0]} barSize={20}>
            {sortedData.map((entry, index) => (
              <Cell 
                key={`cell-${index}`} 
                fill={entry.weight > 15 ? '#ef4444' : entry.weight > 10 ? '#f59e0b' : '#3b82f6'} 
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
