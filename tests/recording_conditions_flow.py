"""Condition matching applies documented inputs, preserves unknowns and records provenance."""
import os,json
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
BASE=os.getenv('TERMINAL_BASE_URL','http://127.0.0.1:5175')
OUT=Path('test-results');OUT.mkdir(exist_ok=True)
with sync_playwright() as p:
 b=p.chromium.launch()
 for width in (1280,390):
  page=b.new_page(viewport=dict(width=width,height=900),accept_downloads=True)
  page.goto(BASE+'/#validation')
  csv='time,hMSL,velD\n'+'\n'.join(f'2025-01-01T00:00:{i:02d}Z,{3000-20*i},20' for i in range(15))
  page.get_by_label('Choose a FlySight CSV').set_input_files(dict(name='condition-fixture.csv',mimeType='text/csv',buffer=csv.encode()))
  expect(page.get_by_text('Loaded condition-fixture.csv:',exact=False)).to_be_visible()
  toggle=page.get_by_label('Match recording conditions (optional)',exact=True)
  expect(toggle).not_to_be_checked()
  page.get_by_label('Body drag area (m²)',exact=True).fill('0.7')
  page.get_by_label('Include parachute in modeled trajectory').check()
  toggle.check()
  panel=page.locator('.recording-conditions')
  expect(panel.get_by_text('No documented condition profile',exact=False)).to_be_visible()
  panel.get_by_role('button',name='Apply recording conditions').click()
  expect(panel.get_by_role('alert')).to_contain_text('where these conditions came from')
  panel.get_by_label('Condition source or evidence',exact=True).fill('Synthetic browser fixture only; not real environmental evidence.')
  panel.get_by_label('Ground elevation MSL (m)',exact=True).fill('100')
  panel.get_by_label('Total mass including equipment (kg)',exact=True).fill('80')
  panel.get_by_label('Confirmed phase start (elapsed s)',exact=True).fill('2')
  panel.get_by_label('Confirmed phase end (elapsed s)',exact=True).fill('10')
  panel.get_by_label('Confirmed recording phase',exact=True).select_option('Free fall')
  panel.get_by_label('Atmosphere for matching',exact=True).select_option('measured')
  panel.get_by_role('button',name='Apply recording conditions').click()
  expect(panel.get_by_role('alert')).to_contain_text('documented measured air density')
  panel.get_by_label('Measured air density (kg/m³)',exact=True).fill('1.1')
  panel.get_by_role('button',name='Apply recording conditions').click()
  expect(panel.get_by_role('status')).to_contain_text('Supplied conditions applied')
  expect(page.get_by_label('Total jump mass (kg)',exact=True)).to_have_value('80')
  expect(page.get_by_label('Body drag area (m²)',exact=True)).to_have_value('0.7')
  expect(page.get_by_label('Include parachute in modeled trajectory')).not_to_be_checked()
  expect(page.get_by_label('Baseline air density (kg/m³)',exact=True)).to_have_value('1.1')
  expect(page.get_by_label('Window start (s)',exact=True)).to_have_value('2')
  with page.expect_response(lambda r:r.url.endswith('/api/validation/compare')) as pending:
   page.get_by_role('button',name='Compare measured jump',exact=True).click()
  assert pending.value.ok,pending.value.text()
  request=pending.value.request.post_data_json
  assert request['scenario']['skydiver']==dict(massKg=80,bodyDragAreaM2=.7)
  assert request['scenario']['initialAltitudeM']==2860
  assert request['scenario']['environment']['airDensityKgM3']==1.1
  assert request['scenario']['canopy'] is None
  assert request['provenance']['recordingConditionProfile']['supplied']['massKg']==80
  assert request['provenance']['configurationEditsSinceConditionApplication'] is False
  page.get_by_label('Total jump mass (kg)',exact=True).fill('81')
  with page.expect_response(lambda r:r.url.endswith('/api/validation/compare')) as pending:
   page.get_by_role('button',name='Compare measured jump',exact=True).click()
  assert pending.value.request.post_data_json['provenance']['configurationEditsSinceConditionApplication'] is True
  page.screenshot(path=str(OUT/f'recording-conditions-{width}.png'),full_page=True)
  assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
  page.get_by_label('Choose a FlySight CSV').set_input_files(dict(name='another-fixture.csv',mimeType='text/csv',buffer=csv.encode()))
  expect(page.get_by_text('Loaded another-fixture.csv:',exact=False)).to_be_visible()
  expect(page.get_by_label('Match recording conditions (optional)',exact=True)).not_to_be_checked()
  page.close()
 b.close()
print('Desktop/mobile condition matching, unknown-input preservation, phase/atmosphere handling, provenance and recording reset passed.')
