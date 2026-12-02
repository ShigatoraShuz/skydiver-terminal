"""Check session history, immutable configurations, full details and exports."""
import json,os
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
BASE=os.getenv('TERMINAL_BASE_URL','http://127.0.0.1:5175')
OUT=Path('test-results');OUT.mkdir(exist_ok=True)
with sync_playwright() as p:
 b=p.chromium.launch()
 for width in (1280,390):
  page=b.new_page(viewport=dict(width=width,height=900),accept_downloads=True)
  errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(BASE+'/#validation-results')
  expect(page.get_by_role('heading',name='No validation comparisons yet')).to_be_visible()
  page.get_by_role('button',name='Compare a measured jump').click()
  from datetime import datetime,timedelta,timezone
  start=datetime(2025,1,1,tzinfo=timezone.utc)
  csv='time,hMSL,velD\n'+'\n'.join(f'{(start+timedelta(seconds=i)).isoformat()},{3000-20*i},20' for i in range(65))
  page.get_by_label('Choose a FlySight CSV').set_input_files(dict(name='history-fixture.csv',mimeType='text/csv',buffer=csv.encode()))
  expect(page.get_by_text('Loaded history-fixture.csv:',exact=False)).to_be_visible()
  page.get_by_role('button',name='Compare measured jump',exact=True).click()
  expect(page.get_by_role('heading',name='Measured vs modeled',exact=True)).to_be_visible()
  page.get_by_role('button',name='View full validation results').click()
  expect(page.get_by_role('heading',name='Validation overview')).to_be_visible()
  expect(page.get_by_role('heading',name='Dataset and parameter provenance')).to_have_count(0)
  page.locator('.validation-more > summary').click()
  expect(page.locator('.validation-history').get_by_text('Exploratory comparison',exact=True)).to_have_count(2)
  expect(page.get_by_role('heading',name='Dataset and parameter provenance')).to_be_visible()
  page.get_by_role('button',name='Next result measurements').click()
  expect(page.get_by_text('Page 2 of 3',exact=True)).to_be_visible()
  with page.expect_download() as dl:page.get_by_role('button',name='Download complete report').click()
  dl.value.save_as(OUT/f'validation-history-{width}.json')
  report=json.loads((OUT/f'validation-history-{width}.json').read_text())
  assert len(report['report']['rows'])==61 and report['configuration']['skydiver']['massKg']==75
  with page.expect_download() as dl:page.get_by_role('button',name='Download full results CSV').click()
  dl.value.save_as(OUT/f'validation-history-{width}.csv')
  assert len((OUT/f'validation-history-{width}.csv').read_text().splitlines())==62
  page.get_by_role('button',name='New comparison',exact=True).click()
  page.get_by_label('Total jump mass (kg)',exact=True).fill('80')
  page.get_by_role('button',name='Compare measured jump',exact=True).click()
  expect(page.get_by_role('heading',name='Measured vs modeled',exact=True)).to_be_visible()
  page.get_by_role('button',name='Validation results',exact=True).click()
  expect(page.get_by_role('button',name='View comparison 2',exact=True)).to_be_visible()
  page.get_by_role('button',name='View comparison 1',exact=True).click()
  page.locator('.validation-more > summary').click()
  expect(page.get_by_text('Skydiver · Total mass (kg)',exact=True).locator('..')).to_contain_text('75')
  page.get_by_role('button',name='Scenario outcomes',exact=True).click()
  page.get_by_role('button',name='Validation results',exact=True).click()
  expect(page.get_by_role('button',name='View comparison 2',exact=True)).to_be_visible()
  assert page.locator('pre').count()==0
  page.screenshot(path=str(OUT/f'validation-results-{width}.png'),full_page=True)
  assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), page.evaluate("[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).slice(0,12).map(e=>[e.tagName,e.className,e.getBoundingClientRect().width])")
  assert not errors,errors
  page.close()
 b.close()
print('Validation results: desktop/mobile history, snapshot integrity, pagination, complete exports and navigation passed.')
