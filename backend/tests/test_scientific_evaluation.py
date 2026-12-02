import asyncio
from dataclasses import replace
import httpx
import pytest
from terminal.api import app
from terminal.models import Scenario,Skydiver,Environment,Canopy,SimulationError
from terminal.simulation import Simulation
from terminal.verification import verify,gravity_only_reference,consistency
from terminal.metrics import error_metrics,relative_error,convergence_order
from terminal.validation import compare

BASE=Scenario(Skydiver(75,.5),Environment(),3000)

def post(path,body):
    async def run():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url='http://test') as c:
            return await c.post(path,json=body)
    return asyncio.run(run())

def test_error_metric_definitions_and_undefined_percentages():
    m=error_metrics([0,2],[2,0],1)
    assert m['rmse']==2 and m['mae']==2 and m['meanSignedError']==0
    assert m['relativeCount']==1 and m['meanRelativeError']==100
    assert relative_error(0,1) is None
    assert convergence_order(2,1)==1
    assert convergence_order(0,0) is None
    with pytest.raises(ValueError):error_metrics([],[])

def test_gravity_only_has_no_terminal_velocity_and_is_mass_independent():
    s=replace(BASE,skydiver=Skydiver(75,0),mode='gravity-only')
    a=Simulation().run(s);b=Simulation().run(replace(s,skydiver=Skydiver(90,0)))
    assert a.samples==b.samples
    assert a.summary.body_terminal_speed_mps is None
    assert a.summary.illustrative_hard_contact
    assert all(p.acceleration_mps2==9.81 and p.vertical_drag_n==0 for p in a.samples)
    assert all(consistency(s)['checks'].values())
    assert gravity_only_reference(3000,0,9.81,5)==(2877.375,49.050000000000004)
    assert a.samples[-1].altitude_m==0
    with pytest.raises(SimulationError):Simulation().run(replace(s,canopy=Canopy(1200,2.5)))
    with pytest.raises(SimulationError):Simulation().run(replace(BASE,skydiver=Skydiver(75,0)))

@pytest.mark.parametrize('duration,peak,loss',[(0,39.24,0),(1,17.86,44.65),(3,9.31,118.42)])
def test_original_paper_inflation_results(duration,peak,loss):
    r=Simulation().run(replace(BASE,canopy=Canopy(1200,2.5,.35,duration)))
    assert round(r.summary.peak_opening_deceleration_mps2,2)==peak
    assert round(r.summary.inflation_altitude_loss_m,2)==loss

def test_analytical_errors_and_convergence_preserve_paper():
    r=verify(BASE,5,[.1,.05,.025])
    assert r['rows'][0]['velocityError']==pytest.approx(.1799124109)
    assert r['rows'][-1]['altitudeError']==pytest.approx(.3547903625)
    assert .95<r['rows'][-1]['velocityOrder']<1.05
    with pytest.raises(SimulationError):verify(BASE,20,[.001,.05])
    with pytest.raises(SimulationError):verify(replace(BASE,canopy=Canopy(1200,2.5)),5,[.1,.05])

def test_alignment_metrics_coverage_and_criteria():
    r=Simulation().run(BASE)
    points=[dict(timeS=100+s.time_s,heightMslM=s.altitude_m+20,velocityMps=s.velocity_mps) for s in r.samples[::10]]
    # Paired measurements from known numerical states isolate alignment from physics.
    report=compare(r,BASE,points,20)
    assert report['altitudeRmse']<1e-9 and report['velocityRmse']<1e-9
    assert report['assessment']=='Exploratory comparison'
    points.append(dict(timeS=200,heightMslM=0,velocityMps=0))
    report=compare(r,BASE,points,20,dict(intendedUse='Fixture alignment',justification='Exact numerical fixture, 1e-6 tolerance.',altitudeRmseMax=1e-6,velocityMaeMax=1e-6,minimumCoveragePercent=100))
    assert report['coveragePercent']<100 and report['assessment']=='Does not meet criteria'
    with pytest.raises(SimulationError):compare(r,BASE,[dict(timeS=0,heightMslM=0,velocityMps=0)],0)
    assert compare(r,BASE,points[:1],20)['assessment']=='Insufficient evidence'

def test_new_api_validation_and_null_wire_value():
    scenario=dict(mode='gravity-only',skydiver=dict(massKg=75,bodyDragAreaM2=0),environment={},initialAltitudeM=3000)
    response=post('/api/simulations',scenario)
    assert response.status_code==200 and response.json()['summary']['bodyTerminalSpeedMps'] is None
    assert post('/api/verification/convergence',dict(scenario=scenario)).status_code==200
    assert post('/api/verification/terminal-velocity',scenario).json()['theoretical'] is None
    assert post('/api/validation/compare',dict(scenario=scenario,ground=0,points=[dict(timeS=0,heightMslM=3000,velocityMps=0),dict(timeS=0,heightMslM=2999,velocityMps=1)])).status_code==422
    assert post('/api/verification/convergence',dict(scenario=scenario,steps=[0,.1])).status_code==422

def test_empirical_api_criteria_and_gravity_initialization():
    scenario=dict(mode='gravity-only',skydiver=dict(massKg=75,bodyDragAreaM2=0),environment={},initialAltitudeM=3000,timeStepS=.1)
    points=[dict(timeS=i/10,heightMslM=3000-9.81*.01*i*(i-1)/2,velocityMps=9.81*i/10) for i in range(4)]
    criteria=dict(intendedUse='Euler alignment fixture only',justification='Known discrete states; tolerance 1e-6.',altitudeRmseMax=1e-6,velocityMaeMax=1e-6,minimumCoveragePercent=100)
    response=post('/api/validation/report',dict(scenario=scenario,ground=0,points=points,criteria=criteria))
    assert response.status_code==200,response.text
    report=response.json()
    assert report['assessment']=='Meets evaluation criteria'
    assert report['result']['summary']['bodyTerminalSpeedMps'] is None
    assert report['rows'][0]['velocityRelativeError'] is None
    assert len(report['selectedMeasurementsSha256'])==64
    criteria['justification']=' '
    assert post('/api/validation/compare',dict(scenario=scenario,ground=0,points=points,criteria=criteria)).status_code==422
