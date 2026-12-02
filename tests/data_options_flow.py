"""Verify data/model choices and optional atmosphere-to-telemetry combinations."""
import os
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get('TERMINAL_BASE_URL', 'http://127.0.0.1:5173')
OUT = Path(__file__).resolve().parents[1] / 'test-results'
OUT.mkdir(exist_ok=True)

with sync_playwright() as p:
    browser = p.chromium.launch()
    for width, height in ((1440, 936), (390, 844)):
        page = browser.new_page(viewport={'width': width, 'height': height}, reduced_motion='reduce')
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(BASE + '/#validation')
        source = page.get_by_label('Public demo track', exact=True)
        expect(source.locator('option')).to_have_count(3)
        page.get_by_label('Show demo recordings within five years only').check()
        expect(source.locator('option')).to_have_count(2)
        source.select_option('groundrush-2026')
        expect(page.get_by_role('status').filter(has_text='Loaded')).to_contain_text('2026-07-15')
        optional = page.get_by_label('Apply an atmospheric model or dataset to this jump comparison (optional)')
        expect(optional).not_to_be_checked()
        with page.expect_response(lambda r: r.url.endswith('/api/validation/compare')) as pending:
            page.get_by_role('button', name='Compare measured jump', exact=True).click()
        baseline = pending.value
        assert baseline.ok, baseline.text()
        assert not baseline.request.post_data_json['scenario']['environment'].get('densityModel')
        expect(page.get_by_role('heading', name='Measured vs modeled', exact=True)).to_be_visible()
        optional.check()
        expect(page.get_by_role('heading', name='Measured vs modeled', exact=True)).to_have_count(0)
        with page.expect_response(lambda r: r.url.endswith('/api/validation/compare')) as pending:
            page.get_by_role('button', name='Compare measured jump', exact=True).click()
        standard = pending.value
        assert standard.ok, standard.text()
        assert standard.request.post_data_json['scenario']['environment']['densityModel'] == 'us-standard-1976'
        assert standard.json()['result']['summary']['durationS'] != baseline.json()['result']['summary']['durationS']
        page.get_by_role('heading', name='Measured vs modeled', exact=True).scroll_into_view_if_needed()
        page.screenshot(path=str(OUT / f'data-options-{width}.png'), full_page=True)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        with page.expect_download() as download:
            page.get_by_role('button', name='Download comparison CSV').click()
        assert download.value.suggested_filename == 'skydiver-telemetry-comparison.csv'
        page.get_by_label('Comparison atmosphere', exact=True).select_option('igra')
        page.get_by_role('button', name='Apply observed weather').click()
        with page.expect_response(lambda r: r.url.endswith('/api/validation/compare')) as pending:
            page.get_by_role('button', name='Compare measured jump', exact=True).click()
        combined = pending.value
        assert combined.ok, combined.text()
        assert combined.json()['result']['weatherSource']['dataset'] == 'NOAA IGRA 2.2'
        optional.uncheck()
        with page.expect_response(lambda r: r.url.endswith('/api/validation/compare')) as pending:
            page.get_by_role('button', name='Compare measured jump', exact=True).click()
        assert pending.value.json()['result']['weatherSource'] is None
        # A recording card can launch the exact configured model into the player.
        with page.expect_response(lambda r: r.url.endswith('/api/validation/compare')) as pending:
            page.get_by_role('button', name='Run in Simulate →').click()
        assert pending.value.ok
        page.wait_for_url('**/#simulate')
        expect(page.locator('canvas.scene-canvas[data-ready=true]')).to_be_visible()
        expect(page.locator('.model-footer')).to_contain_text('Groundrush')
        expect(page.locator('.model-footer')).to_contain_text('not GPS playback')
        page.get_by_role('link', name='Compare', exact=True).click()
        page.get_by_role('button', name='Measured jumps', exact=True).click()
        # Historic data remains selectable when the optional recent-only filter is off.
        page.get_by_label('Show demo recordings within five years only').uncheck()
        source.select_option('flysight-manufacturer')
        expect(page.get_by_role('status').filter(has_text='Loaded')).to_contain_text('2010-09-11')
        cards = page.get_by_role('group', name='Available jump recordings')
        page.locator('.dataset-cards').screenshot(path=str(OUT / f'dataset-cards-{width}.png'))
        page.get_by_role('link', name='Setup', exact=True).click()
        page.get_by_text('Advanced settings', exact=True).click()
        page.get_by_label('Atmosphere model', exact=True).select_option('standard')
        page.get_by_label('Drop-zone elevation above sea level (m)').fill('500')
        with page.expect_response(lambda r: r.url.endswith('/api/simulations')) as pending:
            page.get_by_role('button', name='Take off').click()
        assert pending.value.ok, pending.value.text()
        assert pending.value.request.post_data_json['environment']['groundElevationM'] == 500
        expect(page.locator('.model-footer')).to_contain_text('U.S. Standard Atmosphere 1976')
        assert not errors, errors
        print(f'{width}px: recent/historical dataset options, baseline, variable density, optional IGRA, CSV, and Setup passed')
        page.close()
    browser.close()
