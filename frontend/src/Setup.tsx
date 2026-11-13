import { ArrowRight, Play } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { presets, type InputIssue, type Scenario } from './model'
import { scenarioFieldKeys, scenarioFields as fields, type ScenarioField as Field } from './scenarioFields'

type Values = Record<Field, string>

function toValues(scenario: Scenario): Values {
  const canopy = scenario.canopy ?? { deployAltitudeM: scenario.initialAltitudeM * 0.4, dragAreaM2: scenario.skydiver.bodyDragAreaM2 * 5, glideRatio: 0.35 }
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
  const [gustEnabled, setGustEnabled] = useState(false)
  const [edited, setEdited] = useState(false)
  const [localIssue, setLocalIssue] = useState<InputIssue | null>(null)
  const problem = localIssue ?? issue

  function clear() {
    setLocalIssue(null)
    onClear()
  }

  function select(preset: typeof selected) {
    setSelected(preset)
    setValues(toValues(preset.scenario))
    setCanopyEnabled(Boolean(preset.scenario.canopy))
    setGustEnabled(Boolean(preset.scenario.windGust))
    setEdited(false)
    clear()
  }

  function update(field: Field, value: string) {
    setValues(current => ({ ...current, [field]: value }))
    setEdited(true)
    clear()
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    clear()
    const enabled = scenarioFieldKeys.filter(key => {
      const { path } = fields[key]
      return (!path.startsWith('canopy.') || canopyEnabled) && (!path.startsWith('windGust.') || gustEnabled)
    })
    const missing = enabled.find(key => !values[key].trim() || !Number.isFinite(Number(values[key])))
    if (missing) {
      const { label, path } = fields[missing]
      setLocalIssue({ field: path, message: 'Enter a finite value for ' + label.toLowerCase() + '.', code: 'invalid_input' })
      return
    }
    const n = (field: Field) => Number(values[field])
    onRun({
      skydiver: { massKg: n('massKg'), bodyDragAreaM2: n('bodyDragAreaM2') },
      environment: { gravityMps2: n('gravityMps2'), airDensityKgM3: n('airDensityKgM3') },
      initialAltitudeM: n('initialAltitudeM'),
      initialVelocityMps: n('initialVelocityMps'),
      timeStepS: n('timeStepS'),
      canopy: canopyEnabled ? { deployAltitudeM: n('deployAltitudeM'), dragAreaM2: n('dragAreaM2'), glideRatio: n('glideRatio') } : null,
      windGust: gustEnabled ? { startS: n('startS'), durationS: n('durationS'), crosswindMps: n('crosswindMps'), verticalWindMps: n('verticalWindMps') } : null,
    }, selected.title + (edited ? ' · edited' : ''))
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
    <>
      <div className="page-heading"><div><h1>Scenario setup</h1><p>Choose a scenario or edit the inputs before you run it.</p></div></div>
      <div className="setup-grid">
        <form className="form-card" onSubmit={submit} noValidate>
          <fieldset>
            <legend>Release conditions</legend>
            {inputs(['massKg', 'initialAltitudeM', 'initialVelocityMps', 'timeStepS'], 2)}
          </fieldset>
          <fieldset>
            <legend>Atmosphere and body drag</legend>
            {inputs(['airDensityKgM3', 'bodyDragAreaM2', 'gravityMps2'], 3)}
          </fieldset>
          <fieldset>
            <legend>Parachute</legend>
            <label className="field-toggle">
              <input type="checkbox" checked={canopyEnabled} onChange={event => { setCanopyEnabled(event.target.checked); setEdited(true); clear() }} />
              Enable parachute
            </label>
            {canopyEnabled && inputs(['deployAltitudeM', 'dragAreaM2', 'glideRatio'], 3)}
          </fieldset>
          <fieldset>
            <legend>Weather</legend>
            <label className="field-toggle">
              <input type="checkbox" checked={gustEnabled} onChange={event => { setGustEnabled(event.target.checked); setEdited(true); clear() }} />
              Enable wind gust
            </label>
            {gustEnabled && <>
              {inputs(['crosswindMps', 'verticalWindMps', 'startS', 'durationS'], 4)}
              <p className="field-hint">Positive wind blows right or down. Negative wind blows left or up.</p>
            </>}
          </fieldset>
          {problem && <p className="form-error" id="setup-error" role="alert">{problem.message}</p>}
          <button className="button primary" type="submit" disabled={busy}>
            <Play size={16} />{busy ? 'Calculating descent…' : 'Run this scenario'}
          </button>
        </form>
        <aside className="scenario-card" aria-labelledby="scenarios-heading">
          <h2 id="scenarios-heading">Scenarios</h2>
          <p>Select an example to fill the inputs.</p>
          <div className="scenario-list">
            {presets.map(preset => (
              <button key={preset.id} className="scenario-option" aria-pressed={selected.id === preset.id} onClick={() => select(preset)}>
                <span><strong>{preset.title}</strong><small>{preset.description}</small></span>
                {selected.id === preset.id ? <Play size={16} /> : <ArrowRight size={16} />}
              </button>
            ))}
          </div>
          <button className="button secondary compact w-full" onClick={onLearn}>See how each input affects the run</button>
        </aside>
      </div>
    </>
  )
}

