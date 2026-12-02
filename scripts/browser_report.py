"""Run the current browser suites locally and save actual outcomes."""
import json,os,subprocess,sys,time
from pathlib import Path
from datetime import datetime,timezone
root=Path(__file__).resolve().parents[1]
results=[]
for suite in ('scientific_flow.py','weather_flow.py','data_options_flow.py','measurement_selection_flow.py','validation_results_flow.py','recording_conditions_flow.py'):
 start=time.monotonic()
 run=subprocess.run([sys.executable,str(root/'tests'/suite)],cwd=root,env=os.environ.copy(),capture_output=True,text=True,encoding='utf8',errors='replace')
 item=dict(suite=suite,exitCode=run.returncode,durationSeconds=round(time.monotonic()-start,3),stdout=run.stdout,stderr=run.stderr)
 results.append(item);print(json.dumps(item),flush=True)
out=root/'local-data/browser-test-report.json'
out.write_text(json.dumps(dict(generatedAt=datetime.now(timezone.utc).isoformat(),baseUrl=os.getenv('TERMINAL_BASE_URL','http://127.0.0.1:5175'),suites=results,
 legacySuite='browser_flow.py is preserved but targets obsolete preview controls; it is not counted as passing.'),indent=2),encoding='utf8')
raise SystemExit(1 if any(r['exitCode'] for r in results) else 0)
