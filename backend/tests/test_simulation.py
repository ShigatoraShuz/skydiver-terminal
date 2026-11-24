import asyncio
import json
from dataclasses import replace
from math import cosh, log, sqrt, tanh
from pathlib import Path

import httpx
import pytest

from terminal.api import app
from terminal.models import Canopy, Environment, EventKind, Phase, Scenario, SimulationError, Skydiver, WindGust
from terminal.simulation import Simulation

ROOT = Path(__file__).resolve().parents[2]
PRESETS = json.loads((ROOT / "frontend/src/data/scenarios.v1.json").read_text(encoding="utf-8"))
BASE = Scenario(Skydiver(75, 0.5), Environment(), 3000)


def post_simulation(body: dict) -> httpx.Response:
    async def request() -> httpx.Response:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            return await client.post("/api/simulations", json=body)

    return asyncio.run(request())


def test_forward_euler_uses_old_velocity_and_approaches_terminal_speed():
    result = Simulation().run(BASE)
    expected = sqrt(2 * 75 * 9.81 / (1.225 * 0.5))
    assert expected == pytest.approx(49.0147833)
    assert result.samples[0].acceleration_mps2 == 9.81
    assert result.samples[1].altitude_m == 3000
    assert result.samples[1].velocity_mps == pytest.approx(0.4905)
    assert result.samples[2].altitude_m == pytest.approx(2999.975475)
    assert result.summary.contact_speed_mps == pytest.approx(expected, rel=0.001)
    assert result.samples[-1].altitude_m == 0
    assert all(a.time_s < b.time_s for a, b in zip(result.samples, result.samples[1:]))


def test_signed_velocity_and_constant_drag_equilibrium():
    up = Simulation().run(replace(BASE, initial_velocity_mps=-4))
    assert up.samples[0].acceleration_mps2 > 9.81
    assert up.samples[1].altitude_m > BASE.initial_altitude_m
    terminal = sqrt(2 * 75 * 9.81 / (1.225 * 0.5))
    equilibrium = Simulation().run(replace(BASE, initial_velocity_mps=terminal))
    assert all(s.velocity_mps == pytest.approx(terminal) for s in equilibrium.samples)


def test_step_refinement_converges_to_constant_drag_solution():
    terminal = sqrt(2 * 75 * 9.81 / (1.225 * 0.5))
    time = 5
    exact_velocity = terminal * tanh(9.81 * time / terminal)
    exact_altitude = 3000 - terminal**2 / 9.81 * log(cosh(9.81 * time / terminal))
    errors = []
    for step in (0.1, 0.05, 0.025):
        state = Simulation().run(replace(BASE, time_step_s=step)).samples[round(time / step)]
        errors.append((abs(state.velocity_mps - exact_velocity), abs(state.altitude_m - exact_altitude)))
    for earlier, later in zip(errors, errors[1:]):
        assert later[0] < 0.55 * earlier[0]
        assert later[1] < 0.55 * earlier[1]


def test_deployment_and_ground_can_share_one_nominal_step():
    scenario = Scenario(Skydiver(1, 0.2), Environment(2, 1), 0.35, 2, 0.25, Canopy(0.10, 1))
    result = Simulation().run(scenario)
    deployed, ground = result.events
    assert deployed.kind is EventKind.DEPLOYMENT
    assert deployed.time_s == pytest.approx(0.125)
    assert deployed.altitude_m == 0.10
    assert deployed.velocity_mps == pytest.approx(2.2)
    assert deployed.acceleration_before_mps2 == pytest.approx(1.516)
    assert deployed.acceleration_after_mps2 == pytest.approx(-0.42)
    assert result.samples[1].phase is Phase.CANOPY
    assert ground.time_s == pytest.approx(0.170454545)
    assert ground.velocity_mps == pytest.approx(2.18090909)
    assert ground.altitude_m == 0


def test_coincident_deployment_and_gust_share_one_sample():
    scenario = Scenario(
        Skydiver(1, 0.2), Environment(2, 1), 3, 2, 0.25, Canopy(2.5, 1, 0.35), WindGust(0.25, 0.35, -2, 0.5)
    )
    result = Simulation().run(scenario)
    deployment, gust_start, gust_end, _ = result.events
    assert deployment.time_s == gust_start.time_s == 0.25
    assert gust_end.time_s == 0.6
    at_deployment = [s for s in result.samples if s.time_s == 0.25]
    assert len(at_deployment) == 1 and at_deployment[0].crosswind_mps == -2
    assert result.summary.side_drift_m == pytest.approx(-0.7)


