import { ChevronRight } from 'lucide-react'
import { useMemo, useState, type CSSProperties } from 'react'
import { sceneAssets } from './assets'
import { ExperimentLab } from './ExperimentLab'
import chooseIcon from './icons/choose.svg'
import { distance, format, outcome, type Run } from './model'
import { TrajectoryCharts } from './TrajectoryCharts'
import { TelemetryValidation } from './TelemetryValidation'
import { ValidationResults, type SavedValidation } from './ValidationResults'

const views = [
  { id: 'compare', label: 'Charts' },
  { id: 'outcomes', label: 'Scenario outcomes' },
  { id: 'experiments', label: 'Experiment Lab' },
  { id: 'validation', label: 'Measured jumps' },
  { id: 'validation-results', label: 'Validation results' },
] as const

export type CompareView = typeof views[number]['id']

function RunTable({ runs }: { runs: Run[] }) {
  return <div className="glass-card run-table-card">
    <h2>Run summary</h2>
    <div className="table-scroll">
      <table className="data-table">
        <thead><tr><th>Scenario</th><th>Time (s)</th><th>Contact (m/s)</th><th>Opening (m/s²)</th><th>Glide (m)</th><th>Side drift (m)</th><th>Outcome</th></tr></thead>
        <tbody>{runs.map(run => {
          const s = run.result.summary
          return <tr key={run.id} className={s.illustrativeHardContact ? 'hard-row' : ''}>
            <th scope="row">{run.title}</th><td>{format(s.durationS)}</td><td>{format(s.contactSpeedMps)}</td>
            <td>{s.openingAccelerationMps2 === null ? '—' : format(s.openingAccelerationMps2)}</td>
            <td>{distance(s.forwardGlideM)}</td><td>{distance(s.sideDriftM)}</td><td>{outcome(run.result)}</td>
          </tr>
        })}</tbody>
      </table>
    </div>
    <p>Contact speed and opening acceleration are vertical. The hard-contact pose illustrates a classroom outcome.</p>
  </div>
}

const glanceMetrics = [
  { key: 'durationS', label: 'Descent time', unit: 's' },
  { key: 'contactSpeedMps', label: 'Ground contact speed', unit: 'm/s' },
  { key: 'sideDriftM', label: 'Side drift', unit: 'm' },
] as const

function RunGlance({ first, second }: { first: Run; second?: Run }) {
  return <section className="compare-glance" aria-labelledby="glance-title">
    <h2 id="glance-title">At a glance</h2>
    <div className="compare-metrics">
      {glanceMetrics.map(({ key, label, unit }) => {
        const a = first.result.summary[key]
        const b = second?.result.summary[key]
        const delta = b === undefined ? undefined : Number((b - a).toFixed(2))
        return <div className="compare-metric" key={key}>
          <h3>{label}</h3>
          <div className="compare-values">
            <span><small>A</small><strong>{format(a)}</strong><small>{unit}</small></span>
            {b !== undefined && <span><small>B</small><strong>{format(b)}</strong><small>{unit}</small></span>}
          </div>
          {delta !== undefined && <p className="compare-delta">B − A {delta > 0 ? '+' : ''}{format(delta)} {unit}</p>}
        </div>
      })}
    </div>
  </section>
}

export function Compare({ runs, onSetup, view, onView, visible, onSimulate }: {
  onSimulate: (run: Omit<Run, 'id'>) => void
  runs: Run[]
  onSetup: () => void
  view: CompareView
  onView: (view: CompareView) => void
  visible: boolean
}) {
  const [firstId, setFirstId] = useState(runs[0]?.id)
  const [secondId, setSecondId] = useState<number | null>()
  const [validationReports,setValidationReports]=useState<SavedValidation[]>([])
  const showOutcomes = view === 'outcomes'
  const showLab = view === 'experiments'
  const showValidation = view === 'validation'
  const showValidationResults=view==='validation-results'
  const first = runs.find(run => run.id === firstId) ?? runs[0]
  const selectedSecond = secondId === undefined && runs.length > 1 ? runs.at(-1)?.id : secondId
  const second = runs.find(run => run.id === selectedSecond && run.id !== first?.id)
  const series = useMemo(() => (first ? (second ? [first, second] : [first]) : []).map((run, index) => ({
    label: (index === 0 ? 'A · ' : 'B · ') + run.title, result: run.result, styleIndex: index,
  })), [first, second])

  return <div className={'compare-page' + (showValidation ? ' validation-page' : '')} style={{ '--compare-scene': 'url("' + sceneAssets.landing + '")' } as CSSProperties}>
    <div className="page-heading">
      <div>
        {showValidation && <p className="guide-kicker">Recorded data · Empirical comparison</p>}
        <h1>{showValidationResults ? 'Validation results' : showValidation ? 'Measured jumps' : showLab ? 'Experiment Lab' : showOutcomes ? 'Compare scenario outcomes' : 'Compare descents'}</h1>
        <p>{showValidationResults ? 'Review completed measured-versus-modeled comparisons, inputs, evidence and limitations.' : showValidation ? 'Choose measured jump data and optionally add an atmospheric model to the comparison.' : showLab ? 'Vary one input and see how it changes the modeled descent.' : 'See how each run changes altitude, speed, acceleration, and the landing position.'}</p>
      </div>
      {!showLab && <button className="button secondary" onClick={onSetup}><img src={chooseIcon} alt="" />Choose a scenario</button>}
    </div>
    <nav className="compare-nav" aria-label="Compare views">
      {views.map(item => <button key={item.id} type="button" aria-current={view === item.id ? 'page' : undefined} onClick={() => onView(item.id)}>{item.label}</button>)}
    </nav>
    <div hidden={!showLab}><ExperimentLab runs={runs} visible={visible && showLab} /></div>
    <div hidden={!showValidation}><TelemetryValidation onSimulate={onSimulate} onShowResults={()=>onView('validation-results')} onComplete={(report,scenario)=>setValidationReports(previous=>[...previous,{id:(previous.at(-1)?.id??0)+1,completedAt:new Date().toISOString(),report,configuration:structuredClone(scenario)}])} /></div>
    {visible&&showValidationResults&&<ValidationResults reports={validationReports} onCompare={()=>onView('validation')}/>}
    {visible && !showLab && !showValidation && !showValidationResults && (!first ? <section className="glass-card empty-state"><h2>Start with a scenario</h2><p>Run a descent to see its trajectory and contact speed.</p><button className="button primary" onClick={onSetup}>Open setup<ChevronRight size={16} /></button></section> :
      showOutcomes ? <RunTable runs={runs} /> : <>
        <div className="compare-controls">
          <label>Run A<select value={first.id} onChange={event => {
            const id = Number(event.target.value)
            setFirstId(id)
            if (id === second?.id) setSecondId(null)
          }}>{runs.map(run => <option key={run.id} value={run.id}>#{run.id} {run.title}</option>)}</select></label>
          <label>Run B<select value={second?.id ?? ''} onChange={event => setSecondId(event.target.value ? Number(event.target.value) : null)}>
            <option value="">Select a run</option>
            {runs.filter(run => run.id !== first.id).map(run => <option key={run.id} value={run.id}>#{run.id} {run.title}</option>)}
          </select></label>
          {runs.length < 2 && <span>Run a second scenario to compare traces.</span>}
        </div>
        <RunGlance first={first} second={second} />
        <TrajectoryCharts series={series} />
        <RunTable runs={second ? [first, second] : [first]} />
      </>)}
  </div>
}
