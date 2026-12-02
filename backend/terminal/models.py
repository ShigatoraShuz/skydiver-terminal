from dataclasses import dataclass
from enum import StrEnum
from math import isfinite


class SimulationError(ValueError):
    def __init__(self, field: str, message: str, code: str = "invalid_input"):
        super().__init__(message)
        self.field = field
        self.code = code


@dataclass(frozen=True, slots=True)
class Skydiver:
    mass_kg: float
    body_drag_area_m2: float


@dataclass(frozen=True, slots=True)
class Environment:
    gravity_mps2: float = 9.81
    air_density_kg_m3: float = 1.225
    density_model: str = 'constant'
    ground_elevation_m: float = 0.0

    def density_at(self, altitude_above_ground_m: float) -> float:
        if self.density_model == 'us-standard-1976':
            from .atmosphere import standard_density
            return standard_density(self.ground_elevation_m + altitude_above_ground_m)
        return self.air_density_kg_m3


@dataclass(frozen=True, slots=True)
class Canopy:
    deploy_altitude_m: float
    drag_area_m2: float
    glide_ratio: float = 0.0
    inflation_duration_s: float = 0.0


@dataclass(frozen=True, slots=True)
class WindGust:
    start_s: float
    duration_s: float
    crosswind_mps: float = 0.0
    vertical_wind_mps: float = 0.0

    @property
    def end_s(self) -> float:
        return self.start_s + self.duration_s


@dataclass(frozen=True, slots=True)
class Scenario:
    skydiver: Skydiver
    environment: Environment
    initial_altitude_m: float
    initial_velocity_mps: float = 0.0
    time_step_s: float = 0.05
    canopy: Canopy | None = None
    wind_gust: WindGust | None = None
    mode: str = 'drag'

    def validate(self) -> None:
        if self.mode not in ('drag', 'gravity-only'):
            raise SimulationError('mode', 'Choose drag or gravity-only.')
        if self.mode == 'gravity-only' and (self.canopy or self.wind_gust):
            raise SimulationError('mode', 'Gravity-only benchmarks exclude canopy and wind.')
        if self.environment.density_model not in ('constant', 'us-standard-1976'):
            raise SimulationError('environment.densityModel', 'Choose constant density or U.S. Standard Atmosphere 1976.')
        if not isfinite(self.environment.ground_elevation_m):
            raise SimulationError('environment.groundElevationM', 'Ground elevation must be finite.')
        if self.environment.density_model == 'us-standard-1976' and not (
                0 <= self.environment.ground_elevation_m < self.environment.ground_elevation_m + self.initial_altitude_m <= 86000):
            raise SimulationError('environment.groundElevationM', 'Standard atmosphere requires the whole descent between 0 and 86000 m MSL.')
        positive = (
            ("skydiver.massKg", self.skydiver.mass_kg, "Total mass"),
            ("environment.gravityMps2", self.environment.gravity_mps2, "Gravity"),
            ("environment.airDensityKgM3", self.environment.air_density_kg_m3, "Air density"),
            ("initialAltitudeM", self.initial_altitude_m, "Initial altitude"),
            ("timeStepS", self.time_step_s, "Time step"),
        )
        for field, value, label in positive:
            if not isfinite(value) or value <= 0:
                raise SimulationError(field, f"{label} must be a finite number greater than zero.")
        drag = self.skydiver.body_drag_area_m2
        if not isfinite(drag) or (drag != 0 if self.mode == 'gravity-only' else drag <= 0):
            raise SimulationError('skydiver.bodyDragAreaM2', 'Use zero drag for gravity-only; positive drag otherwise.')
        if not isfinite(self.initial_velocity_mps):
            raise SimulationError("initialVelocityMps", "Initial velocity must be finite.")

        if self.canopy:
            if not isfinite(self.canopy.inflation_duration_s) or self.canopy.inflation_duration_s < 0:
                raise SimulationError("canopy.inflationDurationS", "Inflation duration must be finite and zero or greater.")
            if not 0 < self.canopy.deploy_altitude_m < self.initial_altitude_m:
                raise SimulationError(
                    "canopy.deployAltitudeM", "Deployment altitude must be between ground and release."
                )
            if not isfinite(self.canopy.drag_area_m2) or self.canopy.drag_area_m2 <= self.skydiver.body_drag_area_m2:
                raise SimulationError("canopy.dragAreaM2", "Canopy drag area must exceed body drag area.")
            if not isfinite(self.canopy.glide_ratio) or self.canopy.glide_ratio < 0:
                raise SimulationError("canopy.glideRatio", "Glide ratio must be finite and zero or greater.")

        if self.wind_gust:
            gust = self.wind_gust
            if not isfinite(gust.start_s) or gust.start_s < 0:
                raise SimulationError("windGust.startS", "Gust start must be finite and zero or greater.")
            if not isfinite(gust.end_s) or gust.end_s <= gust.start_s:
                raise SimulationError("windGust.durationS", "Enter a positive, finite gust duration.")
            for field, value in (
                ("windGust.crosswindMps", gust.crosswind_mps),
                ("windGust.verticalWindMps", gust.vertical_wind_mps),
            ):
                if not isfinite(value):
                    raise SimulationError(field, "Wind speed must be finite.")


class Phase(StrEnum):
    FREE_FALL = "FREE_FALL"
    CANOPY = "CANOPY"


class EventKind(StrEnum):
    DEPLOYMENT = "DEPLOYMENT"
    GUST_START = "GUST_START"
    GUST_END = "GUST_END"
    GROUND_CONTACT = "GROUND_CONTACT"


@dataclass(frozen=True, slots=True)
class Sample:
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


@dataclass(frozen=True, slots=True)
class Event:
    kind: EventKind
    time_s: float
    altitude_m: float
    velocity_mps: float
    acceleration_before_mps2: float
    acceleration_after_mps2: float | None
    vertical_drag_before_n: float
    vertical_drag_after_n: float | None


@dataclass(frozen=True, slots=True)
class Summary:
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


@dataclass(frozen=True, slots=True)
class SimulationResult:
    samples: list[Sample]
    events: list[Event]
    summary: Summary

