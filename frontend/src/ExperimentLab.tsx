import { Download, FlaskConical, Square } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { calculate, distance, format, presets, SimulationRequestError, type Run, type Scenario, type SimulationResult } from './model'
import { scenarioFieldKeys, scenarioFields, type ScenarioField } from './scenarioFields'
import { TrajectoryCharts, trajectoryMetrics, type TrajectoryMetric } from './TrajectoryCharts'
import { exportJson } from './science'
import { ExperimentPlayback } from './ExperimentPlayback'

const classroomExperiments: {field:ScenarioField; values:number[]; bodyOnly?:boolean}[] = [
  {field:'massKg',values:[60,75,90]}, {field:'initialAltitudeM',values:[1000,2000,3000],bodyOnly:true},
  {field:'deployAltitudeM',values:[600,900,1200]}, {field:'bodyDragAreaM2',values:[.35,.5,.65]},
  {field:'dragAreaM2',values:[2.5,5,10]}, {field:'airDensityKgM3',values:[1,1.225,1.4]},
  {field:'inflationDurationS',values:[0,1,3]}, {field:'timeStepS',values:[.1,.05,.025]},
]

interface BaseScenario {
  id: string
  name: string
  scenario: Scenario
}

type TrialStatus = 'Queued' | 'Running' | 'Completed' | 'Failed' | 'Cancelled'
interface Trial {
  value: number
  status: TrialStatus
  result?: SimulationResult
  error?: string
}

interface Experiment {
  base: BaseScenario
  field: ScenarioField
  trials: Trial[]
  running: boolean
}

const presetBases = presets.map(preset => ({ id: 'preset-' + preset.id, name: preset.title, scenario: preset.scenario }))
const reference = presetBases[0]
const valueLabels = ['Value 1', 'Value 2', 'Value 3']

function startingValues(base: BaseScenario, field: ScenarioField) {
  if (field === 'inflationDurationS') return ['0', '1', '3']
  if (base.id === reference.id && field === 'dragAreaM2') return ['2.5', '5.0', '10.0']
  return [String(scenarioFields[field].read(base.scenario)), '', '']
}

