"""Check one-click stochastic wind runs against the running local app."""
import os
from playwright.sync_api import expect, sync_playwright

BASE_URL = os.environ.get('TERMINAL_BASE_URL', 'http://127.0.0.1:5174')

def launch(page, name):
    with page.expect_response(lambda r: r.url.endswith('/api/simulations')) as pending:
        page.get_by_role('button', name=name, exact=True).click()
    response = pending.value
    assert response.ok, response.text()
    return response.request.post_data_json

with sync_playwright() as p:
    browser = p.chromium.launch()
    for width in (1440, 390):
        page = browser.new_page(viewport={'width': width, 'height': 936})
        page.goto(BASE_URL + '/#setup')
        random_button = page.get_by_role('button', name='Random wind gust', exact=True)
        expect(random_button).to_be_enabled()
        # Launch without enabling or filling in manual wind controls.
        page.evaluate('Math.random = () => 0')
        first = launch(page, 'Random wind gust')
        assert first['windGust'] == {'startS': 0, 'durationS': 5, 'crosswindMps': -1, 'verticalWindMps': -1}
        page.get_by_role('link', name='Setup', exact=True).click()
        page.get_by_text('Advanced settings', exact=True).click()
        page.get_by_label('Atmosphere model', exact=True).select_option('igra')
        page.get_by_role('button', name='Apply observed weather').click()
        # Random launch ignores manual gust validation and measured-wind provenance.
        page.get_by_label('Crosswind (m/s)', exact=True).fill('')
        page.evaluate('Math.random = () => 0.999999')
        second = launch(page, 'Random wind gust')
        assert second['windGust'] == {'startS': 10, 'durationS': 20, 'crosswindMps': 20, 'verticalWindMps': 5}
        assert not second.get('weatherReference')
        page.get_by_role('link', name='Setup', exact=True).click()
        page.get_by_label('Crosswind (m/s)', exact=True).fill('7')
        manual = launch(page, 'Take off')
        assert manual['windGust']['crosswindMps'] == 7
        page.get_by_role('link', name='Setup', exact=True).click()
        page.get_by_label('Simulation mode').select_option('gravity-only')
        expect(random_button).to_be_disabled()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.close()
        print(f'{width}px: one-click random runs, fresh sampling, weather provenance, manual mode and gravity mode passed')
    browser.close()
