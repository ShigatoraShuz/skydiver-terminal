"""Run against the local servers: python tests/weather_flow.py (Command Prompt)."""
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

BASE_URL = os.environ.get('TERMINAL_BASE_URL', 'http://127.0.0.1:5173')
OUTPUT = Path(__file__).resolve().parents[1] / 'test-results'
OUTPUT.mkdir(exist_ok=True)


def advanced(page):
    page.get_by_text('Advanced settings', exact=True).click()
    page.get_by_label('Atmosphere model', exact=True).select_option('igra')
    expect(page.get_by_role('button', name='Apply observed weather')).to_be_visible()


def run(page):
    with page.expect_response(lambda r: r.url.endswith('/api/simulations')) as pending:
        page.get_by_role('button', name='Take off').click()
    response = pending.value
    assert response.ok, response.text()
    return response.request.post_data_json, response.json()


with sync_playwright() as p:
    browser = p.chromium.launch()
    for width, height in ((1440, 936), (390, 844)):
        page = browser.new_page(viewport={'width': width, 'height': height}, reduced_motion='reduce')
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(BASE_URL + '/#setup')
        advanced(page)
        heading = page.get_by_label('Travel heading (degrees clockwise from north)')
        heading.fill('360')
        expect(page.get_by_role('button', name='Apply observed weather')).to_be_disabled()
        heading.fill('90')
        page.get_by_label('Observed level above station (m)').select_option(index=2)
        page.get_by_role('button', name='Apply observed weather').click()
        expect(page.get_by_role('status').filter(has_text='Applied NOAA')).to_be_visible()
        page.get_by_role('button', name='Apply observed weather').scroll_into_view_if_needed()
        page.screenshot(path=str(OUTPUT / f'weather-setup-{width}.png'), full_page=True)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        payload, result = run(page)
        assert payload['weatherReference']['headingDegrees'] == 90
        assert result['weatherSource']['dataset'] == 'NOAA IGRA 2.2'
        assert result['weatherSource']['level']['airDensityKgM3'] == payload['environment']['airDensityKgM3']
        assert result['samples'][0]['crosswindMps'] == payload['windGust']['crosswindMps']
        expect(page.locator('.model-footer')).to_contain_text('NOAA IGRA 2.2')
        page.screenshot(path=str(OUTPUT / f'weather-simulation-{width}.png'), full_page=True)
        page.get_by_role('link', name='Setup', exact=True).click()
        # Setup stays mounted across runs, preserving the weather selection.
        density = page.get_by_label('Air density (kg/m³)', exact=True)
        density.fill('1.1')
        expect(page.get_by_role('status').filter(has_text='Applied NOAA')).to_have_count(0)
        manual, manual_result = run(page)
        assert not manual.get('weatherReference')
        assert manual_result['weatherSource'] is None
        assert not errors, errors
        page.close()
        print(f'{width}px: weather selection, input projection, provenance and manual override passed')
    page = browser.new_page()
    page.route('**/api/weather/igra', lambda route: route.fulfill(status=503, body='unavailable'))
    page.goto(BASE_URL + '/#setup')
    page.get_by_text('Advanced settings', exact=True).click()
    page.get_by_label('Atmosphere model', exact=True).select_option('igra')
    expect(page.get_by_role('alert')).to_contain_text('Retry or keep manual weather')
    page.unroute('**/api/weather/igra')
    page.get_by_role('button', name='Retry weather').click()
    expect(page.get_by_role('button', name='Apply observed weather')).to_be_enabled()
    page.route('**/api/weather/igra', lambda route: route.fulfill(json={'soundings': []}))
    page.reload()
    page.get_by_text('Advanced settings', exact=True).click()
    page.get_by_label('Atmosphere model', exact=True).select_option('igra')
    expect(page.get_by_role('alert')).to_contain_text('No weather snapshots available')
    manual, result = run(page)
    assert result['weatherSource'] is None
    print('Network failure, retry, unavailable snapshot and manual fallback passed')
    browser.close()