function downloadCsv(experiment: Experiment) {
  const field = scenarioFields[experiment.field]
  const rows = [
    ['base_scenario', 'input', 'unit', 'tested_value', 'status', 'deployment_time_s', 'descent_time_s',
      'vertical_contact_speed_mps', 'opening_acceleration_mps2', 'forward_glide_m', 'sideways_drift_m', 'error',
      ...(experiment.field === 'inflationDurationS' ? ['peak_opening_deceleration_mps2', 'inflation_altitude_loss_m'] : [])],
    ...experiment.trials.map(trial => {
      const result = trial.result?.summary
      return [
        experiment.base.name, field.label, field.unit, trial.value, trial.status,
        result?.deploymentTimeS, result?.durationS, result?.contactSpeedMps,
        result?.openingAccelerationMps2, result?.forwardGlideM, result?.sideDriftM, trial.error,
        ...(experiment.field === 'inflationDurationS' ? [result?.peakOpeningDecelerationMps2, result?.inflationAltitudeLossM] : []),
      ]
    }),
  ]
  const csv = rows.map(row => row.map(cell => {
    if (typeof cell === 'number') return String(cell)
    return cell == null ? '' : '"' + cell.replaceAll('"', '""') + '"'
  }).join(',')).join('\r\n') + '\r\n'
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = 'terminal-experiment.csv'
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

function BaseInputs({ base, field }: { base: BaseScenario; field: ScenarioField }) {
  return (
    <aside className="scenario-card" aria-labelledby="base-inputs-heading">
      <h2 id="base-inputs-heading">Base inputs</h2>
      <p>{base.name}</p>
      <dl className="lab-base-inputs">
        {scenarioFieldKeys.map(key => {
          const definition = scenarioFields[key]
          const value = definition.read(base.scenario)
          if (value === undefined) return null
          return <div className={key === field ? 'varied-input' : undefined} key={key}>
            <dt>{definition.label}{key === field && <span>Varied</span>}</dt>
            <dd className="number">{String(value)} <small>{definition.unit}</small></dd>
          </div>
        })}
        {!base.scenario.canopy && <div><dt>Parachute</dt><dd>Disabled</dd></div>}
        {!base.scenario.windGust && <div><dt>Wind gust</dt><dd>Disabled</dd></div>}
      </dl>
    </aside>
  )
}

function ResultTable({ experiment }: { experiment: Experiment }) {
  const { label, unit } = scenarioFields[experiment.field]
  const inflation = experiment.field === 'inflationDurationS'
  const completed = experiment.trials.filter(trial => trial.result).length
  const finished = experiment.trials.filter(trial => trial.status !== 'Queued' && trial.status !== 'Running').length
  return (
    <section className="glass-card run-table-card experiment-results" aria-labelledby="experiment-results-heading">
      <div className="lab-results-header">
        <div>
          <h2 id="experiment-results-heading">Experiment results</h2>
          <p>{experiment.base.name} · {label}</p>
        </div>
        <button className="button secondary" disabled={experiment.running || completed === 0} onClick={() => downloadCsv(experiment)}>
          <Download size={16} />Download CSV
        </button>
      </div>
      <p role="status" className="experiment-progress">{experiment.running
        ? finished + ' of ' + experiment.trials.length + ' values finished.'
        : completed + ' of ' + experiment.trials.length + ' values completed.'}</p>
      <p className="experiment-scroll-hint">Scroll the table sideways to see all measurements.</p>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Experiment results table">
        <table className="data-table experiment-table">
          <thead><tr>
            <th scope="col">Tested value ({unit})</th><th scope="col">Status</th><th scope="col">Deployment time (s)</th>
            <th scope="col">Descent time (s)</th><th scope="col">Contact speed (m/s)</th><th scope="col">Opening accel. (m/s²)</th>
            {inflation && <><th scope="col">Peak deceleration (m/s&sup2;)</th><th scope="col">Altitude lost before full inflation (m)</th></>}
            <th scope="col">Forward glide (m)</th><th scope="col">Sideways drift (m)</th>
          </tr></thead>
          <tbody>{experiment.trials.map(trial => {
            const summary = trial.result?.summary
            return <tr key={trial.value}>
              <th scope="row">{inflation ? trial.value === 0 ? '0 (instant)' : String(trial.value) + ' (gradual)' : String(trial.value)}</th>
              <td className="trial-status">
                <span className={'trial-badge ' + trial.status.toLowerCase()}>{trial.status}</span>
                {trial.error && <span className="trial-error">{trial.error}</span>}
              </td>
              <td>{summary?.deploymentTimeS == null ? '—' : format(summary.deploymentTimeS)}</td>
              <td>{summary ? format(summary.durationS) : '—'}</td>
              <td>{summary ? format(summary.contactSpeedMps) : '—'}</td>
              <td>{summary?.openingAccelerationMps2 == null ? '—' : format(summary.openingAccelerationMps2)}</td>
              {inflation && <>
                <td>{summary?.peakOpeningDecelerationMps2 == null ? '-' : format(summary.peakOpeningDecelerationMps2)}</td>
                <td>{summary?.inflationAltitudeLossM != null ? format(summary.inflationAltitudeLossM) : summary ? 'Incomplete at contact' : '-'}</td>
              </>}
              <td>{summary ? distance(summary.forwardGlideM) : '—'}</td>
              <td>{summary ? distance(summary.sideDriftM) : '—'}</td>
            </tr>
          })}</tbody>
        </table>
      </div>
      {inflation && <p>Peak deceleration is the largest modeled vertical slowdown during opening. Altitude loss is measured from deployment to full inflation.</p>}
      <p>Contact speed and opening acceleration are vertical. Positive side drift is to the right.</p>
      <button className="button secondary" onClick={()=>exportJson('experiment.json',experiment)}>Export full configuration and results</button>
      {experiment.trials.filter(t=>t.result).length===3&&<p>Observed contact speeds, in configured trial order: {experiment.trials.map(t=>format(t.result!.summary.contactSpeedMps)).join(' → ')} m/s. This is a controlled classroom comparison, not a general safety conclusion.</p>}
    </section>
  )
}

export function ExperimentLab({ runs, visible }: { runs: Run[]; visible: boolean }) {
  const [baseId, setBaseId] = useState(reference.id)
  const [field, setField] = useState<ScenarioField>('dragAreaM2')
  const [values, setValues] = useState(() => startingValues(reference, 'dragAreaM2'))
  const [formIssue, setFormIssue] = useState<{ index: number; message: string } | null>(null)
  const [experiment, setExperiment] = useState<Experiment | null>(null)
  const [metric, setMetric] = useState<TrajectoryMetric>('velocityMps')
  const operation = useRef<AbortController | null>(null)
  const completedBases = runs.map(run => ({ id: 'run-' + run.id, name: '#' + run.id + ' ' + run.title, scenario: run.scenario }))
  const bases = [...presetBases, ...completedBases]
  const base = bases.find(item => item.id === baseId) ?? reference
  const available = scenarioFieldKeys.filter(key => scenarioFields[key].read(base.scenario) !== undefined)
  const { unit } = scenarioFields[field]
  const running = experiment?.running ?? false
  const series = useMemo(() => experiment?.trials.flatMap((trial, index) => trial.result
    ? [{ label: String(trial.value) + ' ' + scenarioFields[experiment.field].unit, result: trial.result, styleIndex: index }]
    : []) ?? [], [experiment])
  const playbackRuns = useMemo(() => experiment?.trials.flatMap((trial, index) => trial.result ? [{
    id: index, title: scenarioFields[experiment.field].label + ': ' + trial.value + ' ' + scenarioFields[experiment.field].unit,
    scenario: scenarioFields[experiment.field].withValue(experiment.base.scenario, trial.value), result: trial.result,
  }] : []) ?? [], [experiment])

  useEffect(() => () => operation.current?.abort(), [])

  function selectBase(id: string) {
    const selection = bases.find(item => item.id === id)
    if (!selection) return
    const nextField = scenarioFields[field].read(selection.scenario) === undefined ? 'massKg' : field
    setBaseId(id)
    setField(nextField)
    setValues(startingValues(selection, nextField))
    setFormIssue(null)
  }

  function selectField(key: ScenarioField) {
    setField(key)
    if (key === 'inflationDurationS') setMetric('accelerationMps2')
    setValues(startingValues(base, key))
    setFormIssue(null)
  }

  async function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (operation.current) return
    const numbers = values.map(Number)
    const invalid = values.findIndex((value, index) => !value.trim() || !Number.isFinite(numbers[index]))
    if (invalid !== -1) {
      setFormIssue({ index: invalid, message: 'Enter a finite number for ' + valueLabels[invalid].toLowerCase() + '.' })
      return
    }
    const duplicate = numbers.findIndex((value, index) => numbers.indexOf(value) !== index)
    if (duplicate !== -1) {
      setFormIssue({ index: duplicate, message: 'Enter three distinct test values.' })
      return
    }
    setFormIssue(null)

    const snapshot = { ...base, scenario: structuredClone(base.scenario) }
    const controller = new AbortController()
    operation.current = controller
    setExperiment({ base: snapshot, field, trials: numbers.map(value => ({ value, status: 'Queued' })), running: true })
    const update = (index: number, trial: Trial) => setExperiment(current => current && ({
      ...current, trials: current.trials.map((old, i) => i === index ? trial : old),
    }))
    try {
      for (const [index, value] of numbers.entries()) {
        if (controller.signal.aborted) break
        update(index, { value, status: 'Running' })
        try {
          const result = await calculate(scenarioFields[field].withValue(snapshot.scenario, value), controller.signal)
          if (!controller.signal.aborted) update(index, { value, status: 'Completed', result })
        } catch (error) {
          if (!controller.signal.aborted) update(index, {
            value, status: 'Failed',
            error: error instanceof SimulationRequestError ? error.issue.message : 'The simulation server did not respond.',
          })
        }
      }
    } finally {
      operation.current = null
      setExperiment(current => current && ({
        ...current, running: false,
        trials: current.trials.map(trial => trial.status === 'Queued' || trial.status === 'Running' ? { ...trial, status: 'Cancelled' } : trial),
      }))
    }
  }

  return (
    <>
      <div className="lab-grid">
        <form className="form-card" onSubmit={event => void start(event)} noValidate>
          <fieldset disabled={running} className="lab-fields">
            <legend>Configure experiment</legend>
            <label className="input-label">Predefined classroom experiment<select defaultValue="" onChange={e=>{
              const choice=classroomExperiments.find(x=>x.field===e.target.value);if(!choice)return
              setBaseId(choice.bodyOnly?'preset-no-deployment':reference.id);setField(choice.field);setValues(choice.values.map(String));setFormIssue(null)
              setMetric(choice.field==='inflationDurationS'?'accelerationMps2':'velocityMps')
            }}><option value="">Choose a sensitivity experiment</option>{classroomExperiments.map(x=><option key={x.field} value={x.field}>{scenarioFields[x.field].label}{x.bodyOnly?' · no canopy':''}</option>)}</select></label>
            <label className="input-label">Base scenario
              <select value={base.id} onChange={event => selectBase(event.target.value)}>
                <optgroup label="Classroom presets">{presetBases.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</optgroup>
                {completedBases.length > 0 && <optgroup label="Completed runs">{completedBases.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</optgroup>}
              </select>
            </label>
            <label className="input-label">Input to vary
              <select value={field} onChange={event => selectField(event.target.value as ScenarioField)}>
                {available.map(key => <option key={key} value={key}>{scenarioFields[key].label} ({scenarioFields[key].unit})</option>)}
              </select>
            </label>
            {field === 'inflationDurationS' && <p className="field-hint">Keep a 0 s trial for instant opening and use positive durations for gradual opening.</p>}
            <div className="input-grid columns-3 lab-values">
              {valueLabels.map((label, index) => <label key={label} className="input-label">{label} ({unit})
                <input type="number" step="any" inputMode="decimal" value={values[index]}
                  aria-invalid={formIssue?.index === index || undefined}
                  aria-describedby={formIssue?.index === index ? 'experiment-input-error' : undefined}
                  onChange={event => {
                    setValues(current => current.map((value, i) => i === index ? event.target.value : value))
                    setFormIssue(null)
                  }}
                />
              </label>)}
            </div>
          </fieldset>
          {formIssue && <p className="form-error" id="experiment-input-error" role="alert">{formIssue.message}</p>}
          <div className="heading-actions">
            <button className="button primary" type="submit" disabled={running}><FlaskConical size={17} />Run experiment</button>
            {running && <button className="button secondary" type="button" onClick={() => operation.current?.abort()}><Square size={15} />Cancel</button>}
          </div>
        </form>
        <BaseInputs base={base} field={field} />
      </div>
      {experiment && <ResultTable experiment={experiment} />}
      {visible && !running && playbackRuns.length > 0 && <ExperimentPlayback runs={playbackRuns} />}
      {visible && series.length > 0 && <section className="experiment-charts" aria-labelledby="experiment-chart-heading">
        <div className="experiment-chart-heading">
          <h2 id="experiment-chart-heading">Trajectory overlay</h2>
          <label>Chart metric<select value={metric} onChange={event => setMetric(event.target.value as TrajectoryMetric)}>
            {trajectoryMetrics.map(plot => <option key={plot.key} value={plot.key}>{plot.label}</option>)}
          </select></label>
        </div>
        <TrajectoryCharts series={series} metric={metric} />
      </section>}
    </>
  )
}
