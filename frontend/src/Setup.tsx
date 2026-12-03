import { ChevronDown, PlaneTakeoff } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { presets, type InputIssue, type Scenario } from './model'
import { scenarioFieldKeys, scenarioFields as fields, type ScenarioField as Field } from './scenarioFields'
import { WeatherPicker } from './WeatherPicker'

type Values = Record<Field, string>

function toValues(scenario: Scenario): Values {
  const canopy = scenario.canopy ?? { deployAltitudeM: scenario.initialAltitudeM * 0.4, dragAreaM2: Math.max(0.5, scenario.skydiver.bodyDragAreaM2) * 5, glideRatio: 0.35 }
  const wind = scenario.windGust ?? { crosswindMps: 18, verticalWindMps: 3, startS: 55, durationS: 15 }
  return {
    massKg: String(scenario.skydiver.massKg),
    initialAltitudeM: String(scenario.initialAltitudeM),
    initialVelocityMps: String(scenario.initialVelocityMps),
    timeStepS: String(scenario.timeStepS),
    airDensityKgM3: String(scenario.environment.airDensityKgM3),
    bodyDragAreaM2: scenario.skydiver.bodyDragAreaM2.toFixed(2),
    gravityMps2: String(scenario.environment.gravityMps2),
    deployAltitudeM: String(canopy.deployAltitudeM),
    dragAreaM2: String(canopy.dragAreaM2),
    glideRatio: String(canopy.glideRatio),
    inflationDurationS: String(scenario.canopy?.inflationDurationS ?? 0),
    crosswindMps: String(wind.crosswindMps),
    verticalWindMps: String(wind.verticalWindMps),
    startS: String(wind.startS),
    durationS: String(wind.durationS),
  }
}

interface SetupProps {
  busy: boolean
  issue: InputIssue | null
  onClear: () => void
  onRun: (scenario: Scenario, name: string) => void
  onLearn: () => void
}

