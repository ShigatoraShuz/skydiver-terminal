from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, FiniteFloat, Field
from math import isclose
from typing import Literal
from pydantic.alias_generators import to_camel

from .models import Canopy, Environment, EventKind, Phase, Scenario, SimulationError, SimulationResult, Skydiver, WindGust
from .simulation import Simulation
from .weather import crosswind, load_snapshot
from .telemetry import SAMPLES, parse_flysight, sample_catalog


class WireModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel, populate_by_name=True, from_attributes=True, extra="forbid"
    )


class SkydiverInput(WireModel):
    mass_kg: FiniteFloat
    body_drag_area_m2: FiniteFloat


class EnvironmentInput(WireModel):
    gravity_mps2: FiniteFloat = 9.81
    air_density_kg_m3: FiniteFloat = 1.225
    density_model: Literal['constant', 'us-standard-1976'] = 'constant'
    ground_elevation_m: FiniteFloat = 0.0


class CanopyInput(WireModel):
    deploy_altitude_m: FiniteFloat
    drag_area_m2: FiniteFloat
    glide_ratio: FiniteFloat = 0.0
    inflation_duration_s: FiniteFloat = 0.0


class WindGustInput(WireModel):
    start_s: FiniteFloat
    duration_s: FiniteFloat
    crosswind_mps: FiniteFloat = 0.0
    vertical_wind_mps: FiniteFloat = 0.0


class WeatherReference(WireModel):
    observation_id: str
    level_index: int = Field(ge=0, strict=True)
    heading_degrees: FiniteFloat = Field(ge=0, lt=360)


class TelemetryInput(WireModel):
    content: str = Field(max_length=5_000_000)


class ScenarioInput(WireModel):
    skydiver: SkydiverInput
    environment: EnvironmentInput
    initial_altitude_m: FiniteFloat
    initial_velocity_mps: FiniteFloat = 0.0
    time_step_s: FiniteFloat = 0.05
    canopy: CanopyInput | None = None
    wind_gust: WindGustInput | None = None
    weather_reference: WeatherReference | None = None

    def to_scenario(self) -> Scenario:
        return Scenario(
            Skydiver(**self.skydiver.model_dump()),
            Environment(**self.environment.model_dump()),
            self.initial_altitude_m,
            self.initial_velocity_mps,
            self.time_step_s,
            Canopy(**self.canopy.model_dump()) if self.canopy else None,
            WindGust(**self.wind_gust.model_dump()) if self.wind_gust else None,
        )


class SampleOutput(WireModel):
    time_s: float
    altitude_m: float
    velocity_mps: float
    acceleration_mps2: float
    phase: Phase
    forward_m: float
    side_drift_m: float
    crosswind_mps: float
    vertical_wind_mps: float
    vertical_drag_n: float


class EventOutput(WireModel):
    kind: EventKind
    time_s: float
    altitude_m: float
    velocity_mps: float
    acceleration_before_mps2: float
    acceleration_after_mps2: float | None
    vertical_drag_before_n: float
    vertical_drag_after_n: float | None


class SummaryOutput(WireModel):
    duration_s: float
    contact_speed_mps: float
    forward_glide_m: float
    side_drift_m: float
    body_terminal_speed_mps: float
    canopy_terminal_speed_mps: float | None
    deployment_time_s: float | None
    opening_acceleration_mps2: float | None
    illustrative_hard_contact: bool
    full_inflation_time_s: float | None = None
    peak_opening_deceleration_mps2: float | None = None
    inflation_altitude_loss_m: float | None = None


class SimulationOutput(WireModel):
    samples: list[SampleOutput]
    events: list[EventOutput]
    summary: SummaryOutput
    weather_source: dict | None = None


class ErrorDetail(WireModel):
    field: str
    message: str
    code: str


class ErrorOutput(WireModel):
    error: ErrorDetail


app = FastAPI(title="Terminal", version="1.0.0", description="Classroom skydiver descent calculations in SI units.")


def invalid_input(field: str, message: str, code: str = "invalid_input") -> JSONResponse:
    return JSONResponse(status_code=422, content={"error": {"field": field, "message": message, "code": code}})


@app.exception_handler(RequestValidationError)
async def validation_error(_request: Request, error: RequestValidationError) -> JSONResponse:
    issue = error.errors()[0]
    path = ".".join(str(item) for item in issue["loc"][1:])
    return invalid_input(path, issue["msg"])


@app.exception_handler(SimulationError)
async def simulation_error(_request: Request, error: SimulationError) -> JSONResponse:
    return invalid_input(error.field, str(error), error.code)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get('/api/weather/igra')
def weather_snapshot() -> dict:
    return load_snapshot()


@app.get('/api/telemetry/samples')
def telemetry_samples() -> list[dict]:
    return sample_catalog()


@app.get('/api/telemetry/samples/{sample_id}')
def telemetry_sample(sample_id: str) -> dict:
    item = next((item for item in sample_catalog() if item['id'] == sample_id), None)
    if item is None:
        raise SimulationError('telemetry', 'That sample is unavailable. Import your own FlySight track or download the demo logs.')
    return dict(parse_flysight((SAMPLES / (sample_id + '.csv')).read_text(encoding='utf-8-sig')), source=item)


@app.post('/api/telemetry/parse')
def parse_telemetry(body: TelemetryInput) -> dict:
    return parse_flysight(body.content)


@app.post("/api/simulations", response_model=SimulationOutput, responses={422: {"model": ErrorOutput}})
def calculate(scenario: ScenarioInput) -> SimulationOutput:
    source = None
    if reference := scenario.weather_reference:
        snapshot = load_snapshot()
        sounding = next((s for s in snapshot['soundings'] if s['id'] == reference.observation_id), None)
        if sounding is None or reference.level_index >= len(sounding['levels']):
            raise SimulationError('weatherReference', 'This weather observation is unavailable. Choose another snapshot.')
        level = sounding['levels'][reference.level_index]
        wind = scenario.wind_gust
        if (scenario.environment.density_model != 'constant'
                or not isclose(scenario.environment.air_density_kg_m3, level['airDensityKgM3'], rel_tol=1e-9)
                or wind is None or not isclose(wind.crosswind_mps, crosswind(level, reference.heading_degrees), abs_tol=1e-9)
                or wind.vertical_wind_mps != 0 or wind.start_s != 0 or wind.duration_s != 3600):
            raise SimulationError('weatherReference', 'Weather inputs changed. Reapply the observation or use manual weather.')
        source = {key: snapshot[key] for key in ('dataset', 'station', 'sourceUrl', 'sha256', 'downloadedAt', 'densityMethod')}
        source.update(observedAt=sounding['observedAt'], level=level, headingDegrees=reference.heading_degrees,
                      approximation='One observed level held constant; horizontal crosswind during first 3600 seconds; no measured vertical wind.')
    result = SimulationOutput.model_validate(Simulation().run(scenario.to_scenario()))
    return result.model_copy(update={'weather_source': source})

