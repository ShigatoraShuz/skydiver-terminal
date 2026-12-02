import { ReportValues } from './ReportValues'
import { useState, type CSSProperties } from 'react'
import { BookOpen, Download, FlaskConical, ShieldCheck } from 'lucide-react'
import { sceneAssets } from './assets'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { format, presets, type Scenario } from './model'
import { scienceRequest, exportJson } from './science'

interface Row { step: number; altitude: number; velocity: number; altitudeError: number; velocityError: number; altitudeRelativeError: number | null; velocityRelativeError: number | null; altitudeLossRelativeError: number | null; altitudeOrder: number | null; velocityOrder: number | null }
interface Report { rows: Row[]; curves: {time:number; numericalAltitude:number; analyticalAltitude:number; numericalVelocity:number; analyticalVelocity:number}[]; exactAltitude:number; exactVelocity:number; terminalVelocity:number|null; note:string }

export function Verification() {
  const [mode,setMode]=useState('drag')
  const [mass,setMass]=useState('75'),[drag,setDrag]=useState('0.5'),[density,setDensity]=useState('1.225'),[time,setTime]=useState('5')
  const [report,setReport]=useState<Report|null>(null),[extra,setExtra]=useState<unknown>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false)
  const [metric,setMetric]=useState('Velocity')
  const [testReport,setTestReport]=useState<unknown>(null)
  const scenario:Scenario={...presets[0].scenario, mode:mode as 'drag'|'gravity-only', canopy:null,windGust:null, skydiver:{massKg:Number(mass),bodyDragAreaM2:mode==='gravity-only'?0:Number(drag)},environment:{gravityMps2:9.81,airDensityKgM3:Number(density)}}
  async function run(kind='convergence') {
    setBusy(true);setError('');setExtra(null);setReport(null)
    try {
      if ([mass,drag,density,time].some(v=>!v.trim()||!Number.isFinite(Number(v)))) throw new Error('Enter finite parameters.')
      if(kind==='convergence') setReport(await scienceRequest<Report>('verification/convergence',{scenario,evaluationTimeS:Number(time),steps:[.1,.05,.025,.0125]}))
      else if(kind==='inflation-refinement') setExtra(await scienceRequest('verification/'+kind,{scenario:presets[0].scenario,steps:[.05,.025,.0125]}))
      else setExtra(await scienceRequest('verification/'+kind,scenario))
    } catch(e){setError(e instanceof Error?e.message:'Calculation failed.')} finally {setBusy(false)}
  }
  function input(label:string,value:string,set:(v:string)=>void){return <label className="input-label">{label}<input type="number" step="any" value={value} onChange={e=>{set(e.target.value);setReport(null);setExtra(null)}} /></label>}
  return <article className="compare-page science-page" style={{ '--compare-scene': 'url("'+sceneAssets.landing+'")' } as CSSProperties}>
    <div className="page-heading"><div><p className="guide-kicker">Numerical evidence</p><h1>Model Verification</h1><p>Compare Forward Euler with independent analytical references. These are numerical checks, not empirical safety validation.</p></div><a className="button secondary" href="#learn"><BookOpen size={16}/>Explore the equations</a></div>
    <div className="lab-grid verification-config">
    <section className="form-card"><div className="dataset-source-heading"><FlaskConical aria-hidden="true"/><div><h2>Analytical versus Forward Euler</h2><p>Choose a benchmark and configure its inputs.</p></div></div><fieldset className="lab-fields" disabled={busy}>
      <label className="input-label">Benchmark<select aria-label="Benchmark" value={mode} onChange={e=>{setMode(e.target.value);setReport(null);setExtra(null)}}><option value="drag">Constant quadratic drag</option><option value="gravity-only">Gravity only</option></select></label>
      <div className="input-grid columns-2">{input('Mass (kg)',mass,setMass)}{input('Effective body drag area (m²)',drag,setDrag)}{input('Density (kg/m³)',density,setDensity)}{input('Evaluation time (s, up to 20)',time,setTime)}</div>
      <div className="dataset-footer"><button className="button primary" onClick={()=>void run()}><FlaskConical size={17}/>Calculate verification</button></div>
      <div className="verification-tools"><button className="button secondary" onClick={()=>void run('terminal-velocity')}>Check terminal velocity</button><button className="button secondary" onClick={()=>void run('consistency')}>Check physical consistency</button><button className="button secondary" onClick={()=>void run('inflation-refinement')}>Research inflation refinement</button></div>
    </fieldset>{busy&&<p className="field-hint" role="status">Calculating with the Python solver…</p>}{error&&<p className="form-error" role="alert">{error}</p>}</section>
    <aside className="scenario-card verification-context"><p className="guide-kicker">The reference conditions</p><h2>One model. Four step sizes.</h2><p>Keep the physical inputs fixed while refining the numerical step.</p><dl className="lab-base-inputs"><div><dt>Release altitude</dt><dd>3,000 <small>m</small></dd></div><div><dt>Initial velocity</dt><dd>0 <small>m/s</small></dd></div><div><dt>Gravity</dt><dd>9.81 <small>m/s²</small></dd></div><div><dt>Atmosphere</dt><dd>Constant density</dd></div><div><dt>Wind and canopy</dt><dd>Disabled</dd></div><div><dt>Time steps</dt><dd>0.1 · 0.05 · 0.025 · 0.0125 <small>s</small></dd></div></dl><p className="field-hint">Gravity-only ignores drag area and has no finite terminal velocity. Verification checks the equations and their implementation; it does not establish real-jump accuracy.</p></aside>
    </div>
    {report&&<section className="glass-card science-results"><div className="dataset-results-heading"><div><p className="guide-kicker">Calculated evidence</p><h2>Calculated error and convergence</h2></div><button className="button secondary" onClick={()=>exportJson('verification.json',report)}><Download size={16}/>Export verification JSON</button></div>
      <dl className="dataset-metrics"><div><dt>Exact altitude</dt><dd>{format(report.exactAltitude)} <small>m</small></dd></div><div><dt>Exact velocity</dt><dd>{format(report.exactVelocity)} <small>m/s</small></dd></div><div><dt>Terminal velocity</dt><dd>{format(report.terminalVelocity)} <small>m/s</small></dd></div></dl>
      <p className="field-hint">Exact altitude {format(report.exactAltitude)} m; velocity {format(report.exactVelocity)} m/s; terminal velocity {format(report.terminalVelocity)} m/s.</p><p className="experiment-scroll-hint">Scroll sideways to compare all error metrics.</p>
      <div className="table-scroll" tabIndex={0}><table className="data-table"><thead><tr>{['Step (s)','Velocity error (m/s)','Altitude error (m)','Velocity error (%)','Altitude error (%)','Altitude-loss error (%)','Velocity order','Altitude order'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{report.rows.map(r=><tr key={r.step}>{[r.step,r.velocityError,r.altitudeError,r.velocityRelativeError,r.altitudeRelativeError,r.altitudeLossRelativeError,r.velocityOrder,r.altitudeOrder].map((v,i)=><td key={i}>{format(v,6)}</td>)}</tr>)}</tbody></table></div>
      <p>Relative error is N/A for a zero reference. Altitude percentage uses full altitude; altitude-loss percentage uses distance fallen. Observed order should approach one in smooth cases; this is not a universal guarantee.</p>
      <div className="science-plot"><div className="dataset-results-heading"><h3>Analytical and numerical trajectory</h3><label className="input-label">Graph<select value={metric} onChange={e=>setMetric(e.target.value)}><option>Velocity</option><option>Altitude</option></select></label></div><p className="field-hint">Solid cyan: analytical reference · dashed amber: finest Euler step.</p>
      <div className="validation-chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={report.curves}><CartesianGrid stroke="#293c54"/><XAxis dataKey="time" type="number" domain={[0,'dataMax']} tick={{fill:'#acbdd3',fontSize:11}}/><YAxis tick={{fill:'#acbdd3',fontSize:11}}/><Tooltip contentStyle={{background:'#121d2b',borderColor:'#374962',color:'#eaf1fc'}}/><Line name="Analytical" dataKey={'analytical'+metric} stroke="#91dfff" dot={false} isAnimationActive={false}/><Line name="Finest Euler" dataKey={'numerical'+metric} stroke="#ffcc8c" strokeDasharray="4 4" dot={false} isAnimationActive={false}/></LineChart></ResponsiveContainer></div></div></section>}
    {extra!==null&&<section className="glass-card science-results"><div className="dataset-results-heading"><h2>Computed benchmark report</h2><button className="button secondary" onClick={()=>exportJson('benchmark.json',extra)}><Download size={16}/>Export report</button></div><ReportValues value={extra}/></section>}
    <section className="glass-card science-results"><div className="dataset-source-heading"><ShieldCheck aria-hidden="true"/><div><h2>Automated test evidence</h2><p>Read the report generated by the local test runner.</p></div></div><p className="field-hint">This action never executes tests on the server.</p><button className="button secondary" onClick={()=>void scienceRequest('verification/test-report').then(setTestReport).catch(e=>setError(e.message))}>Load generated test report</button>{testReport!==null&&<ReportValues value={testReport}/>}<div className="dataset-footer"><a className="button secondary" href="#experiments">Open sensitivity experiments</a><a className="button secondary" href="#validation">Open empirical validation</a></div></section>
  </article>
}
