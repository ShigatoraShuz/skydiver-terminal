"""Exercise real verification/validation services at desktop and mobile sizes."""
import json,os
from pathlib import Path
from playwright.sync_api import sync_playwright,expect

base=os.getenv('TERMINAL_BASE_URL','http://127.0.0.1:5175')
out=Path('test-results');out.mkdir(exist_ok=True)
with sync_playwright() as p:
    browser=p.chromium.launch()
    for width in (1280,390):
        page=browser.new_page(viewport=dict(width=width,height=900),accept_downloads=True)
        errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(base+'/#verification')
        page.get_by_role('button',name='Calculate verification').click()
        expect(page.get_by_role('heading',name='Calculated error and convergence')).to_be_visible()
        expect(page.get_by_role('cell',name='0.179912',exact=True)).to_be_visible()
        page.get_by_label('Benchmark',exact=True).select_option('gravity-only')
        page.get_by_role('button',name='Calculate verification').click()
        expect(page.get_by_text('terminal velocity N/A m/s.',exact=False)).to_be_visible()
        with page.expect_download() as dl:page.get_by_role('button',name='Export verification JSON').click()
        dl.value.save_as(out/f'verification-{width}.json')
        page.screenshot(path=str(out/f'verification-{width}.png'),full_page=True)
        page.goto(base+'/#validation')
        # Synthetic fixture tests alignment only; never presented as real validation evidence.
        csv='time,hMSL,velD\n'+'\n'.join(f'2025-01-01T00:00:{i:02d}Z,{3000-i*20},20' for i in range(12))
        page.get_by_label('Choose a FlySight CSV').set_input_files(dict(name='alignment-fixture.csv',mimeType='text/csv',buffer=csv.encode()))
        expect(page.get_by_text('Loaded alignment-fixture.csv:',exact=False)).to_be_visible()
        page.get_by_role('button',name='Compare measured jump',exact=True).click()
        expect(page.get_by_text('Exploratory comparison',exact=True)).to_be_visible()
        expect(page.get_by_role('heading',name='Altitude residual (m)',exact=False)).to_be_visible()
        with page.expect_download() as dl:page.get_by_role('button',name='Export validation report JSON').click()
        dl.value.save_as(out/f'validation-{width}.json')
        report=json.loads((out/f'validation-{width}.json').read_text())
        assert report['coveragePercent']==100 and report['criteria'] is None
        page.screenshot(path=str(out/f'validation-{width}.png'),full_page=True)
        page.goto(base+'/#learn');expect(page.get_by_role('heading',name='Try one Forward Euler step')).to_be_visible()
        page.get_by_label('Current velocity (m/s)',exact=True).fill('10')
        expect(page.get_by_text('next altitude = 2999.5000',exact=False)).to_be_visible()
        page.goto(base+'/#setup')
        page.get_by_label('Flight scenario').select_option('gravity-only')
        with page.expect_response(lambda r:r.url.endswith('/api/simulations')) as pending:
            page.get_by_role('button',name='Take off').click()
        assert pending.value.ok and pending.value.json()['summary']['bodyTerminalSpeedMps'] is None
        expect(page.locator('canvas.scene-canvas[data-ready=true]')).to_be_visible()
        page.goto(base+'/#experiments')
        page.get_by_label('Predefined classroom experiment',exact=False).select_option('inflationDurationS')
        page.get_by_role('button',name='Run experiment').click()
        expect(page.locator('.experiment-progress')).to_have_text('3 of 3 values completed.')
        expect(page.locator('.experiment-table')).to_contain_text('118.42')
        page.get_by_label('Predefined classroom experiment',exact=False).select_option('initialAltitudeM')
        page.get_by_role('button',name='Run experiment').click()
        expect(page.locator('.experiment-progress')).to_have_text('3 of 3 values completed.')
        page.screenshot(path=str(out/f'experiment-{width}.png'),full_page=True)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'Page overflows horizontally'
        assert not errors,errors
        page.close()
    browser.close()
print('Desktop/mobile scientific workflows and JSON exports passed.')
