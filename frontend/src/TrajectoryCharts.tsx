import { useMemo } from 'react'
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { createTrace, format, type SimulationResult } from './model'

export const trajectoryMetrics = [
  { key: 'altitudeM', label: 'Altitude', unit: 'm' },
  { key: 'velocityMps', label: 'Downward velocity', unit: 'm/s' },
  { key: 'accelerationMps2', label: 'Acceleration', unit: 'm/s²' },
] as const

export type TrajectoryMetric = typeof trajectoryMetrics[number]['key']
type Point = { time: number } & Record<string, number | null>

export interface TrajectorySeries {
  label: string
  result: SimulationResult
  styleIndex: number
}

const styles = [
  { color: '#91dfff', dash: undefined, legend: 'solid' },
  { color: '#ffcc8c', dash: '5 4', legend: 'dashed' },
  { color: '#f2cf8b', dash: '2 4', legend: 'dotted' },
]

function chartPoints(series: TrajectorySeries[], metrics: readonly TrajectoryMetric[]) {
  const times = new Set<number>()
  const jumps = new Set<number>()
  const traces = series.map(({ result }) => {
    const { samples, events, summary } = result
    const stride = Math.max(1, Math.ceil(samples.length / 450))
    for (let index = 0; index < samples.length; index += stride) times.add(samples[index].timeS)
    times.add(summary.durationS)
    for (const event of events) {
      times.add(event.timeS)
      if (event.accelerationAfterMps2 !== null) jumps.add(event.timeS)
    }
    return { ...createTrace(result), duration: summary.durationS }
  })
  const charts: Record<TrajectoryMetric, Point[]> = { altitudeM: [], velocityMps: [], accelerationMps2: [] }
  for (const time of [...times].sort((a, b) => a - b)) {
    const values = traces.map(trace => time > trace.duration ? null : trace.sampleAt(time))
    for (const metric of metrics) {
      const point: Point = { time }
      values.forEach((sample, index) => { point['series' + index] = sample?.[metric] ?? null })
      if (metric === 'accelerationMps2' && jumps.has(time)) {
        const before = { ...point }
        values.forEach((sample, index) => {
          const event = traces[index].boundaries.get(time)
          if (sample && event) before['series' + index] = event.accelerationBeforeMps2
        })
        charts[metric].push(before)
      }
      charts[metric].push(point)
    }
  }
  return charts
}

export function TrajectoryCharts({ series, metric }: { series: TrajectorySeries[]; metric?: TrajectoryMetric }) {
  const plots = useMemo(() => metric ? trajectoryMetrics.filter(plot => plot.key === metric) : trajectoryMetrics, [metric])
  const data = useMemo(() => chartPoints(series, plots.map(plot => plot.key)), [plots, series])
  const firstDeployment = series[0].result.summary.deploymentTimeS
  const sharedDeployment = series.every(item => item.result.summary.deploymentTimeS === firstDeployment)
  const markers = sharedDeployment ? [{ time: firstDeployment, color: '#67819e' }] : metric ? [] : series.map(item => ({
    time: item.result.summary.deploymentTimeS, color: styles[item.styleIndex].color,
  }))
  return <>
    <div className="plot-legend">
      {series.map(item => {
        const style = styles[item.styleIndex]
        return <span key={item.styleIndex}><i style={{ borderTop: '3px ' + style.legend + ' ' + style.color }} />{item.label}</span>
      })}
    </div>
    <div className={'plot-panel glass-card' + (metric ? ' experiment-plot' : ' comparison-plots')}>
      {plots.map(plot => <section key={plot.key} className="plot-row" aria-label={plot.label + ' vs. time'}>
        <div><h2>{plot.label}</h2><span className="number">{plot.unit}</span></div>
        <div className="plot-area">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <LineChart data={data[plot.key]} margin={{ top: 10, right: 17, bottom: 0, left: 0 }} accessibilityLayer>
              <CartesianGrid vertical={false} stroke="#293c54" />
              <XAxis dataKey="time" type="number" domain={[0, 'dataMax']} tickFormatter={value => format(Number(value), 0)} tick={{ fill: '#acbdd3', fontSize: 11 }} tickLine={false} />
              <YAxis width={58} tickFormatter={value => format(Number(value), 0)} tick={{ fill: '#acbdd3', fontSize: 11 }} tickLine={false} axisLine={false} />
              {markers.map(({ time, color }) => time !== null && <ReferenceLine key={time} x={time} stroke={color} strokeOpacity={.58} strokeDasharray="3 5" />)}
              {plot.key === 'accelerationMps2' && <ReferenceLine y={0} stroke="#67819e" />}
              <Tooltip contentStyle={{ background: '#121d2b', borderColor: '#374962', color: '#eaf1fc' }} labelStyle={{ color: '#eaf1fc' }} labelFormatter={value => format(Number(value)) + ' s'} formatter={value => format(Number(value)) + ' ' + plot.unit} />
              {series.map((item, index) => <Line
                key={item.styleIndex} type="linear" dataKey={'series' + index} name={item.label}
                stroke={styles[item.styleIndex].color} strokeDasharray={styles[item.styleIndex].dash}
                strokeWidth={2.25} dot={false} activeDot={{ r: 4 }} isAnimationActive={false}
              />)}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>)}
      <div className="chart-axis-label">Elapsed time (s)</div>
    </div>
  </>
}