@pytest.mark.parametrize(
    ("preset_id", "contact", "glide", "drift", "hard"),
    [
        ("reference", 21.92, 420, 0, False),
        ("high-drag", 10.96, 420, 0, False),
        ("wider-glide", 10.96, 1500, 0, False),
        ("late-deployment", 41.76, 3.5, 0, True),
        ("no-deployment", 49.01, 0, 0, True),
        ("wind-gust", 21.92, 420, 270, False),
    ],
)
def test_classroom_presets_over_http(preset_id, contact, glide, drift, hard):
    preset = next(item for item in PRESETS["presets"] if item["id"] == preset_id)
    response = post_simulation({**PRESETS["base"], **preset["overrides"]})
    assert response.status_code == 200
    result = response.json()
    assert result["summary"]["contactSpeedMps"] == pytest.approx(contact, abs=0.006)
    assert result["summary"]["forwardGlideM"] == pytest.approx(glide)
    assert result["summary"]["sideDriftM"] == pytest.approx(drift)
    assert result["summary"]["illustrativeHardContact"] is hard
    assert result["samples"][-1]["altitudeM"] == 0
    assert result["events"][-1]["kind"] == "GROUND_CONTACT"
    if preset_id == "wind-gust":
        on, off = [event for event in result["events"] if event["kind"].startswith("GUST")]
        assert (on["timeS"], off["timeS"]) == (55, 70)
        assert on["verticalDragAfterN"] < on["verticalDragBeforeN"]
        assert off["verticalDragAfterN"] > off["verticalDragBeforeN"]


def test_invalid_request_and_unstable_step_are_actionable():
    base = PRESETS["base"]
    invalid = post_simulation({**base, "skydiver": {**base["skydiver"], "massKg": 0}})
    assert invalid.status_code == 422
    assert invalid.json()["error"]["field"] == "skydiver.massKg"
    malformed = post_simulation({**base, "timeStepS": "NaN"})
    assert malformed.status_code == 422
    unstable = post_simulation({**base, "timeStepS": 30})
    assert unstable.status_code == 422
    assert unstable.json()["error"]["code"] == "unstable_step"
    with pytest.raises(SimulationError, match="exceeded"):
        Simulation().run(replace(BASE, time_step_s=0.0001))



def test_canopy_inflation_defaults_to_instant_and_reports_opening_metrics():
    body = dict(PRESETS["base"])
    omitted = post_simulation(body).json()
    instant = post_simulation({**body, "canopy": {**body["canopy"], "inflationDurationS": 0}}).json()
    assert omitted == instant
    summary = instant["summary"]
    assert summary["fullInflationTimeS"] == summary["deploymentTimeS"]
    assert summary["inflationAltitudeLossM"] == 0
    assert summary["peakOpeningDecelerationMps2"] == -summary["openingAccelerationMps2"]

    duration = 1.013
    gradual = post_simulation({**body, "canopy": {**body["canopy"], "inflationDurationS": duration}})
    assert gradual.status_code == 200
    result = gradual.json()
    summary = result["summary"]
    deployed = next(event for event in result["events"] if event["kind"] == "DEPLOYMENT")
    assert deployed["timeS"] == instant["summary"]["deploymentTimeS"]
    assert deployed["accelerationBeforeMps2"] == deployed["accelerationAfterMps2"]
    assert summary["fullInflationTimeS"] == pytest.approx(deployed["timeS"] + duration)
    full = next(sample for sample in result["samples"] if sample["timeS"] == summary["fullInflationTimeS"])
    assert summary["inflationAltitudeLossM"] == pytest.approx(deployed["altitudeM"] - full["altitudeM"])
    assert 0 < summary["peakOpeningDecelerationMps2"] < instant["summary"]["peakOpeningDecelerationMps2"]
    assert summary["contactSpeedMps"] == pytest.approx(instant["summary"]["contactSpeedMps"])

    invalid = post_simulation({**body, "canopy": {**body["canopy"], "inflationDurationS": -1}})
    assert invalid.status_code == 422
    assert invalid.json()["error"]["field"] == "canopy.inflationDurationS"


def test_ground_contact_can_precede_full_canopy_inflation():
    scenario = replace(BASE, canopy=Canopy(10, 2.5, inflation_duration_s=3))
    summary = Simulation().run(scenario).summary
    assert summary.deployment_time_s is not None
    assert summary.peak_opening_deceleration_mps2 is not None
    assert summary.full_inflation_time_s is None
    assert summary.inflation_altitude_loss_m is None