export function Setup({ busy, issue, onClear, onRun, onLearn }: SetupProps) {
  const [selected, setSelected] = useState(presets[0])
  const [values, setValues] = useState(() => toValues(presets[0].scenario))
  const [canopyEnabled, setCanopyEnabled] = useState(true)
  const [mode, setMode] = useState<'drag' | 'gravity-only'>('drag')
  const [gustEnabled, setGustEnabled] = useState(false)
  const [edited, setEdited] = useState(false)
  const [weatherReference, setWeatherReference] = useState<Scenario['weatherReference']>(null)
  const [weatherLabel, setWeatherLabel] = useState('')
  const [atmosphereChoice, setAtmosphereChoice] = useState('manual')
  const [groundElevation, setGroundElevation] = useState('0')
  const [localIssue, setLocalIssue] = useState<InputIssue | null>(null)
  const problem = localIssue ?? issue
  const advanced = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    if (problem?.field && advanced.current?.querySelector('[aria-invalid="true"]')) {
      advanced.current.open = true
    }
  }, [problem])

  function clear() {
    setLocalIssue(null)
    onClear()
  }

  function select(preset: typeof selected) {
    setWeatherReference(null)
    setWeatherLabel('')
    setAtmosphereChoice('manual')
    setSelected(preset)
    setMode(preset.scenario.mode ?? 'drag')
    setValues(toValues(preset.scenario))
    setCanopyEnabled(Boolean(preset.scenario.canopy))
    setGustEnabled(Boolean(preset.scenario.windGust))
    setEdited(false)
    clear()
  }

  function update(field: Field, value: string) {
    if (field === 'airDensityKgM3' || fields[field].path.startsWith('windGust.')) {
      setWeatherReference(null)
      setWeatherLabel('')
    }
    setValues(current => ({ ...current, [field]: value }))
    setEdited(true)
    clear()
  }

  function submit(event: FormEvent, randomWind = false) {
    event.preventDefault()
    if (busy || (randomWind && mode === 'gravity-only')) return
    clear()
    if (atmosphereChoice === 'standard' && (!groundElevation.trim() || !Number.isFinite(Number(groundElevation)))) {
      setLocalIssue({ field: 'environment.groundElevationM', message: 'Enter a finite drop-zone elevation above sea level.', code: 'invalid_input' })
      return
    }
    const enabled = scenarioFieldKeys.filter(key => {
      const { path } = fields[key]
      return (!path.startsWith('canopy.') || canopyEnabled) && (!path.startsWith('windGust.') || (gustEnabled && !randomWind))
    })
    const missing = enabled.find(key => !values[key].trim() || !Number.isFinite(Number(values[key])))
    if (missing) {
      const { label, path } = fields[missing]
      setLocalIssue({ field: path, message: 'Enter a finite value for ' + label.toLowerCase() + '.', code: 'invalid_input' })
      return
    }
    const n = (field: Field) => Number(values[field])
    // Sample once per run; the saved scenario keeps the realized gust for replay.
    const integer = (min: number, max: number) => min + Math.floor(Math.random() * (max - min + 1))
    const signed = (max: number) => integer(1, max) * (Math.random() < 0.5 ? -1 : 1)
    const windGust = randomWind
      ? { startS: integer(0, 10), durationS: integer(5, 20), crosswindMps: signed(20), verticalWindMps: signed(5) }
      : mode !== 'gravity-only' && gustEnabled
        ? { startS: n('startS'), durationS: n('durationS'), crosswindMps: n('crosswindMps'), verticalWindMps: n('verticalWindMps') }
        : null
    onRun({
      mode,
      skydiver: { massKg: n('massKg'), bodyDragAreaM2: mode === 'gravity-only' ? 0 : n('bodyDragAreaM2') },
      environment: { gravityMps2: n('gravityMps2'), airDensityKgM3: n('airDensityKgM3'),
        ...(atmosphereChoice === 'standard' ? { densityModel: 'us-standard-1976' as const, groundElevationM: Number(groundElevation) } : {}) },
      initialAltitudeM: n('initialAltitudeM'),
      initialVelocityMps: n('initialVelocityMps'),
      timeStepS: n('timeStepS'),
      canopy: mode !== 'gravity-only' && canopyEnabled ? { deployAltitudeM: n('deployAltitudeM'), dragAreaM2: n('dragAreaM2'), glideRatio: n('glideRatio'), inflationDurationS: n('inflationDurationS') } : null,
      windGust,
      ...(mode !== 'gravity-only' && weatherReference && !randomWind ? { weatherReference } : {}),
    }, selected.title + (edited ? ' · edited' : '') + (randomWind ? ' · random wind gust' : ''))
  }

  function inputs(keys: Field[], columns: number) {
    return <div className={'input-grid columns-' + columns}>{keys.map(key => {
      const { label, unit, path } = fields[key]
      const invalid = problem?.field === path
      return <label className="input-label" key={key}>{label} ({unit})
        <input
          type="number" step="any" inputMode="decimal" value={values[key]}
          aria-invalid={invalid || undefined} aria-describedby={invalid ? 'setup-error' : undefined}
          onChange={event => update(key, event.target.value)}
        />
      </label>
    })}</div>
  }

  return (
    <div className="setup-console">
      <div className="setup-console-header">
        <h2>Scenario setup</h2>
        <label className="setup-preset">Flight scenario
          <select value={selected.id} onChange={event => {
            const preset = presets.find(item => item.id === event.target.value)
            if (preset) select(preset)
          }}>
            {presets.map(preset => <option key={preset.id} value={preset.id}>{preset.title}</option>)}
          </select>
        </label>
        <p>{selected.description}</p>
        {selected.id === 'chapter14' && <p><a href="https://www.intromodeling.com/introduction-to-modeling-and-simulation-with-matlab-and-python/chapter-14/" target="_blank" rel="noreferrer">Source: Gordon &amp; Guilfoos · Skydiver Project (2017)</a></p>}
      </div>
      <form className="setup-controls" onSubmit={submit} noValidate>
        <div className="setup-fields">
          <label className="input-label">Simulation mode<select value={mode === 'gravity-only' ? mode : canopyEnabled ? 'parachute' : 'drag'} onChange={e => {
            const gravity = e.target.value === 'gravity-only'
            setMode(gravity ? 'gravity-only' : 'drag'); setCanopyEnabled(e.target.value === 'parachute')
            if (gravity) { setGustEnabled(false); setWeatherReference(null); setWeatherLabel(''); setAtmosphereChoice('manual') }
            else if (Number(values.bodyDragAreaM2) === 0) update('bodyDragAreaM2', '0.5')
            setEdited(true); clear()
          }}><option value="gravity-only">Gravity only · no air resistance</option><option value="drag">Free fall with drag</option><option value="parachute">Parachute descent</option></select></label>
          {mode === 'gravity-only' && <p className="field-hint">Theoretical benchmark: drag, canopy and wind are disabled; no finite terminal velocity exists. No landing-safety conclusion is implied.</p>}
          {inputs(['initialAltitudeM', 'massKg'], 2)}
          <details ref={advanced} className="setup-advanced">
            <summary>Advanced settings <ChevronDown size={16} /></summary>
            <fieldset>
              <legend>Release and atmosphere</legend>
              <label className="input-label">Atmosphere model
                <select aria-label="Atmosphere model" value={atmosphereChoice} onChange={e => {
                  setAtmosphereChoice(e.target.value); setWeatherReference(null); setWeatherLabel(''); setEdited(true); clear()
                }}>
                  <option value="manual">Manual constant density</option>
                  <option value="standard">U.S. Standard Atmosphere 1976 · density varies with altitude</option>
                  <option value="igra">NOAA IGRA 2.2 · observed weather snapshot</option>
                </select>
              </label>
              {atmosphereChoice === 'standard' && <>
                <label className="input-label">Drop-zone elevation above sea level (m)
                  <input type="number" step="any" value={groundElevation} required onChange={e => { setGroundElevation(e.target.value); setEdited(true); clear() }} />
                </label>
                <p className="field-hint">Reference atmosphere from 1976. Density changes throughout descent with height above sea level. This is a model, not measured weather; wind remains a separate option.</p>
              </>}
              {inputs(atmosphereChoice === 'standard' ? ['initialVelocityMps', 'timeStepS', 'bodyDragAreaM2', 'gravityMps2'] : ['initialVelocityMps', 'timeStepS', 'airDensityKgM3', 'bodyDragAreaM2', 'gravityMps2'], 2)}
            </fieldset>
            <fieldset>
              <legend>Parachute</legend>
              <label className="field-toggle">
                <input type="checkbox" disabled={mode === 'gravity-only'} checked={canopyEnabled} onChange={event => { setCanopyEnabled(event.target.checked); setEdited(true); clear() }} />
                Enable parachute
              </label>
              {canopyEnabled && <>
                {inputs(['deployAltitudeM', 'dragAreaM2', 'glideRatio', 'inflationDurationS'], 2)}
                <p className="field-hint">0 s is instant opening. A positive duration increases drag gradually until the canopy is fully open.</p>
              </>}
            </fieldset>
            <fieldset>
              <legend>Weather</legend>
              {weatherReference && <p className="field-hint" role="status">Applied NOAA IGRA 2.2: {weatherLabel}. Editing density or wind switches to manual weather.</p>}
              <label className="field-toggle">
                <input type="checkbox" disabled={mode === 'gravity-only'} checked={gustEnabled} onChange={event => { setGustEnabled(event.target.checked); setWeatherReference(null); setWeatherLabel(''); setEdited(true); clear() }} />
                Enable wind gust
              </label>
              {gustEnabled && <>
                {inputs(['crosswindMps', 'verticalWindMps', 'startS', 'durationS'], 2)}
                <p className="field-hint">Positive wind blows right or down. Negative wind blows left or up.</p>
              </>}
            </fieldset>
            {atmosphereChoice === 'igra' && <WeatherPicker onApply={(density, wind, reference, label) => {
              setValues(current => ({ ...current, airDensityKgM3: String(density), crosswindMps: String(wind),
                verticalWindMps: '0', startS: '0', durationS: '3600' }))
              setGustEnabled(true)
              setWeatherReference(reference)
              setWeatherLabel(label)
              setEdited(true)
              clear()
            }} />}
            <button type="button" className="setup-learn" onClick={onLearn}>See how each input affects the run</button>
          </details>
        </div>
        <div className="setup-launch">
          {problem && <p className="form-error" id="setup-error" role="alert">{problem.message}</p>}
          <button className="button primary" type="submit" disabled={busy}>
            <PlaneTakeoff size={18} />{busy ? 'Calculating descent…' : 'Take off'}
          </button>
          <button className="button secondary random-wind-launch" type="button" disabled={busy || mode === 'gravity-only'} onClick={event => submit(event, true)} aria-describedby="random-wind-hint">
            Random wind gust
          </button>
          <p className="field-hint" id="random-wind-hint">{mode === 'gravity-only'
            ? 'Choose an air-resistance mode to run with random wind.'
            : 'Take off with a new random gust. No wind inputs needed.'}</p>
        </div>
      </form>
    </div>
  )
}
