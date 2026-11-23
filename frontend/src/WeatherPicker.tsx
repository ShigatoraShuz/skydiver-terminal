import { useEffect, useState } from 'react'
import type { Scenario } from './model'

interface Level {
  heightMslM: number
  heightAboveStationM: number
  airDensityKgM3: number
  temperatureC: number
  windSpeedMps: number
  windFromDegrees: number
}
interface Weather {
  dataset: string
  sourceUrl: string
  station: { name: string; id: string; elevationM: number }
  soundings: { id: string; observedAt: string; withinFiveYears: boolean; levels: Level[] }[]
}

export function WeatherPicker({ onApply }: { onApply: (density: number, wind: number, reference: NonNullable<Scenario['weatherReference']>, label: string) => void }) {
  const [data, setData] = useState<Weather | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [observation, setObservation] = useState('')
  const [index, setIndex] = useState(0)
  const [heading, setHeading] = useState('0')
  const [recentOnly, setRecentOnly] = useState(false)
  const sounding = data?.soundings.find(s => s.id === observation)
  const level = sounding?.levels[index]
  const bearing = Number(heading)
  const validHeading = heading.trim() !== '' && Number.isFinite(bearing) && bearing >= 0 && bearing < 360
  const wind = level ? -level.windSpeedMps * Math.sin((level.windFromDegrees - bearing) * Math.PI / 180) : 0

  async function load(signal?: AbortSignal) {
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/weather/igra', { signal })
      if (!response.ok) throw new Error('Weather observations could not load. Retry or keep manual weather.')
      const next: Weather = await response.json()
      if (!next.soundings.length) throw new Error('No weather snapshots available. Refresh the dataset or use manual weather.')
      setData(next)
      setObservation(next.soundings[next.soundings.length - 1].id)
      setIndex(0)
    } catch (caught) {
      if (!signal?.aborted) setError(caught instanceof Error ? caught.message : 'Weather server unavailable. Retry or keep manual weather.')
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }
  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [])

  return <fieldset className="weather-picker">
    <legend>Observed weather · NOAA IGRA 2.2</legend>
    <p className="field-hint">Use a recent measured atmosphere as a classroom snapshot. One level supplies constant density and crosswind for the first 3600 s. Heights are above the station, not the illustrated drop zone.</p>
    {loading && <p role="status">Loading observations…</p>}
    {error && <><p role="alert" className="form-error">{error}</p><button type="button" onClick={() => void load()}>Retry weather</button></>}
    {data && sounding && level && <>
      <label className="field-toggle"><input type="checkbox" checked={recentOnly} onChange={e => {
        const checked = e.target.checked
        setRecentOnly(checked)
        if (checked && !sounding.withinFiveYears) {
          const recent = data.soundings.find(s => s.withinFiveYears)
          if (recent) { setObservation(recent.id); setIndex(0) }
        }
      }} />Show observations from the last five years only</label>
      <p className="field-hint">{data.station.name} ({data.station.id}), elevation {data.station.elevationM} m MSL. <a href={data.sourceUrl} target="_blank" rel="noreferrer">NOAA source ZIP</a></p>
      <label className="input-label">Observation (UTC)
        <select value={observation} onChange={e => { setObservation(e.target.value); setIndex(0) }}>
          {data.soundings.filter(s => !recentOnly || s.withinFiveYears).map(s => <option key={s.id} value={s.id}>{s.observedAt.replace('T', ' ').replace('+00:00', ' UTC')} · {s.withinFiveYears ? 'within five years' : 'historical'}</option>)}
        </select>
      </label>
      <label className="input-label">Observed level above station (m)
        <select value={index} onChange={e => setIndex(Number(e.target.value))}>
          {sounding.levels.map((l, i) => <option key={i} value={i}>{l.heightAboveStationM} m ({l.heightMslM} m MSL)</option>)}
        </select>
      </label>
      <label className="input-label">Travel heading (degrees clockwise from north)
        <input type="number" min="0" max="359.999" step="any" value={heading} aria-invalid={!validHeading || undefined} onChange={e => setHeading(e.target.value)} />
      </label>
      <p className="field-hint">Dry-air density {level.airDensityKgM3.toFixed(4)} kg/m³. Wind {level.windSpeedMps} m/s from {level.windFromDegrees}°. {validHeading && <>Crosswind {wind.toFixed(2)} m/s (right positive).</>} Vertical wind is set to zero; balloon ascent is not air speed.</p>
      {recentOnly && !data.soundings.some(s => s.withinFiveYears) && <p role="status">No observations within five years. Turn off the date filter to use historical data.</p>}
      <button type="button" className="button secondary" disabled={!validHeading || loading || !!error || (recentOnly && !sounding.withinFiveYears)} onClick={() => onApply(level.airDensityKgM3, wind,
        { observationId: sounding.id, levelIndex: index, headingDegrees: bearing },
        data.station.name + ' · ' + sounding.observedAt + ' · ' + level.heightAboveStationM + ' m above station')}>
        Apply observed weather
      </button>
    </>}
  </fieldset>
}
