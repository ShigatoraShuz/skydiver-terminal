import { scienceRequest, exportJson } from './science'
import { Database, FileUp } from 'lucide-react'
import { useEffect, useState } from 'react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { format, presets, type Run, type Scenario, type SimulationResult } from './model'
import { WeatherPicker } from './WeatherPicker'
import { DatasetMeasurements, observationTime, type Measurement } from './DatasetMeasurements'
import { RecordingConditions, type ConditionProfile, type AppliedConditions } from './RecordingConditions'

interface Point { timeS: number; heightMslM: number; velocityMps: number }
interface Source { id: string; title: string; observedAt: string; sourceUrl: string; note: string; withinFiveYears: boolean; conditions?:ConditionProfile }
interface Track { observedAt: string; samples: Point[]; accepted: number; rejected: number; qualityNote: string; source?: Source }
export interface Comparison { coveragePercent:number; assessment:string; metrics:Record<string,{rmse:number;mae:number; meanSignedError:number; meanRelativeError:number|null;relativeCount:number;relativeMinimum:number}>; window:{startS:number;endS:number;durationS:number}; rows: { time: number; measuredAltitude: number; modeledAltitude: number; measuredVelocity: number; modeledVelocity: number; altitudeResidual:number; velocityResidual:number;altitudeAbsoluteError:number;velocityAbsoluteError:number;altitudeRelativeError:number|null;velocityRelativeError:number|null }[]; altitudeRmse: number; velocityRmse: number; selected: number; atmosphere: string; source: string; result: SimulationResult; provenance:Record<string,unknown>;criteria:Record<string,unknown>|null;notes:string[];selectedMeasurementsSha256:string }

