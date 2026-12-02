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
    mode: Literal['drag', 'gravity-only'] = 'drag'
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
            self.mode,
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
    body_terminal_speed_mps: float | None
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


class VerificationInput(WireModel):
    scenario: ScenarioInput
    evaluation_time_s: FiniteFloat = Field(default=5, gt=0, le=20)
    steps: list[FiniteFloat] = Field(default=[.1, .05, .025], min_length=2, max_length=4)


@app.post('/api/verification/analytical')
@app.post('/api/verification/convergence')
def verification(body: VerificationInput):
    from .verification import verify
    return verify(body.scenario.to_scenario(), body.evaluation_time_s, body.steps)


@app.post('/api/verification/consistency')
def physical_consistency(body: ScenarioInput):
    from .verification import consistency
    calculate(body)  # also enforce weather provenance
    return consistency(body.to_scenario())


@app.post('/api/verification/terminal-velocity')
def terminal_verification(body: ScenarioInput):
    from dataclasses import replace
    result=calculate(body)
    s=body.to_scenario()
    if s.canopy or s.wind_gust or s.environment.density_model!='constant':
        raise SimulationError('scenario','Terminal benchmark requires constant density, still air and no canopy.')
    terminal=result.summary.body_terminal_speed_mps
    if terminal is None:return dict(theoretical=None,numerical=None,acceleration=None,note='No finite terminal velocity in gravity-only motion.')
    equilibrium=Simulation().run(replace(s,initial_velocity_mps=terminal))
    return dict(theoretical=terminal,numerical=equilibrium.samples[-1].velocity_mps,acceleration=equilibrium.samples[-1].acceleration_mps2,note='Equilibrium initialized at theoretical terminal velocity, not an independent empirical measurement.')


@app.post('/api/verification/inflation-refinement')
def inflation_refinement(body: VerificationInput):
    from dataclasses import replace,asdict
    s=body.scenario.to_scenario()
    calculate(body.scenario)
    if s.canopy is None:raise SimulationError('canopy','Enable a canopy for inflation refinement.')
    if any(not .0125<=step<=.1 for step in body.steps):raise SimulationError('steps','Use steps from 0.0125 to 0.1 s.')
    return dict(scenario=body.scenario.model_dump(by_alias=True),rows=[dict(step=step,inflation=duration,**asdict(Simulation().run(replace(s,time_step_s=step,canopy=replace(s.canopy,inflation_duration_s=duration))).summary)) for step in body.steps for duration in (0,1,3)],note='Supplementary numerical refinement; sampled peaks are not measured harness loads.')


@app.get('/api/verification/test-report')
def test_report():
    import json
    from pathlib import Path
    path=Path(__file__).resolve().parents[2]/'local-data'/'verification-test-report.json'
    if not path.exists():return dict(status='Not generated',note='Run scripts/test_report.py locally. This endpoint never executes tests.')
    from hashlib import sha256
    report=json.loads(path.read_text())
    root=path.parents[1]
    expected=report.get('sourceSha256',{})
    current={str(p.relative_to(root)).replace('\\','/'):sha256(p.read_bytes()).hexdigest() for folder in ('backend','frontend/src') for p in (root/folder).rglob('*') if p.is_file() and p.suffix in ('.py','.ts','.tsx','.json','.css') and '__pycache__' not in str(p)}
    return dict(report,isCurrentSource=expected==current,status='Current' if expected==current else 'Stale: regenerate after source changes')


class Observation(WireModel):
    time_s: FiniteFloat = Field(ge=0)
    height_msl_m: FiniteFloat = Field(ge=-500,le=86000)
    velocity_mps: FiniteFloat = Field(ge=-500,le=500)


class EvaluationCriteria(WireModel):
    intended_use: str = Field(min_length=1,max_length=1000)
    justification: str = Field(min_length=1,max_length=2000)
    altitude_rmse_max: FiniteFloat = Field(gt=0)
    velocity_mae_max: FiniteFloat = Field(gt=0)
    minimum_coverage_percent: FiniteFloat = Field(ge=0,le=100)


class ComparisonInput(WireModel):
    scenario: ScenarioInput
    points: list[Observation] = Field(min_length=1,max_length=25000)
    ground: FiniteFloat
    provenance: dict = Field(default_factory=dict)
    criteria: EvaluationCriteria | None = None


@app.post('/api/validation/compare')
@app.post('/api/validation/report')
def empirical_comparison(body: ComparisonInput):
    from .validation import compare
    from hashlib import sha256
    import json
    points=[p.model_dump(by_alias=True) for p in body.points]
    if any(a['timeS']>=b['timeS'] for a,b in zip(points,points[1:])):
        raise SimulationError('points','Observation timestamps must be strictly increasing.')
    if body.scenario.environment.density_model=='us-standard-1976' and body.scenario.environment.ground_elevation_m!=body.ground:
        raise SimulationError('ground','Use the same ground elevation for measurements and atmosphere.')
    wire=calculate(body.scenario)
    # Adapt validated wire values back to production dataclass result without a second solver run.
    from .models import Sample,Event,Summary
    result=SimulationResult([Sample(**p.model_dump()) for p in wire.samples],[Event(**e.model_dump()) for e in wire.events],Summary(**wire.summary.model_dump()))
    report=compare(result,body.scenario.to_scenario(),points,body.ground,body.criteria.model_dump(by_alias=True) if body.criteria else None)
    report.update(result=wire.model_dump(by_alias=True),provenance=body.provenance,weatherSource=wire.weather_source,selectedMeasurementsSha256=sha256(json.dumps(points,sort_keys=True).encode()).hexdigest(),version=1)
    return report


@app.post('/api/validation/quality')
def recording_quality(body: TelemetryInput):
    parsed=parse_flysight(body.content)
    return {k:v for k,v in parsed.items() if k!='samples'}

