import asyncio
import json
from copy import deepcopy
from datetime import datetime, timezone

import httpx
import pytest

from terminal import api, weather
from terminal.api import app

NOW = datetime(2026, 11, 23, tzinfo=timezone.utc)


def request(method, path, **kwargs):
    async def run():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://test') as client:
            return await client.request(method, path, **kwargs)
    return asyncio.run(run())


def header(observed='2026 11 17 00'):
    return '#USM00072201 ' + observed + ' 9999    1'


def record(pressure=100000, height=100, temperature=200, direction=270, speed=100, flag='B'):
    return f'10 {0:5d} {pressure:6d}{flag}{height:5d}{flag}{temperature:5d}{flag}{500:5d} {20:5d} {direction:5d} {speed:5d}'


def test_noaa_units_missing_qa_and_flags():
    sounding = weather.parse_soundings(header() + '\n' + record(), 'USM00072201', NOW)[0]
    level = sounding['levels'][0]
    assert level['temperatureC'] == 20
    assert level['windSpeedMps'] == 10
    assert level['airDensityKgM3'] == pytest.approx(1.18837, abs=0.00001)
    assert level['pressureFlag'] == 'B'
    for field in ('pressure', 'height', 'temperature', 'direction', 'speed'):
        for missing in (-8888, -9999):
            assert not weather.parse_soundings(header() + '\n' + record(**{field: missing}), 'USM00072201', NOW)
    assert not weather.parse_soundings(header() + '\n' + record(flag='X'), 'USM00072201', NOW)
    # Blank means not climatologically checked, not rejected; preserve it.
    assert weather.parse_soundings(header() + '\n' + record(flag=' '), 'USM00072201', NOW)[0]['levels'][0]['temperatureFlag'] == ' '


def test_calendar_recency_and_future_observations():
    assert not weather.recent(datetime(2021, 11, 23, tzinfo=timezone.utc), NOW)
    assert weather.recent(datetime(2021, 11, 24, tzinfo=timezone.utc), NOW)
    assert not weather.recent(datetime(2026, 11, 24, tzinfo=timezone.utc), NOW)
    assert not weather.parse_soundings(header('2026 11 17 99') + '\n' + record(), 'USM00072201', NOW)


def test_meteorological_direction_and_heading():
    # Wind FROM west travels east: right of north, left of south, no crosswind eastward.
    level = {'windFromDegrees': 270, 'windSpeedMps': 10}
    assert weather.crosswind(level, 0) == pytest.approx(10)
    assert weather.crosswind(level, 180) == pytest.approx(-10)
    assert weather.crosswind(level, 90) == pytest.approx(0, abs=1e-10)


def test_weather_endpoint_and_simulation_provenance(monkeypatch):
    snapshot = weather.load_snapshot(NOW)
    assert snapshot['soundings']
    monkeypatch.setattr(api, 'load_snapshot', lambda: deepcopy(snapshot))
    response = request('GET', '/api/weather/igra')
    assert response.status_code == 200
    assert response.json()['station']['id'] == 'USM00072201'
    sounding = snapshot['soundings'][-1]
    level = sounding['levels'][0]
    body = {
        'skydiver': {'massKg': 75, 'bodyDragAreaM2': 0.5},
        'environment': {'airDensityKgM3': level['airDensityKgM3']},
        'initialAltitudeM': 3000,
        'windGust': {'startS': 0, 'durationS': 3600, 'crosswindMps': weather.crosswind(level, 0)},
        'weatherReference': {'observationId': sounding['id'], 'levelIndex': 0, 'headingDegrees': 0},
    }
    result = request('POST', '/api/simulations', json=body)
    assert result.status_code == 200, result.text
    assert result.json()['weatherSource']['observedAt'] == sounding['observedAt']
    assert result.json()['weatherSource']['sha256'] == snapshot['sha256']
    expected = deepcopy(body)
    expected.pop('weatherReference')
    manual = request('POST', '/api/simulations', json=expected)
    assert manual.json()['summary'] == result.json()['summary']
    assert manual.json()['weatherSource'] is None
    for reference in ({'levelIndex': -1}, {'levelIndex': 999999}, {'levelIndex': 0.5},
                      {'observationId': 'old-or-forged'}, {'headingDegrees': 360}):
        bad = deepcopy(body)
        bad['weatherReference'].update(reference)
        assert request('POST', '/api/simulations', json=bad).status_code == 422
    bad = deepcopy(body)
    bad['environment']['airDensityKgM3'] = 1.225
    assert request('POST', '/api/simulations', json=bad).status_code == 422
    monkeypatch.setattr(api, 'load_snapshot', lambda: {**snapshot, 'soundings': []})
    assert request('POST', '/api/simulations', json=body).status_code == 422
