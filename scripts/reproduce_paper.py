"""Reproduce original paper experiments using local provider data and production solver."""
import csv,json,sys,hashlib,subprocess
from dataclasses import asdict,replace
from pathlib import Path
from datetime import datetime,timezone
root=Path(__file__).resolve().parents[1];sys.path.insert(0,str(root/'backend'))
from terminal.models import Scenario,Skydiver,Environment,Canopy
from terminal.simulation import Simulation
from terminal.telemetry import parse_flysight,SAMPLES
from terminal.verification import verify
from terminal.validation import compare

out=root/'local-data/experiments';out.mkdir(parents=True,exist_ok=True)
base=Scenario(Skydiver(75,.5),Environment(),3000,canopy=Canopy(1200,2.5,.35))
inflation=[]
for step in (.05,.025,.0125):
 for duration in (0,1,3):
  result=Simulation().run(replace(base,time_step_s=step,canopy=replace(base.canopy,inflation_duration_s=duration)))
  inflation.append(dict(step=step,inflation=duration,**asdict(result.summary)))
with (out/'inflation-refinement.csv').open('w',newline='') as f:
 writer=csv.DictWriter(f,fieldnames=list(inflation[0]));writer.writeheader();writer.writerows(inflation)
verification=verify(replace(base,canopy=None),5,[.1,.05,.025])
(out/'analytical-verification.json').write_text(json.dumps(verification,indent=2))
reports={}
raw=SAMPLES/'groundrush-2026.csv'
if raw.exists():
 track=parse_flysight(raw.read_text(encoding='utf-8-sig'));samples=track['samples']
 peak=max(range(len(samples)),key=lambda i:samples[i]['heightMslM'])
 first=next(p for p in samples[peak:] if p['velocityMps']>10)
 selected=[p for p in samples if first['timeS']<=p['timeS']<=first['timeS']+60]
 for name,density_model in [('constant','constant'),('standard','us-standard-1976')]:
  s=replace(base,canopy=None,initial_altitude_m=first['heightMslM'],initial_velocity_mps=first['velocityMps'],environment=Environment(density_model=density_model))
  report=compare(Simulation().run(s),s,selected,0)
  report.update(recordingSha256=hashlib.sha256(raw.read_bytes()).hexdigest(),observedAt=track['observedAt'],accepted=track['accepted'],rejected=track['rejected'])
  reports[name]=report
  (out/f'gnss-{name}.json').write_text(json.dumps(report,indent=2))
  with (out/f'gnss-{name}.csv').open('w',newline='') as f:
   writer=csv.DictWriter(f,fieldnames=list(report['rows'][0]));writer.writeheader();writer.writerows(report['rows'])
summary=dict(generatedAt=datetime.now(timezone.utc).isoformat(),baselineCommit='88656619e3ed0ee3af8c927caeaac0d3c8c075c1',inflation=inflation,
 gnss={k:dict(altitudeRmse=v['altitudeRmse'],velocityRmse=v['velocityRmse'],overlap=v['overlap'],window=v['window']) for k,v in reports.items()},
 note='Numerical reproduction of paper inputs. New MAE, bias and percentage metrics are supplementary; no fitting or independent safety validation.')
(out/'reproduction-summary.json').write_text(json.dumps(summary,indent=2));print(json.dumps(summary,indent=2))
