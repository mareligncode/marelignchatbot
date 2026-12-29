import { useMemo, useState } from 'react'

/**
 * Zero-dependency SVG charts branded with #07324f (max) & #fbad18 (mini).
 */

export function RequestsDonutChart({ newCount = 0, contactedCount = 0, closedCount = 0 }) {
  const total = newCount + contactedCount + closedCount
  const radius = 54
  const circumference = 2 * Math.PI * radius

  const segments = [
    { label: 'New', value: newCount, color: '#fbad18' },
    { label: 'Contacted', value: contactedCount, color: '#38bdf8' },
    { label: 'Closed', value: closedCount, color: '#22c55e' },
  ]

  let cumulativeOffset = 0

  return (
    <div className="donut-wrap">
      <svg className="donut-svg" viewBox="0 0 140 140" role="img" aria-label="Client requests breakdown">
        <circle
          cx="70"
          cy="70"
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="16"
        />
        {total > 0 &&
          segments.map((seg) => {
            if (seg.value === 0) return null
            const dash = (seg.value / total) * circumference
            const dashArray = `${dash} ${circumference - dash}`
            const dashOffset = -cumulativeOffset
            cumulativeOffset += dash
            return (
              <circle
                key={seg.label}
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth="16"
                strokeDasharray={dashArray}
                strokeDashoffset={dashOffset}
                transform="rotate(-90 70 70)"
                strokeLinecap="butt"
              />
            )
          })}
        <text
          x="70"
          y="67"
          textAnchor="middle"
          fill="#f3f7fb"
          fontSize="26"
          fontWeight="800"
        >
          {total}
        </text>
        <text
          x="70"
          y="85"
          textAnchor="middle"
          fill="#8fa9be"
          fontSize="11"
          fontWeight="600"
        >
          TOTAL
        </text>
      </svg>

      <div className="donut-legend">
        {segments.map((seg) => {
          const pct = total > 0 ? Math.round((seg.value / total) * 100) : 0
          return (
            <div key={seg.label} className="legend-row">
              <span className="legend-left">
                <span className="legend-swatch" style={{ background: seg.color }} />
                {seg.label}
              </span>
              <strong>
                {seg.value} <span style={{ color: '#8fa9be', fontWeight: 500 }}>({pct}%)</span>
              </strong>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function ActivityBarChart({ logs = [] }) {
  const [baseTimestamp] = useState(() => {
    const d = new Date()
    d.setHours(0, 0, 0, 0)
    return d.getTime()
  })

  const days = useMemo(() => {
    const buckets = []
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(baseTimestamp)
      d.setDate(d.getDate() - i)
      buckets.push({
        key: d.toISOString().slice(0, 10),
        label: d.toLocaleDateString('en-US', { weekday: 'short' }),
        count: 0,
      })
    }

    for (const log of logs) {
      if (!log.createdAt) continue
      const key = new Date(log.createdAt).toISOString().slice(0, 10)
      const bucket = buckets.find((d) => d.key === key)
      if (bucket) bucket.count += 1
    }
    return buckets
  }, [baseTimestamp, logs])

  const maxCount = Math.max(1, ...days.map((d) => d.count))
  const chartW = 420
  const chartH = 155
  const padTop = 20
  const padBottom = 26
  const barAreaH = chartH - padTop - padBottom
  const slotW = chartW / days.length
  const barW = 28

  return (
    <svg className="chart-svg" viewBox={`0 0 ${chartW} ${chartH}`} role="img" aria-label="7-day bot activity">
      <defs>
        <linearGradient id="brandBarGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fbad18" />
          <stop offset="100%" stopColor="#0e4c75" />
        </linearGradient>
      </defs>

      {/* Subtle baseline */}
      <line
        x1="8"
        y1={chartH - padBottom}
        x2={chartW - 8}
        y2={chartH - padBottom}
        stroke="rgba(255,255,255,0.12)"
        strokeWidth="1"
      />

      {days.map((day, idx) => {
        const h = day.count > 0 ? Math.max(8, (day.count / maxCount) * barAreaH) : 4
        const x = idx * slotW + (slotW - barW) / 2
        const y = chartH - padBottom - h
        return (
          <g key={day.key}>
            <rect
              x={x}
              y={y}
              width={barW}
              height={h}
              rx="6"
              fill={day.count > 0 ? 'url(#brandBarGrad)' : 'rgba(255,255,255,0.08)'}
            />
            {day.count > 0 && (
              <text
                x={x + barW / 2}
                y={y - 6}
                textAnchor="middle"
                fill="#fbad18"
                fontSize="11"
                fontWeight="700"
              >
                {day.count}
              </text>
            )}
            <text
              x={x + barW / 2}
              y={chartH - 8}
              textAnchor="middle"
              fill="#8fa9be"
              fontSize="11"
              fontWeight="600"
            >
              {day.label}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
