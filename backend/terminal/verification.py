"""Independent analytical references evaluated against the production Euler solver."""
from dataclasses import replace, asdict
from math import sqrt, tanh, log, exp, isfinite
from .models import Scenario, Skydiver, Environment, SimulationError
from .simulation import Simulation
from .metrics import absolute_error, relative_error, convergence_order


def gravity_only_reference(h, v, g, t):
    return h-v*t-g*t*t/2, v+g*t


def quadratic_drag_reference(h, m, rho, b, g, t):
    terminal = sqrt(2*m*g/(rho*b))
    x = g*t/terminal
    return h-terminal**2/g*(abs(x)+log(1+exp(-2*abs(x)))-log(2)), terminal*tanh(x)


def state_at(samples, time):
    from bisect import bisect_left
    index = bisect_left([s.time_s for s in samples], time)
    if index >= len(samples):
        raise SimulationError('evaluationTimeS', 'Evaluation time must precede modeled ground contact.')
    if index == 0 or samples[index].time_s == time:
        return samples[index].altitude_m, samples[index].velocity_mps
    a, b = samples[index-1:index+1]
    f = (time-a.time_s)/(b.time_s-a.time_s)
    return a.altitude_m+(b.altitude_m-a.altitude_m)*f, a.velocity_mps+(b.velocity_mps-a.velocity_mps)*f


def verify(scenario, time, steps):
    scenario.validate()
    if scenario.canopy or scenario.wind_gust or scenario.environment.density_model != 'constant' or scenario.initial_velocity_mps != 0:
        raise SimulationError('scenario', 'Analytical drag verification requires constant density, still air, no canopy and zero initial velocity.')
    if not 0 < time <= 20 or len(steps) < 2 or len(steps) > 4 or any(not .0125 <= s <= .1 for s in steps) or len(set(steps)) != len(steps):
        raise SimulationError('steps', 'Choose 2–4 distinct steps between 0.0125 and 0.1 s and evaluation time (0,20] s.')
    env, sky = scenario.environment, scenario.skydiver
    if scenario.mode == 'gravity-only':
        exact_h, exact_v = gravity_only_reference(scenario.initial_altitude_m, 0, env.gravity_mps2, time)
    else:
        exact_h, exact_v = quadratic_drag_reference(scenario.initial_altitude_m, sky.mass_kg, env.air_density_kg_m3, sky.body_drag_area_m2, env.gravity_mps2, time)
    if exact_h <= 0:
        raise SimulationError('evaluationTimeS', 'Analytical reference must still be airborne.')
    rows, curves = [], []
    terminal = None
    for step in sorted(steps, reverse=True):
        result = Simulation().run(replace(scenario, time_step_s=step))
        h, v = state_at(result.samples, time)
        terminal = result.summary.body_terminal_speed_mps
        row = dict(step=step, altitude=h, velocity=v, altitudeError=absolute_error(exact_h,h), velocityError=absolute_error(exact_v,v),
                   altitudeRelativeError=relative_error(exact_h,h), velocityRelativeError=relative_error(exact_v,v),
                   altitudeLossRelativeError=relative_error(scenario.initial_altitude_m-exact_h, scenario.initial_altitude_m-h),
                   altitudeOrder=None, velocityOrder=None)
        if rows:
            ratio=rows[-1]['step']/step
            row.update(altitudeOrder=convergence_order(rows[-1]['altitudeError'],row['altitudeError'],ratio),
                       velocityOrder=convergence_order(rows[-1]['velocityError'],row['velocityError'],ratio))
        rows.append(row)
        if step == min(steps):
            for s in result.samples:
                if s.time_s > time: break
                reference = gravity_only_reference(scenario.initial_altitude_m,0,env.gravity_mps2,s.time_s) if scenario.mode=='gravity-only' else quadratic_drag_reference(scenario.initial_altitude_m,sky.mass_kg,env.air_density_kg_m3,sky.body_drag_area_m2,env.gravity_mps2,s.time_s)
                curves.append(dict(time=s.time_s, numericalAltitude=s.altitude_m, numericalVelocity=s.velocity_mps, analyticalAltitude=reference[0], analyticalVelocity=reference[1]))
    return dict(exactAltitude=exact_h, exactVelocity=exact_v, terminalVelocity=terminal, rows=rows, curves=curves,
                evaluationTimeS=time, scenario=asdict(scenario), note='Numerical verification under the stated benchmark assumptions; not empirical safety validation.')


def consistency(scenario):
    result=Simulation().run(scenario)
    checks=dict(finiteStates=all(isfinite(x) for s in result.samples for x in (s.time_s,s.altitude_m,s.velocity_mps,s.acceleration_mps2)),
                increasingTime=all(a.time_s<b.time_s for a,b in zip(result.samples,result.samples[1:])),
                groundContact=result.samples[-1].altitude_m==0,
                dragOpposesRelativeMotion=all(s.vertical_drag_n*(s.velocity_mps-s.vertical_wind_mps)>=0 for s in result.samples))
    if scenario.mode=='gravity-only':checks['gravityOnlyAcceleration']=all(s.acceleration_mps2==scenario.environment.gravity_mps2 for s in result.samples)
    if scenario.canopy:
        checks['deploymentAltitude']=all(e.altitude_m==scenario.canopy.deploy_altitude_m for e in result.events if e.kind=='DEPLOYMENT')
        checks['deploymentOccurred']=result.summary.deployment_time_s is not None
        checks['eventVelocityContinuity']=all(any(abs(s.time_s-e.time_s)<1e-10 and abs(s.velocity_mps-e.velocity_mps)<1e-10 for s in result.samples) for e in result.events if e.kind=='DEPLOYMENT')
        if scenario.canopy.inflation_duration_s>0 and not scenario.wind_gust:
            checks['gradualDeploymentForceContinuity']=all(e.acceleration_before_mps2==e.acceleration_after_mps2 for e in result.events if e.kind=='DEPLOYMENT')
    return dict(checks=checks, note='Computational invariants, not operational safety criteria.')
