from dataclasses import replace
from datetime import datetime, timezone

import pytest

from terminal.atmosphere import standard_density
from terminal.models import Environment, Scenario, SimulationError, Skydiver
from terminal.simulation import Simulation
from terminal.telemetry import parse_flysight
from terminal.weather import parse_soundings


def test_standard_reference_values_and_layer_continuity():
    # U.S. Standard Atmosphere 1976 at geometric altitudes (SI).
    for height, density in ((0, 1.2250), (5000, 0.73643), (10000, 0.41351), (20000, 0.088910), (40000, 0.0039957)):
        assert standard_density(height) == pytest.approx(density, rel=0.0002)
    for geopotential in (11000, 20000, 32000, 47000, 51000, 71000):
        geometric = 6356766 * geopotential / (6356766 - geopotential)
        assert standard_density(geometric - 0.001) == pytest.approx(standard_density(geometric + 0.001), rel=1e-6)
    with pytest.raises(ValueError):
        standard_density(86001)


def test_variable_density_changes_freefall_and_preserves_ground_reference():
    base = Scenario(Skydiver(75, 0.5), Environment(), 3000)
    variable = replace(base, environment=Environment(density_model='us-standard-1976', ground_elevation_m=500))
    result = Simulation().run(variable)
    constant = Simulation().run(base)
    assert result.samples[-1].altitude_m == 0
    assert result.summary.duration_s < constant.summary.duration_s
    # Initial acceleration after the first velocity update reflects release-level density.
    second = result.samples[1]
    expected = 9.81 - 0.5 * standard_density(3500) * 0.5 / 75 * second.velocity_mps**2
    assert second.acceleration_mps2 == pytest.approx(expected)
    with pytest.raises(SimulationError):
        Simulation().run(replace(variable, environment=Environment(density_model='us-standard-1976', ground_elevation_m=-1)))


def test_historical_observations_remain_available_after_age_limit_removal():
    from test_weather import header, record
    soundings = parse_soundings(header('2010 09 11 00') + '\n' + record(), 'USM00072201', datetime(2026, 11, 23, tzinfo=timezone.utc))
    assert len(soundings) == 1


def test_flysight_v1_v2_quality_and_time_alignment():
    columns = 'time,hMSL,velD,vAcc,sAcc,gpsFix,numSV'
    records = [f'2024-01-01T00:00:0{i}Z,{3000-i*50},50,2,0.2,3,8' for i in range(4)]
    v1 = parse_flysight(columns + '\n(iso8601),m,m/s,m,m/s,,\n' + '\n'.join(records))
    assert v1['accepted'] == 4 and v1['rejected'] == 1
    assert [p['timeS'] for p in v1['samples']] == [0, 1, 2, 3]
    v2 = parse_flysight('$FLYS,1\n$COL,GNSS,' + columns + '\n$DATA\n' + '\n'.join('$GNSS,' + r for r in records))
    assert v2['samples'] == v1['samples']
    poor = records[0].replace(',2,0.2,', ',100,0.2,')
    duplicate = records[1]
    filtered = parse_flysight(columns + '\n' + '\n'.join([poor, *records, duplicate]))
    assert filtered['accepted'] == 4 and filtered['rejected'] == 2
    for content in ('time,hMSL,velD\n2024-01-01T00:00:00Z,NaN,50', '$FLYS,1\n$COL,BARO,time,pressure\n$DATA'):
        with pytest.raises(SimulationError):
            parse_flysight(content)
