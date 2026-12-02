"""Dataset selection tests with deterministic measurements, followed by real API simulation."""
import math
import os
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get('TERMINAL_BASE_URL', 'http://127.0.0.1:5174')
OUT = Path(__file__).resolve().parents[1] / 'test-results'
OUT.mkdir(exist_ok=True)
samples = [{'timeS': i, 'heightMslM': 3000 - 5 * i, 'velocityMps': 0 if i == 0 else -3 if i % 10 == 0 else 20 + i / 10} for i in range(80)]
source = {'id': 'selection-test', 'title': 'Selection test recording', 'observedAt': '2024-01-01T00:00:00+00:00', 'sourceUrl': 'https://example.invalid/test-fixture', 'note': 'Synthetic test fixture only.', 'withinFiveYears': True}
fixture = {'observedAt': source['observedAt'], 'samples': samples, 'accepted': 80, 'rejected': 0, 'qualityNote': 'Test fixture only.', 'source': source}

with sync_playwright() as p:
    browser = p.chromium.launch()
    for width in (1440, 390):
        page = browser.new_page(viewport={'width': width, 'height': 936}, reduced_motion='reduce')
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.route('**/api/telemetry/samples', lambda route: route.fulfill(json=[source]))
        page.route('**/api/telemetry/samples/selection-test', lambda route: route.fulfill(json=fixture))
        page.goto(BASE + '/#validation')
        page.get_by_label('Public demo track', exact=True).select_option('selection-test')
        table = page.get_by_role('table').filter(has=page.get_by_text('Elapsed (s)', exact=True))
        expect(table.locator('tbody tr')).to_have_count(25)
        expect(page.get_by_role('button', name='Use row 1', exact=True)).to_be_disabled()
        optional = page.get_by_label('Apply an atmospheric model or dataset to this jump comparison (optional)')
        expect(optional).not_to_be_checked()
        page.get_by_role('button', name='Next measurements').click()
        use_row = page.get_by_role('button', name='Use row 26', exact=True)
        use_row.focus()
        use_row.press('Enter')
        expect(page.get_by_label('Window start (s)', exact=True)).to_have_value('25')
        expect(page.get_by_label('Window end (s)', exact=True)).to_have_value('79')
        expect(table.locator('tr[aria-selected=true]')).to_contain_text('26')
        page.get_by_label('Total jump mass (kg)', exact=True).fill('79')
        page.get_by_label('Body drag area (m²)', exact=True).fill('0.7')
        with page.expect_response(lambda r: r.url.endswith('/api/validation/compare')) as pending:
            page.get_by_role('button', name='Compare measured jump', exact=True).click()
        payload = pending.value.request.post_data_json['scenario']
        assert pending.value.ok, pending.value.text()
        assert payload['initialAltitudeM'] == samples[25]['heightMslM']
        assert payload['initialVelocityMps'] == samples[25]['velocityMps']
        expect(page.get_by_role('heading', name='Measured vs modeled', exact=True)).to_be_visible()
        # Force the random draw into a later page, proving that the pool isn't page-local.
        page.evaluate('window.originalRandom = Math.random; Math.random = () => 0.75')
        page.get_by_role('button', name='Generate random scenario', exact=True).click()
        eligible = [s for s in samples if s['velocityMps'] > 0]
        chosen = eligible[math.floor(0.75 * len(eligible))]
        expect(page.get_by_label('Window start (s)', exact=True)).to_have_value(str(chosen['timeS']))
        expect(page.get_by_role('heading', name='Measured vs modeled', exact=True)).to_have_count(0)
        expect(page.get_by_label('Total jump mass (kg)', exact=True)).to_have_value('79')
        expect(page.get_by_label('Body drag area (m²)', exact=True)).to_have_value('0.7')
        assert page.url.endswith('#validation')
        expect(page.get_by_label('Selected measurement', exact=True)).to_contain_text('2024-01-01T00:01:')
        page.locator('.measurement-picker').screenshot(path=str(OUT / f'measurements-{width}.png'))
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.get_by_label('Ground elevation MSL (m)', exact=True).fill('4000')
        expect(page.get_by_role('button', name='Generate random scenario')).to_be_disabled()
        expect(page.get_by_role('status').filter(has_text='No eligible rows')).to_be_visible()
        page.get_by_label('Ground elevation MSL (m)', exact=True).fill('0')
        page.get_by_label('Include parachute in modeled trajectory').check()
        page.get_by_label('Deployment altitude AGL (m)', exact=True).fill('2800')
        page.evaluate('Math.random = () => 0.999999')
        page.get_by_role('button', name='Generate random scenario').click()
        valid_canopy = [s for s in samples if s['velocityMps'] > 0 and s['heightMslM'] > 2800]
        expect(page.get_by_label('Window start (s)', exact=True)).to_have_value(str(valid_canopy[-1]['timeS']))
        optional.check()
        with page.expect_response(lambda r: r.url.endswith('/api/validation/compare')) as pending:
            page.get_by_role('button', name='Run in Simulate →').click()
        payload = pending.value.request.post_data_json['scenario']
        assert pending.value.ok, pending.value.text()
        assert payload['initialAltitudeM'] == valid_canopy[-1]['heightMslM']
        assert payload['initialVelocityMps'] == valid_canopy[-1]['velocityMps']
        assert payload['environment']['densityModel'] == 'us-standard-1976'
        assert payload['skydiver'] == {'massKg': 79, 'bodyDragAreaM2': 0.7}
        page.wait_for_url('**/#simulate')
        expect(page.locator('.model-footer')).to_contain_text('2024-01-01T00:00:39.000Z')
        expect(page.locator('.model-footer')).to_contain_text('U.S. Standard Atmosphere 1976')
        page.get_by_role('link', name='Compare', exact=True).click()
        page.get_by_role('button', name='Measured jumps', exact=True).click()
        page.get_by_label('Comparison atmosphere', exact=True).select_option('igra')
        page.get_by_role('button', name='Apply observed weather').click()
        page.get_by_role('button', name='Generate random scenario').click()
        with page.expect_response(lambda r: r.url.endswith('/api/validation/compare')) as pending:
            page.get_by_role('button', name='Compare measured jump', exact=True).click()
        assert pending.value.ok, pending.value.text()
        assert pending.value.json()['result']['weatherSource']['dataset'] == 'NOAA IGRA 2.2'
        expect(page.get_by_label('Selected measurement', exact=True)).to_contain_text('sensitivity experiment')
        optional.uncheck()
        page.get_by_label('Include parachute in modeled trajectory').uncheck()
        # The last accepted row may initialize Simulate even without a 3-point comparison window.
        page.get_by_role('button', name='Generate random scenario').click()
        expect(page.get_by_label('Window start (s)', exact=True)).to_have_value('79')
        expect(page.get_by_label('Window end (s)', exact=True)).to_have_value('79')
        with page.expect_response(lambda r: r.url.endswith('/api/validation/compare')) as pending:
            page.get_by_role('button', name='Run in Simulate →').click()
        assert pending.value.ok, pending.value.text()
        page.wait_for_url('**/#simulate')
        assert not errors, errors
        page.close()
        print(f'{width}px: pagination, keyboard selection, dataset-wide random pairing, eligibility, state reset and Simulate provenance passed')
    browser.close()
