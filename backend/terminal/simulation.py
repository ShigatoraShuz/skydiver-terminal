from math import inf, isfinite, sqrt, ulp

from .models import Event, EventKind, Phase, Sample, Scenario, SimulationError, SimulationResult, Summary

MAX_STEPS = 25_000
HARD_CONTACT_FRACTION = 0.8


class Simulation:
    """Deterministic Forward Euler integration in SI units."""

    def run(self, scenario: Scenario) -> SimulationResult:
        scenario.validate()
        skydiver, environment = scenario.skydiver, scenario.environment
        canopy, gust = scenario.canopy, scenario.wind_gust
        mass, gravity = skydiver.mass_kg, environment.gravity_mps2
        reference_density = environment.density_at(0)
        body_k = (0.5 * reference_density * skydiver.body_drag_area_m2) / mass
        canopy_k = (0.5 * reference_density * canopy.drag_area_m2) / mass if canopy else body_k
        if scenario.mode != 'gravity-only' and not all(isfinite(k) and k > 0 and isfinite(gravity / k) for k in (body_k, canopy_k)):
            raise SimulationError("environment.airDensityKgM3", "Use smaller physical inputs. The drag coefficient is outside numerical range.")

        t, h, v = 0.0, scenario.initial_altitude_m, scenario.initial_velocity_mps
        forward, drift = 0.0, 0.0
        phase = Phase.FREE_FALL
        crosswind, vertical_wind = 0.0, 0.0
        weather = [(gust.start_s, EventKind.GUST_START), (gust.end_s, EventKind.GUST_END)] if gust else []
        samples: list[Sample] = []
        events: list[Event] = []
        deployment: Event | None = None
        inflation_duration = canopy.inflation_duration_s if canopy else 0.0
        inflation_start = inf
        inflation_end = inf
        full_inflation_time = None
        peak_opening_deceleration = None
        inflation_altitude_loss = None

        def force() -> tuple[float, float]:
            relative_speed = v - vertical_wind
            drag_per_mass = local_k() * relative_speed * abs(relative_speed)
            acceleration, drag = gravity - drag_per_mass, mass * drag_per_mass
            if not isfinite(acceleration) or not isfinite(drag):
                raise SimulationError("timeStepS", "The model exceeded numerical range. Reduce the time step or input magnitudes.", "unstable_step")
            return acceleration, drag

        def local_k() -> float:
            try:
                density = environment.density_at(h)
            except ValueError as error:
                raise SimulationError('initialAltitudeM', str(error)) from error
            k = body_k
            if phase is Phase.CANOPY:
                k = canopy_k
                if t < inflation_end:
                    fraction = (t - inflation_start) / inflation_duration
                    k = body_k + (canopy_k - body_k) * fraction
            return k * (density / reference_density)

        def event(kind: EventKind, before: tuple[float, float], after: tuple[float, float] | None) -> Event:
            return Event(kind, t, h, v, before[0], after[0] if after else None, before[1], after[1] if after else None)

        def sample(acceleration: float, drag: float) -> Sample:
            return Sample(t, h, v, acceleration, phase, forward, drift, crosswind, vertical_wind, drag)

        if gust and gust.start_s == 0:
            before = force()
            crosswind, vertical_wind = gust.crosswind_mps, gust.vertical_wind_mps
            events.append(event(EventKind.GUST_START, before, force()))
            weather.pop(0)
        samples.append(sample(*force()))

        nominal_index = 1
        while h > 0:
            if len(samples) > MAX_STEPS:
                raise SimulationError("timeStepS", f"The run exceeded {MAX_STEPS:,} steps. Increase the time step or shorten the scenario.", "step_budget")

            nominal_end = nominal_index * scenario.time_step_s
            boundary = canopy.deploy_altitude_m if canopy and phase is Phase.FREE_FALL else 0.0
            altitude_time = t + (h - boundary) / v if v > 0 else inf
            weather_time = weather[0][0] if weather else inf
            t_next = min(nominal_end, altitude_time, weather_time, inflation_end if full_inflation_time is None else inf)
            tolerance = 8 * ulp(t_next)
            reaches_altitude = altitude_time - t_next <= tolerance
            reaches_weather = weather_time - t_next <= tolerance
            if reaches_weather:
                t_next = weather_time
            delta = t_next - t
            if delta <= 0 or not isfinite(delta):
                raise SimulationError("timeStepS", "Time stopped advancing. Increase the time step or reduce the input magnitudes.", "time_resolution")
            if t_next >= nominal_end - tolerance:
                nominal_index += 1

            acceleration, _ = force()
            # Forward Euler is locally unstable when the drag slope times the step reaches two.
            if 2 * (local_k() * abs(v - vertical_wind) * delta) >= 2:
                raise SimulationError("timeStepS", "Drag changes too quickly for this Euler step. Try a smaller time step.", "unstable_step")
            new_h = boundary if reaches_altitude else h - v * delta
            if phase is Phase.CANOPY and canopy:
                forward += canopy.glide_ratio * max(0.0, h - new_h)
                drift += crosswind * delta
            t, h, v = t_next, new_h, v + acceleration * delta
            if not all(isfinite(value) for value in (h, v, forward, drift)):
                raise SimulationError("timeStepS", "The calculated state became nonfinite. Try a smaller step or smaller input magnitudes.", "unstable_step")
            before = force()
            opening_step = deployment is not None and full_inflation_time is None
            if opening_step:
                peak_opening_deceleration = max(peak_opening_deceleration or 0.0, -before[0])
                if t >= inflation_end:
                    full_inflation_time = t
                    inflation_altitude_loss = max(0.0, deployment.altitude_m - h)

            if reaches_altitude and boundary == 0:
                events.append(event(EventKind.GROUND_CONTACT, before, None))
                samples.append(sample(*before))
                break

            kinds = []
            if reaches_altitude:
                phase = Phase.CANOPY
                inflation_start = t
                inflation_end = t + inflation_duration
                kinds.append(EventKind.DEPLOYMENT)
            if reaches_weather and gust:
                _, kind = weather.pop(0)
                crosswind = gust.crosswind_mps if kind is EventKind.GUST_START else 0.0
                vertical_wind = gust.vertical_wind_mps if kind is EventKind.GUST_START else 0.0
                kinds.append(kind)

            after = force()
            if opening_step:
                peak_opening_deceleration = max(peak_opening_deceleration or 0.0, -after[0])
            for kind in kinds:
                recorded = event(kind, before, after)
                events.append(recorded)
                if kind is EventKind.DEPLOYMENT:
                    deployment = recorded
                    if inflation_end == t:
                        full_inflation_time = t
                        inflation_altitude_loss = 0.0
                    peak_opening_deceleration = max(0.0, -after[0])
            samples.append(sample(*after))

        body_terminal = sqrt(gravity / body_k) if body_k else None
        speed = abs(v)
        summary = Summary(
            t, speed, forward, drift, body_terminal, sqrt(gravity / canopy_k) if canopy else None,
            deployment.time_s if deployment else None,
            deployment.acceleration_after_mps2 if deployment else None,
            body_terminal is None or speed >= HARD_CONTACT_FRACTION * body_terminal,
            full_inflation_time_s=full_inflation_time,
            peak_opening_deceleration_mps2=peak_opening_deceleration,
            inflation_altitude_loss_m=inflation_altitude_loss,
        )
        return SimulationResult(samples, events, summary)

