import os
from playwright.sync_api import expect, sync_playwright

base = os.environ.get('TERMINAL_BASE_URL', 'http://127.0.0.1:5175')
with sync_playwright() as p:
    browser = p.chromium.launch()
    for width in (1440, 390):
        page = browser.new_page(viewport={'width': width, 'height': 936}, reduced_motion='reduce')
        page.goto(base + '/#experiments')
        page.get_by_role('button', name='Run experiment', exact=True).click()
        expect(page.locator('.experiment-progress')).to_have_text('3 of 3 values completed.')
        canvases = page.locator('.lab-animation-card canvas[data-ready=true]')
        expect(canvases).to_have_count(3)
        slider = page.get_by_role('slider', name='Trial playback position')
        slider.fill('10')
        assert canvases.evaluate_all('(els) => els.every(el => +el.dataset.time === 10)')
        page.get_by_role('button', name='Play trials', exact=True).click()
        expect(page.get_by_role('button', name='Pause trials', exact=True)).to_be_visible()
        page.wait_for_timeout(400)
        page.get_by_role('button', name='Pause trials', exact=True).click()
        times = canvases.evaluate_all('(els) => els.map(el => +el.dataset.time)')
        assert times[0] > 10 and len(set(times)) == 1, times
        page.get_by_role('button', name='Reset trials', exact=True).click()
        assert canvases.evaluate_all('(els) => els.every(el => +el.dataset.time === 0)')
        slider.fill(slider.get_attribute('max'))
        expect(page.locator('.lab-animation-card p').filter(has_text='Ground contact')).to_have_count(3)
        expect(page.get_by_role('button', name='Replay trials', exact=True)).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.close()
        print(f'{width}px: concurrent playback, pause, seek, reset and individual ground contact passed')
    browser.close()
