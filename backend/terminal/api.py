from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, FiniteFloat
from pydantic.alias_generators import to_camel

from .models import Canopy, Environment, EventKind, Phase, Scenario, SimulationError, SimulationResult, Skydiver, WindGust
from .simulation import Simulation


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


class CanopyInput(WireModel):
    deploy_altitude_m: FiniteFloat
    drag_area_m2: FiniteFloat
    glide_ratio: FiniteFloat = 0.0


class WindGustInput(WireModel):
    start_s: FiniteFloat
    duration_s: FiniteFloat
    crosswind_mps: FiniteFloat = 0.0
    vertical_wind_mps: FiniteFloat = 0.0


class ScenarioInput(WireModel):
    skydiver: SkydiverInput
    environment: EnvironmentInput
    initial_altitude_m: FiniteFloat
    initial_velocity_mps: FiniteFloat = 0.0
    time_step_s: FiniteFloat = 0.05
    canopy: CanopyInput | None = None
    wind_gust: WindGustInput | None = None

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


class SimulationOutput(WireModel):
    samples: list[SampleOutput]
    events: list[EventOutput]
    summary: SummaryOutput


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


@app.post("/api/simulations", response_model=SimulationOutput, responses={422: {"model": ErrorOutput}})
def calculate(scenario: ScenarioInput) -> SimulationResult:
    return Simulation().run(scenario.to_scenario())

