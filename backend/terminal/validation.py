"""Align GNSS observations with modeled airborne states without extrapolation."""
from dataclasses import asdict
from .metrics import error_metrics, relative_error
from .verification import state_at
from .models import SimulationError


def compare(result, scenario, points, ground, criteria=None):
    if not points:
        raise SimulationError('points', 'Select at least one accepted observation.')
    first=points[0]
    if abs(scenario.initial_altitude_m-(first['heightMslM']-ground))>1e-6 or abs(scenario.initial_velocity_mps-first['velocityMps'])>1e-6:
        raise SimulationError('scenario', 'Initialize altitude and velocity from the first selected observation.')
    rows=[]
    for p in points:
        time=p['timeS']-first['timeS']
        if time>result.summary.duration_s:continue
        h,v=state_at(result.samples,time)
        measured=p['heightMslM']-ground
        rows.append(dict(time=time,measuredAltitude=measured,modeledAltitude=h,measuredVelocity=p['velocityMps'],modeledVelocity=v,
                         altitudeResidual=h-measured,velocityResidual=v-p['velocityMps'],altitudeAbsoluteError=abs(h-measured),velocityAbsoluteError=abs(v-p['velocityMps']),
                         altitudeRelativeError=relative_error(measured,h,1),velocityRelativeError=relative_error(p['velocityMps'],v,1)))
    metrics={}
    for key,observed,modeled in [('altitude','measuredAltitude','modeledAltitude'),('velocity','measuredVelocity','modeledVelocity')]:
        metrics[key]=error_metrics([r[observed] for r in rows],[r[modeled] for r in rows],1)
    metrics['altitudeLoss']=error_metrics([rows[0]['measuredAltitude']-r['measuredAltitude'] for r in rows],[rows[0]['modeledAltitude']-r['modeledAltitude'] for r in rows],1)
    status='Insufficient evidence' if len(rows)<3 else 'Exploratory comparison'
    coverage=len(rows)/len(points)*100
    if criteria and len(rows)>=3:
        if not criteria['justification'].strip() or not criteria['intendedUse'].strip():
            raise SimulationError('criteria','Describe the intended use and justify thresholds before evaluation.')
        passed=metrics['altitude']['rmse']<=criteria['altitudeRmseMax'] and metrics['velocity']['mae']<=criteria['velocityMaeMax'] and coverage>=criteria['minimumCoveragePercent']
        status='Meets evaluation criteria' if passed else 'Does not meet criteria'
    return dict(rows=rows,metrics=metrics,selected=len(points),overlap=len(rows),coveragePercent=coverage,assessment=status,
                window=dict(startS=first['timeS'],endS=points[-1]['timeS'],durationS=points[-1]['timeS']-first['timeS']),
                altitudeRmse=metrics['altitude']['rmse'],velocityRmse=metrics['velocity']['rmse'],criteria=criteria,
                scenario=asdict(scenario),notes=['Initial sample is included and initializes the model.','Samples after modeled contact are excluded; no extrapolation.','Relative errors omit absolute reference values at or below 1 m or 1 m/s.','GNSS does not establish mass, drag, phase, deployment or matched weather.','Criteria apply only to the stated educational use; no operational safety validation.'])
