import { useState } from 'react'

const fields=[
  ['groundElevationM','Ground elevation MSL (m)'],['massKg','Total mass including equipment (kg)'],
  ['bodyDragAreaM2','Effective body drag area (m²)'],['airDensityKgM3','Measured air density (kg/m³)'],
  ['windowStartS','Confirmed phase start (elapsed s)'],['windowEndS','Confirmed phase end (elapsed s)'],
  ['deployAltitudeM','Deployment altitude AGL (m)'],['canopyDragAreaM2','Canopy drag area (m²)'],
  ['inflationDurationS','Canopy inflation duration (s)'],
] as const
type Key=typeof fields[number][0]
export type ConditionProfile=Partial<Record<Key,number>> & {evidence?:string;location?:string;phase?:string}
export interface AppliedConditions { supplied:ConditionProfile; atmosphere:'keep'|'standard'|'measured'; phase:string; appliedAt:string }

export function RecordingConditions({profile,lastTime,onApply,onChange}: {profile?:ConditionProfile;lastTime:number;onApply:(value:AppliedConditions)=>void;onChange:()=>void}){
  const [enabled,setEnabled]=useState(false)
  const [values,setValues]=useState<Record<Key,string>>(()=>Object.fromEntries(fields.map(([key])=>[key,profile?.[key]===undefined?'':String(profile[key])])) as Record<Key,string>)
  const [evidence,setEvidence]=useState(profile?.evidence??''),[location,setLocation]=useState(profile?.location??'')
  const [phase,setPhase]=useState(profile?.phase??'Unverified phase'),[atmosphere,setAtmosphere]=useState<AppliedConditions['atmosphere']>('keep')
  const [error,setError]=useState(''),[applied,setApplied]=useState(false)
  function changed(){setApplied(false);setError('');onChange()}
  function apply(){
    setError('')
    const supplied:ConditionProfile={evidence:evidence.trim(),location:location.trim(),phase}
    for(const [key,label] of fields){
      if(!values[key].trim())continue
      const n=Number(values[key])
      const zeroAllowed=key==='windowStartS'||key==='windowEndS'||key==='inflationDurationS'
      if(!Number.isFinite(n)||(key!=='groundElevationM'&&(zeroAllowed?n<0:n<=0))){setError('Enter a valid value for '+label+'.');return}
      supplied[key]=n
    }
    if(!evidence.trim()){setError('Describe where these conditions came from before applying them.');return}
    if((supplied.windowStartS===undefined)!==(supplied.windowEndS===undefined)){setError('Enter both the confirmed phase start and end.');return}
    if(supplied.windowStartS!==undefined&&supplied.windowEndS!==undefined&&(supplied.windowEndS<=supplied.windowStartS||supplied.windowEndS>lastTime)){setError('Choose a phase window within the recording, with its end after its start.');return}
    if(atmosphere==='measured'&&supplied.airDensityKgM3===undefined){setError('Enter documented measured air density, or keep the current atmosphere.');return}
    if(supplied.airDensityKgM3!==undefined&&atmosphere!=='measured'){setError('Choose Use documented measured density to apply the supplied density.');return}
    const canopyFields=[supplied.deployAltitudeM,supplied.canopyDragAreaM2,supplied.inflationDurationS]
    if(phase==='Free fall'&&canopyFields.some(v=>v!==undefined)){setError('Free-fall matching disables the canopy. Clear the canopy conditions or select a deployment/canopy phase.');return}
    if(canopyFields.some(v=>v!==undefined)&&(supplied.deployAltitudeM===undefined||supplied.canopyDragAreaM2===undefined)){setError('Provide both deployment altitude and canopy drag area when applying canopy conditions.');return}
    if(!fields.some(([key])=>supplied[key]!==undefined)&&atmosphere==='keep'&&phase==='Unverified phase'){setError('Supply at least one condition or choose an atmosphere assumption.');return}
    onApply({supplied,atmosphere,phase,appliedAt:new Date().toISOString()});setApplied(true)
  }
  return <section className="recording-conditions">
    <label className="field-toggle"><input type="checkbox" checked={enabled} onChange={e=>{setEnabled(e.target.checked);setError('')}}/>Match recording conditions (optional)</label>
    {enabled&&<div className="dataset-source">
      <h3>Use documented jump conditions</h3><p className="field-hint">GPS supplies paired altitude and velocity. It does not establish mass, effective drag, ground elevation or weather. Leave unknown fields blank; applying this option preserves their current values as assumptions. Better agreement is not guaranteed.</p>
      {!profile&&<p className="field-hint">No documented condition profile is attached to this recording. Use the jump log, equipment records or matched weather evidence; the demo defaults are not measured conditions.</p>}
      <div className="input-grid columns-2">{fields.map(([key,label])=><label className="input-label" key={key}>{label}<input type="number" step="any" value={values[key]} placeholder="Unknown — leave blank" onChange={e=>{setValues(v=>({...v,[key]:e.target.value}));changed()}}/></label>)}</div>
      <label className="input-label">Condition source or evidence<input value={evidence} onChange={e=>{setEvidence(e.target.value);changed()}} placeholder="Jump log, equipment record, weather source and observation date"/></label>
      <label className="input-label">Jump location (if documented)<input value={location} onChange={e=>{setLocation(e.target.value);changed()}}/></label>
      <label className="input-label">Confirmed recording phase<select aria-label="Confirmed recording phase" value={phase} onChange={e=>{setPhase(e.target.value);changed()}}><option>Unverified phase</option><option>Free fall</option><option>Deployment interval</option><option>Canopy descent</option></select></label>
      <label className="input-label">Atmosphere for matching<select aria-label="Atmosphere for matching" value={atmosphere} onChange={e=>{setAtmosphere(e.target.value as AppliedConditions['atmosphere']);changed()}}><option value="keep">Keep current atmosphere</option><option value="measured">Use documented measured density</option><option value="standard">Use standard atmosphere as an assumption</option></select></label>
      <p className="field-hint">A confirmed free-fall phase disables the canopy. Canopy settings are applied only when deployment altitude and drag area are both supplied. To use IGRA, keep the current atmosphere and apply a suitable observation with the existing weather controls. Horizontal wind does not fix vertical free-fall mismatch in this model. Hiding this panel does not undo applied settings.</p>
      {error&&<p className="form-error" role="alert">{error}</p>}
      <button type="button" className="button secondary" onClick={apply}>Apply recording conditions</button>
      {applied&&<p role="status">Supplied conditions applied. Review the descent settings before comparing. Unknown values remain assumptions.</p>}
    </div>}
  </section>
}
