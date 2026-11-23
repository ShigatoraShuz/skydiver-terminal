import { useEffect, useMemo, useRef, useState } from 'react'

export interface Measurement { timeS: number; heightMslM: number; velocityMps: number }

interface Props {
  samples: Measurement[]
  observedAt: string
  ground: string
  deployment: string | null
  selectedTime: number | null
  atmosphereSummary: string
  busy: boolean
  onSelect: (point: Measurement) => void
}

export function observationTime(observedAt: string, elapsed: number) {
  return new Date(Date.parse(observedAt) + elapsed * 1000).toISOString()
}

export function DatasetMeasurements({ samples, observedAt, ground, deployment, selectedTime, atmosphereSummary, busy, onSelect }: Props) {
  const [page, setPage] = useState(0)
  const [announcement, setAnnouncement] = useState('')
  const scroll = useRef<HTMLDivElement>(null)
  const pageSize = 25
  const pages = Math.max(1, Math.ceil(samples.length / pageSize))
  const safePage = Math.min(page, pages - 1)
  const reasons = useMemo(() => samples.map(point => {
    if (!ground.trim() || !Number.isFinite(Number(ground))) return 'Enter a finite ground elevation.'
    if (![point.timeS, point.heightMslM, point.velocityMps].every(Number.isFinite)) return 'Invalid measurement.'
    if (point.velocityMps <= 0) return 'Not descending.'
    const altitude = point.heightMslM - Number(ground)
    if (altitude <= 0) return 'At or below configured ground.'
    if (deployment !== null && (!deployment.trim() || !Number.isFinite(Number(deployment)) || Number(deployment) <= 0)) return 'Enter a positive deployment altitude.'
    if (deployment !== null && altitude <= Number(deployment)) return 'Starting altitude must exceed deployment altitude.'
    return ''
  }), [samples, ground, deployment])
  const eligible = useMemo(() => samples.map((_, i) => i).filter(i => !reasons[i]), [samples, reasons])
  const selectedIndex = samples.findIndex(point => point.timeS === selectedTime)
  const selected = samples[selectedIndex]

  useEffect(() => {
    if (selectedIndex >= 0) setPage(Math.floor(selectedIndex / pageSize))
  }, [samples, selectedIndex])

  useEffect(() => {
    const region = scroll.current
    const row = region?.querySelector<HTMLTableRowElement>('tr[aria-selected="true"]')
    if (region && row) region.scrollTop += row.getBoundingClientRect().top - region.getBoundingClientRect().top - region.clientHeight / 2 + row.clientHeight / 2
  }, [safePage, selectedIndex])

  function choose(index: number, random: boolean) {
    if (random && scroll.current) scroll.current.scrollLeft = 0
    onSelect(samples[index])
    setPage(Math.floor(index / pageSize))
    setAnnouncement(`${random ? 'Random scenario generated' : 'Measurement selected'} from row ${index + 1}, at ${samples[index].timeS} s. Review the settings, then compare or simulate.`)
  }

  return <section className="measurement-picker" aria-labelledby="measurements-heading">
    <div className="measurement-heading">
      <div><h3 id="measurements-heading">Dataset measurements</h3>
        <p>Choose a recorded row or generate a scenario from the dataset. Altitude and velocity always come from the same measurement.</p></div>
      <button type="button" className="button primary" disabled={busy || !eligible.length} onClick={() => choose(eligible[Math.floor(Math.random() * eligible.length)], true)}>Generate random scenario</button>
    </div>
    <p className="field-hint">{eligible.length} eligible rows across the entire recording. Random selection uses all pages. Mass, drag, canopy and atmosphere settings are kept; no playback starts automatically.</p>
    {!eligible.length && <p role="status" className="measurement-notice">No eligible rows. Check ground and deployment elevations; the recording must contain descending measurements above ground.</p>}
    {announcement && <p role="status" className="measurement-notice">{announcement}</p>}
    {selected && <aside className="measurement-selection" aria-label="Selected measurement">
      <strong>Selected row {selectedIndex + 1} · {observationTime(observedAt, selected.timeS)}</strong>
      <p>{selected.timeS} s · Initial altitude {ground.trim() && Number.isFinite(Number(ground)) ? (selected.heightMslM - Number(ground)).toFixed(3) : '—'} m AGL · Downward velocity {selected.velocityMps} m/s</p>
      <p>{atmosphereSummary}</p>
      {reasons[selectedIndex] && <p className="form-error">{reasons[selectedIndex]}</p>}
    </aside>}
    <p className="field-hint">Scroll the table sideways to see every measurement and row action.</p>
    <div ref={scroll} className="measurement-scroll" role="region" aria-label="Dataset measurements table" tabIndex={0}>
      <table className="data-table measurement-table">
        <caption>Accepted GPS measurements. AGL altitude uses your configured ground elevation. UTC timestamps retain the recorded time reference.</caption>
        <thead><tr><th scope="col">Row</th><th scope="col">Elapsed (s)</th><th scope="col">Observation (UTC)</th><th scope="col">Altitude MSL (m)</th><th scope="col">Altitude AGL (m)</th><th scope="col">Downward velocity (m/s)</th><th scope="col">Select starting state</th></tr></thead>
        <tbody>{samples.slice(safePage * pageSize, (safePage + 1) * pageSize).map((point, offset) => {
          const index = safePage * pageSize + offset
          const active = index === selectedIndex
          return <tr key={point.timeS} className={active ? 'measurement-selected' : undefined} aria-selected={active}>
            <th scope="row">{index + 1}{active && <span className="measurement-selected-label">Selected</span>}</th>
            <td>{point.timeS}</td><td><time>{observationTime(observedAt, point.timeS)}</time></td><td>{point.heightMslM}</td>
            <td>{ground.trim() && Number.isFinite(Number(ground)) ? (point.heightMslM - Number(ground)).toFixed(3) : '—'}</td><td>{point.velocityMps}</td>
            <td><button type="button" className="button secondary" aria-label={`Use row ${index + 1}`} aria-pressed={active} disabled={busy || !!reasons[index]} onClick={() => choose(index, false)}>Use this row</button>
              {reasons[index] && <small>{reasons[index]}</small>}</td>
          </tr>
        })}</tbody>
      </table>
    </div>
    <nav className="measurement-pagination" aria-label="Measurement pages">
      <button type="button" className="button secondary" disabled={busy || safePage === 0} onClick={() => setPage(safePage - 1)}>Previous measurements</button>
      <span aria-live="polite">Page {safePage + 1} of {pages} · Rows {safePage * pageSize + 1}–{Math.min((safePage + 1) * pageSize, samples.length)} of {samples.length}</span>
      <button type="button" className="button secondary" disabled={busy || safePage + 1 >= pages} onClick={() => setPage(safePage + 1)}>Next measurements</button>
    </nav>
  </section>
}
