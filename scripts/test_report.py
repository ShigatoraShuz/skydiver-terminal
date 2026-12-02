"""Run tests locally and record actual results and a source fingerprint. No server execution."""
import hashlib,json,subprocess,sys
from pathlib import Path
from datetime import datetime,timezone
from xml.etree import ElementTree as ET

root=Path(__file__).resolve().parents[1]
out=root/'local-data';out.mkdir(exist_ok=True)
xml=out/'backend-tests.xml'
result=subprocess.run([sys.executable,'-m','pytest','-q','--junitxml='+str(xml)],cwd=root)
suites=ET.parse(xml).getroot()
cases=suites.findall('.//testcase')
sources={str(p.relative_to(root)).replace('\\','/'):hashlib.sha256(p.read_bytes()).hexdigest() for folder in ('backend','frontend/src') for p in (root/folder).rglob('*') if p.is_file() and p.suffix in ('.py','.ts','.tsx','.json','.css') and '__pycache__' not in str(p)}
report=dict(generatedAt=datetime.now(timezone.utc).isoformat(),exitCode=result.returncode,tests=len(cases),failures=sum(c.find('failure') is not None for c in cases),errors=sum(c.find('error') is not None for c in cases),skipped=sum(c.find('skipped') is not None for c in cases),durationSeconds=sum(float(c.get('time',0)) for c in cases),sourceSha256=sources,command='python -m pytest -q --junitxml=local-data/backend-tests.xml',note='Point-in-time numerical/software verification; source fingerprints identify the tested files.')
(out/'verification-test-report.json').write_text(json.dumps(report,indent=2),encoding='utf8')
raise SystemExit(result.returncode)
