import { format } from './model'

const labels:Record<string,string>={finiteStates:'All calculated states are finite',increasingTime:'Time advances throughout the run',groundContact:'Trajectory ends at ground level',dragOpposesRelativeMotion:'Drag opposes air-relative motion',gravityOnlyAcceleration:'Gravity-only acceleration equals gravity',deploymentAltitude:'Deployment occurs at the configured altitude',deploymentOccurred:'Parachute deployment is recorded',eventVelocityContinuity:'Velocity remains continuous at deployment',gradualDeploymentForceContinuity:'Force remains continuous when gradual opening begins'}
const columns=[['step','Time step (s)'],['inflation','Opening duration (s)'],['duration_s','Descent time (s)'],['contact_speed_mps','Contact speed (m/s)'],['deployment_time_s','Deployment time (s)'],['full_inflation_time_s','Full inflation time (s)'],['peak_opening_deceleration_mps2','Peak deceleration (m/s²)'],['inflation_altitude_loss_m','Altitude lost during opening (m)']] as const
function record(value:unknown):Record<string,unknown>{return value!==null&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{}}
function text(value:unknown,digits=2){return value==null?'N/A':typeof value==='number'?format(value,digits):String(value)}

export function ReportValues({value}:{value:unknown}){
  const data=record(value),checks=record(data.checks)
  const rows=Array.isArray(data.rows)?data.rows.map(record):[]
  const count=typeof data.tests==='number'?data.tests:null
  const metrics:[string,unknown][] = count!==null ? [['Tests run',count],['Passed',count-Number(data.failures??0)-Number(data.errors??0)-Number(data.skipped??0)],['Failed',data.failures],['Errors',data.errors],['Skipped',data.skipped],['Duration (s)',data.durationSeconds]] : 'theoretical' in data ? [['Theoretical terminal velocity (m/s)',data.theoretical],['Simulated terminal velocity (m/s)',data.numerical],['Net acceleration (m/s²)',data.acceleration]] : []
  return <div className="report-values" aria-label="Report values">
    {typeof data.status==='string'&&<p className="evaluation-assessment" role="status"><strong>{data.status}</strong>{typeof data.isCurrentSource==='boolean'&&<span>{data.isCurrentSource?'Report matches the current program.':'The program has changed since these tests were run.'}</span>}</p>}
    {metrics.length>0&&<dl className="dataset-metrics">{metrics.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{text(value,count!==null&&label!=='Duration (s)'?0:2)}</dd></div>)}</dl>}
    {typeof data.generatedAt==='string'&&<p className="field-hint">Generated {new Date(data.generatedAt).toLocaleString()}.</p>}
    {Object.keys(checks).length>0&&<div className="table-scroll" tabIndex={0}><table className="data-table"><thead><tr><th>Physical consistency check</th><th>Result</th></tr></thead><tbody>{Object.entries(checks).map(([key,passed])=><tr key={key}><th scope="row">{labels[key]??key.replace(/([A-Z])/g,' $1')}</th><td>{passed===true?'Passed':passed===false?'Failed':'N/A'}</td></tr>)}</tbody></table></div>}
    {rows.length>0&&<><p className="experiment-scroll-hint">Scroll sideways to see all calculated values.</p><div className="table-scroll" tabIndex={0}><table className="data-table"><thead><tr>{columns.map(([key,label])=><th key={key}>{label}</th>)}</tr></thead><tbody>{rows.map((row,i)=><tr key={i}>{columns.map(([key])=><td key={key}>{text(row[key],key==='step'?4:2)}</td>)}</tr>)}</tbody></table></div></>}
    {typeof data.note==='string'&&<p className="field-hint">{data.note}</p>}
  </div>
}