export function TelemetryValidation({ onSimulate, onComplete, onShowResults }: { onSimulate: (run: Omit<Run, 'id'>) => void; onComplete:(report:Comparison,scenario:Scenario)=>void;onShowResults:()=>void }) {
  const [sources, setSources] = useState<Source[]>([])
  const [recentOnly, setRecentOnly] = useState(false)
  const [track, setTrack] = useState<Track | null>(null)
  const [title, setTitle] = useState('')
  const [start, setStart] = useState('0')
  const [end, setEnd] = useState('60')
  const [ground, setGround] = useState('0')
  const [mass, setMass] = useState('75')
  const [drag, setDrag] = useState('0.5')
  const [density, setDensity] = useState('1.225')
  const [includeAtmosphere, setIncludeAtmosphere] = useState(false)
  const [atmosphere, setAtmosphere] = useState('standard')
  const [weather, setWeather] = useState<{ density: number; wind: number; reference: NonNullable<Scenario['weatherReference']>; label: string } | null>(null)
  const [comparison, setComparison] = useState<Comparison | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [canopy, setCanopy] = useState(false)
  const [deployment, setDeployment] = useState('1000')
  const [canopyDrag, setCanopyDrag] = useState('25')
  const [conditionProfile,setConditionProfile]=useState<AppliedConditions|null>(null)
  const [conditionRevision,setConditionRevision]=useState(0)
  function conditionsChanged(){setConditionRevision(n=>n+1);setComparison(null)}
  function applyConditions(value:AppliedConditions){
    const p=value.supplied
    if(p.groundElevationM!==undefined)setGround(String(p.groundElevationM))
    if(p.massKg!==undefined)setMass(String(p.massKg))
    if(p.bodyDragAreaM2!==undefined)setDrag(String(p.bodyDragAreaM2))
    if(p.windowStartS!==undefined&&p.windowEndS!==undefined){setStart(String(p.windowStartS));setEnd(String(p.windowEndS))}
    setPhase(value.phase)
    if(value.phase==='Free fall')setCanopy(false)
    else if(p.deployAltitudeM!==undefined&&p.canopyDragAreaM2!==undefined){setCanopy(true);setDeployment(String(p.deployAltitudeM));setCanopyDrag(String(p.canopyDragAreaM2));if(p.inflationDurationS!==undefined)setInflation(String(p.inflationDurationS))}
    if(value.atmosphere==='standard'){setIncludeAtmosphere(true);setAtmosphere('standard');setWeather(null)}
    if(value.atmosphere==='measured'&&p.airDensityKgM3!==undefined){setDensity(String(p.airDensityKgM3));setIncludeAtmosphere(false);setWeather(null)}
    setConditionProfile(value);setConditionRevision(0);setComparison(null);setError('')
  }
  const [inflation,setInflation]=useState('0'),[phase,setPhase]=useState('Unverified phase')
  const [useCriteria,setUseCriteria]=useState(false)
  const [intendedUse,setIntendedUse]=useState(''),[justification,setJustification]=useState('')
  const [altLimit,setAltLimit]=useState(''),[velLimit,setVelLimit]=useState(''),[coverageLimit,setCoverageLimit]=useState('')
  const visibleSources = sources.filter(source => !recentOnly || source.withinFiveYears)
  const selectedPoint = start.trim() && Number.isFinite(Number(start))
    ? track?.samples.find(point => point.timeS >= Number(start) && point.timeS <= Number(end)) ?? null : null
  const atmosphereSummary = !includeAtmosphere
    ? `Manual constant density: ${density} kg/m³. Atmospheric adjustment is off.`
    : atmosphere === 'standard'
      ? `U.S. Standard Atmosphere 1976: density varies with modeled MSL altitude (ground elevation ${ground} m).`
      : weather
        ? `NOAA IGRA 2.2: ${weather.label}. Dry-air density ${weather.density.toFixed(4)} kg/m³ held constant; crosswind ${weather.wind.toFixed(2)} m/s. Station/time are not matched to this jump: sensitivity experiment only.`
        : 'NOAA IGRA 2.2: apply an observation below before running.'

  function selectMeasurement(point: Measurement) {
    if (!track) return
    setStart(String(point.timeS))
    setEnd(String(Math.min(point.timeS + 60, track.samples[track.samples.length - 1].timeS)))
    setComparison(null)
    if(conditionProfile)setConditionRevision(n=>n+1)
    setError('')
  }
  useEffect(() => {
    const controller = new AbortController()
    void fetch('/api/telemetry/samples', { signal: controller.signal }).then(r => {
      if (!r.ok) throw new Error('Sample catalog unavailable; you can still import a local FlySight CSV.')
      return r.json()
    }).then(setSources).catch(e => { if (!controller.signal.aborted) setError(String(e.message)) })
    return () => controller.abort()
  }, [])

  function loaded(next: Track, name: string) {
    setTrack(next); setTitle(name); setComparison(null); setError('')
    setConditionProfile(null);setConditionRevision(0)
    // Suggest a descending segment after the highest point, but let the user verify it.
    const peak = next.samples.reduce((best, p, i, a) => p.heightMslM > a[best].heightMslM ? i : best, 0)
    const first = next.samples.slice(peak).find(p => p.velocityMps > 10) ?? next.samples[peak]
    setStart(String(first.timeS))
    setEnd(String(Math.min(first.timeS + 60, next.samples[next.samples.length - 1].timeS)))
  }

  async function loadSample(id: string) {
    if (!id) return
    setBusy(true); setComparison(null); setError('')
    try {
      const response = await fetch('/api/telemetry/samples/' + encodeURIComponent(id))
      const data = await response.json()
      if (!response.ok) throw new Error(data.error?.message ?? 'Sample could not load.')
      loaded(data, data.source.title)
    } catch (e) { setError(e instanceof Error ? e.message : 'Sample unavailable.') }
    finally { setBusy(false) }
  }

  async function importFile(file?: File) {
    if (!file) return
    setBusy(true); setError(''); setComparison(null)
    try {
      if (file.size > 5_000_000) throw new Error('Choose a CSV smaller than 5 MB.')
      const response = await fetch('/api/telemetry/parse', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: await file.text() }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error?.message ?? 'The track could not be read.')
      loaded(data, file.name)
    } catch (e) { setError(e instanceof Error ? e.message : 'Import failed.') }
    finally { setBusy(false) }
  }

  async function compare(play = false) {
    setComparison(null); setError('')
    if (!track || busy) return
    const numbers = [start, end, ground, mass, drag, density, ...(canopy ? [deployment, canopyDrag, inflation] : []), ...(useCriteria ? [altLimit,velLimit,coverageLimit] : [])]
    if (numbers.some(n => !n.trim() || !Number.isFinite(Number(n))) || Number(end) < Number(start) || (!play && Number(end) === Number(start))) {
      setError('Enter finite inputs and an end time after the start time.'); return
    }
    const selected = track.samples.filter(p => p.timeS >= Number(start) && p.timeS <= Number(end))
    if (selected.length < (play ? 1 : 3)) { setError(play ? 'Choose a window containing an accepted measurement.' : 'Choose a window with at least three accepted samples.'); return }
    if (includeAtmosphere && atmosphere === 'igra' && !weather) { setError('Apply an IGRA observation before comparing.'); return }
    const first = selected[0]
    const applied = includeAtmosphere && atmosphere === 'igra' ? weather : null
    const scenario: Scenario = {
      ...presets[0].scenario,
      skydiver: { massKg: Number(mass), bodyDragAreaM2: Number(drag) },
      initialAltitudeM: first.heightMslM - Number(ground), initialVelocityMps: first.velocityMps,
      environment: { gravityMps2: 9.81, airDensityKgM3: applied?.density ?? Number(density), groundElevationM:Number(ground),
        ...(includeAtmosphere && atmosphere === 'standard' ? { densityModel: 'us-standard-1976' as const, groundElevationM: Number(ground) } : {}) },
      canopy: canopy ? { deployAltitudeM: Number(deployment), dragAreaM2: Number(canopyDrag), glideRatio: 0, inflationDurationS:Number(inflation) } : null,
      windGust: applied ? { startS: 0, durationS: 3600, crosswindMps: applied.wind, verticalWindMps: 0 } : null,
      weatherReference: applied?.reference ?? null,
    }
    setBusy(true)
    try {
      const report = await scienceRequest<Comparison>('validation/compare', {scenario,points:selected,ground:Number(ground),
        provenance:{recording:title,observedAt:track.observedAt,source:track.source??null,phase,qualityNote:track.qualityNote,accepted:track.accepted,rejected:track.rejected,
          selectedTimestamp:observationTime(track.observedAt,first.timeS),atmosphere:atmosphereSummary,groundElevationM:Number(ground),
          parameterOrigin:conditionProfile?'A user-supplied condition profile was applied; unsupported values remain assumptions. Evidence was recorded, not independently verified. See saved inputs for the final configuration.':'Mass, drag, canopy and ground are user assumptions, not inferred from GNSS.',
          recordingConditionProfile:conditionProfile,configurationEditsSinceConditionApplication:conditionRevision>0},
        criteria:useCriteria?{intendedUse,justification,altitudeRmseMax:Number(altLimit),velocityMaeMax:Number(velLimit),minimumCoveragePercent:Number(coverageLimit)}:null})
      const {result,rows}=report
      const completed:Comparison={...report,atmosphere:includeAtmosphere ? atmosphere === 'standard' ? 'U.S. Standard Atmosphere 1976' : 'NOAA IGRA 2.2: '+applied?.label : 'Manual constant density',source:title}
      onComplete(completed,scenario)
      if (rows.length < 3 && !play) throw new Error('The modeled descent ends before three selected observations; check ground elevation and window.')
      if (rows.length >= 3) setComparison(completed)
      if (play) onSimulate({ scenario, result, title: title + ' · modeled descent',
        telemetrySource: title + ' · selected observation ' + observationTime(track.observedAt, first.timeS)
          + ' · elapsed ' + first.timeS + ' s · initialized from selected GPS window · ' + atmosphereSummary })
    } catch (e) { setError(e instanceof Error ? e.message : 'Comparison failed.') }
    finally { setBusy(false) }
  }

  function download() {
    if (!comparison) return
    const rows = ['time_s,measured_altitude_agl_m,modeled_altitude_agl_m,measured_downward_velocity_mps,modeled_downward_velocity_mps',
      ...comparison.rows.map(p => [p.time, p.measuredAltitude, p.modeledAltitude, p.measuredVelocity, p.modeledVelocity].join(','))]
    const url = URL.createObjectURL(new Blob([rows.join('\r\n')], { type: 'text/csv' }))
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'skydiver-telemetry-comparison.csv'; anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 0)
  }

  function input(label: string, value: string, setter: (value: string) => void) {
    return <label className="input-label">{label}<input type="number" step="any" value={value} onChange={e => { setter(e.target.value); setComparison(null) }} /></label>
  }

  return <section className="telemetry-validation">
    <div className="form-card">
      <fieldset disabled={busy}>
        <legend>Choose a recording</legend>
        <p className="dataset-help">Import a FlySight track or load a demo to compare measured altitude and speed with a modeled descent.</p>
        <div className="dataset-sources">
          <div className="dataset-source">
            <div className="dataset-source-heading">
              <FileUp aria-hidden="true" />
              <div><h3>Import a recording</h3><p>FlySight 1 CSV or FlySight 2 TRACK.CSV</p></div>
            </div>
            <label className="input-label dataset-upload">Choose a FlySight CSV
              <input type="file" accept=".csv" onChange={e => void importFile(e.target.files?.[0])} />
              <span>Maximum file size: 5 MB</span>
            </label>
          </div>
          <div className="dataset-source">
            <div className="dataset-source-heading">
              <Database aria-hidden="true" />
              <div><h3>Demo recordings</h3><p>Public FlySight tracks from real jumps</p></div>
            </div>
            {sources.length > 0 ? <>
              <label className="input-label">Public demo track
                <select aria-label="Public demo track" value={track?.source?.id ?? ''} onChange={e => void loadSample(e.target.value)}>
                  <option value="">Choose a demo recording</option>
                  {visibleSources.map(s => <option value={s.id} key={s.id}>{s.title} · {s.observedAt.slice(0, 10)}</option>)}
                </select>
              </label>
              <label className="field-toggle"><input type="checkbox" checked={recentOnly} onChange={e => setRecentOnly(e.target.checked)} />Show demo recordings within five years only</label>
              {visibleSources.length > 0 ? <div className="dataset-cards" role="group" aria-label="Available jump recordings">
                {visibleSources.map(s => <button type="button" key={s.id}
                  className="dataset-card" aria-pressed={track?.source?.id === s.id} onClick={() => void loadSample(s.id)}>
                  <strong>{s.title}</strong><span>{s.observedAt.slice(0, 10)} · {s.withinFiveYears ? 'Recent recording' : 'Historical example'}</span>
                </button>)}
              </div> : <p className="dataset-empty">No demos match this filter.</p>}
            </> : <p className="dataset-empty">No demo recordings are installed. Import a local CSV to get started.</p>}
          </div>
        </div>
        {track && <div className="dataset-loaded">
          <p role="status">Loaded {title}: {track.accepted} accepted, {track.rejected} rejected. First accepted observation: {track.observedAt}.</p>
          {track.source && <p><a href={track.source.sourceUrl} target="_blank" rel="noreferrer">Original dataset</a> · {track.source.note}</p>}
          <p className="field-hint">{track.qualityNote}</p>
        </div>}
      </fieldset>
      {track && <fieldset disabled={busy} onChange={conditionsChanged}>
        <legend>Configure the descent</legend>
        <RecordingConditions key={title+track.observedAt} profile={track.source?.conditions} lastTime={track.samples.at(-1)!.timeS} onApply={applyConditions} onChange={()=>setComparison(null)}/>
        {conditionProfile&&<p className="field-hint">Recording conditions last applied from: {conditionProfile.supplied.evidence}. {conditionRevision>0?'Configuration or profile fields have changed since application; the saved comparison uses the current descent settings.':'Only supplied conditions were changed; all other inputs remain assumptions.'}</p>}
        <p className="field-hint">Times are seconds from the first accepted GPS sample (0–{format(track.samples.at(-1)!.timeS)} s). Check the suggested window for deployment and enter the ground elevation, mass, and drag area separately from the GPS data.</p>
        <div className="input-grid columns-2">
          {input('Window start (s)', start, setStart)}{input('Window end (s)', end, setEnd)}
          {input('Ground elevation MSL (m)', ground, setGround)}{input('Total jump mass (kg)', mass, setMass)}
          {input('Body drag area (m²)', drag, setDrag)}{input('Baseline air density (kg/m³)', density, setDensity)}
        </div>
        <label className="field-toggle"><input type="checkbox" checked={canopy} onChange={e => setCanopy(e.target.checked)} />Include parachute in modeled trajectory</label>
        {canopy && <div className="input-grid columns-2">{input('Deployment altitude AGL (m)', deployment, setDeployment)}{input('Canopy drag area (m²)', canopyDrag, setCanopyDrag)}{input('Canopy inflation duration (s)',inflation,setInflation)}</div>}
        <label className="input-label">Evaluation phase (user identified)<select value={phase} onChange={e=>setPhase(e.target.value)}><option>Unverified phase</option><option>Free fall</option><option>Deployment interval</option><option>Canopy descent</option></select></label>
        <p className="field-hint">Confirm phase independently. A completed comparison does not establish predictive accuracy. Original GNSS paper results remain exploratory.</p>
        <label className="field-toggle"><input type="checkbox" checked={useCriteria} onChange={e=>setUseCriteria(e.target.checked)}/>Apply criteria defined before evaluation</label>
        {useCriteria&&<><label className="input-label">Intended educational use<input value={intendedUse} onChange={e=>setIntendedUse(e.target.value)}/></label><label className="input-label">Threshold justification and evidence<input value={justification} onChange={e=>setJustification(e.target.value)}/></label><div className="input-grid columns-2">{input('Maximum altitude RMSE (m)',altLimit,setAltLimit)}{input('Maximum velocity MAE (m/s)',velLimit,setVelLimit)}{input('Minimum coverage (%)',coverageLimit,setCoverageLimit)}</div><p>No default pass thresholds are supplied. These are user-proposed educational criteria, not parachuting standards.</p></>}
        <label className="field-toggle"><input type="checkbox" checked={includeAtmosphere} onChange={e => setIncludeAtmosphere(e.target.checked)} />Apply an atmospheric model or dataset to this jump comparison (optional)</label>
        {includeAtmosphere && <>
          <label className="input-label">Comparison atmosphere<select aria-label="Comparison atmosphere" value={atmosphere} onChange={e => setAtmosphere(e.target.value)}>
            <option value="standard">U.S. Standard Atmosphere 1976 · altitude-dependent density</option>
            <option value="igra">NOAA IGRA 2.2 · observed constant snapshot</option>
          </select></label>
          {atmosphere === 'standard' ? <p>Density is evaluated at ground elevation plus modeled height at every step. This changes the modeled curve only.</p> : <>
            <p className="form-error">The demo weather station and observation time are not matched to this jump. Use as an atmospheric sensitivity experiment, not validation with coincident weather. Crosswind changes canopy drift, not freefall vertical speed in this model.</p>
            <WeatherPicker onApply={(density, wind, reference, label) => { setWeather({ density, wind, reference, label }); setComparison(null) }} />
            {weather && <p role="status">Atmosphere selected: {weather.label}</p>}
          </>}
        </>}
      </fieldset>}
      {track && <DatasetMeasurements key={title + track.observedAt} samples={track.samples} observedAt={track.observedAt}
        ground={ground} deployment={canopy ? deployment : null} selectedTime={selectedPoint?.timeS ?? null}
        atmosphereSummary={atmosphereSummary} busy={busy} onSelect={selectMeasurement} />}
      {error && <p className="form-error" role="alert">{error}</p>}
      {track && <div className="dataset-footer">
        <p className="dataset-help">Simulate animates the modeled descent from the selected GPS measurement.</p>
        <div className="dataset-actions">
          <button type="button" className="button primary" disabled={busy} onClick={() => void compare(true)}>{busy ? 'Working…' : 'Run in Simulate →'}</button>
          <button type="button" className="button secondary" disabled={busy} onClick={() => void compare()}>Compare measured jump</button>
        </div>
      </div>}
    </div>
    {comparison && <div className="glass-card telemetry-results">
      <div className="dataset-results-heading">
        <div><h2>Measured vs modeled</h2><p>{comparison.source} · {comparison.atmosphere}</p></div>
        <div className="dataset-actions"><button type="button" className="button secondary" onClick={onShowResults}>View full validation results</button><button type="button" className="button secondary" onClick={download}>Download comparison CSV</button><button className="button secondary" onClick={()=>exportJson('validation-report.json',comparison)}>Export validation report JSON</button></div>
      </div>
      <dl className="dataset-metrics">
        <div><dt>Altitude RMSE</dt><dd>{format(comparison.altitudeRmse)} <small>m</small></dd></div>
        <div><dt>Downward velocity RMSE</dt><dd>{format(comparison.velocityRmse)} <small>m/s</small></dd></div>
        <div><dt>Overlapping samples</dt><dd>{comparison.rows.length} <small>of {comparison.selected}</small></dd></div>
      </dl>
      <p className="evaluation-assessment" role="status"><strong>{comparison.assessment}</strong><span>{format(comparison.coveragePercent)}% overlap coverage · window {format(comparison.window.startS)}–{format(comparison.window.endS)} s ({format(comparison.window.durationS)} s).</span></p>
      <div className="table-scroll"><table className="data-table"><thead><tr><th>Quantity</th><th>MAE</th><th>Mean signed error</th><th>Mean relative error (%)</th></tr></thead><tbody>{Object.entries(comparison.metrics).map(([key,m])=><tr key={key}><th>{key} ({key==='velocity'?'m/s':'m'})</th><td>{format(m.mae)}</td><td>{format(m.meanSignedError)}</td><td>{format(m.meanRelativeError)}</td></tr>)}</tbody></table></div>
      <p className="field-hint">Solid cyan: measured. Dashed amber: modeled. Metrics include the initialized sample and exclude observations after modeled contact. Relative errors omit references at or below 1 m or 1 m/s. Altitude-loss error compares distance fallen. Wingsuit lift, maneuvers and sensor uncertainty remain limitations. Gradual inflation is a prescribed drag-area ramp, not measured opening loads.</p>
      {(['altitudeResidual','velocityResidual'] as const).map(key=><section key={key}><h3>{key==='altitudeResidual'?'Altitude residual (m)':'Velocity residual (m/s)'} · modeled − measured</h3><div className="validation-chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={comparison.rows}><CartesianGrid stroke="#293c54"/><XAxis dataKey="time"/><YAxis/><Tooltip/><Line dataKey={key} stroke="#ffcc8c" dot={false} isAnimationActive={false}/></LineChart></ResponsiveContainer></div></section>)}
      {(['Altitude', 'Downward velocity'] as const).map((metric, i) => <section key={metric} aria-label={metric + ' validation chart'}>
        <h3>{metric} ({i === 0 ? 'm AGL' : 'm/s'})</h3>
        <div className="validation-chart"><ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <LineChart data={comparison.rows.filter((_, index) => index % Math.max(1, Math.floor(comparison.rows.length / 600)) === 0)}>
            <CartesianGrid stroke="#293c54" />
            <XAxis dataKey="time" type="number" domain={[0, 'dataMax']} tickFormatter={v => format(Number(v), 0)} tick={{ fill: '#acbdd3', fontSize: 11 }} />
            <YAxis width={60} tickFormatter={v => format(Number(v), 0)} tick={{ fill: '#acbdd3', fontSize: 11 }} />
            <Tooltip contentStyle={{ background: '#121d2b', borderColor: '#374962', color: '#eaf1fc' }} labelStyle={{ color: '#eaf1fc' }}
              labelFormatter={v => format(Number(v)) + ' s'} formatter={v => format(Number(v)) + (i === 0 ? ' m' : ' m/s')} />
            <Line dataKey={i === 0 ? 'measuredAltitude' : 'measuredVelocity'} name="Measured" stroke="#91dfff" dot={false} isAnimationActive={false} />
            <Line dataKey={i === 0 ? 'modeledAltitude' : 'modeledVelocity'} name="Modeled" stroke="#ffcc8c" strokeDasharray="5 4" dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer></div>
      </section>)}
    </div>}
  </section>
}
