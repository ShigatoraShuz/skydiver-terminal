import { BookOpen, FlaskConical, Play, SlidersHorizontal } from 'lucide-react'

const effects = [
  ['Total mass', 'More mass reduces drag-induced acceleration for the same speed and drag area.'],
  ['Initial altitude', 'Sets the available distance and time before contact.'],
  ['Initial downward velocity', 'Changes the early trajectory. A negative value starts with upward motion.'],
  ['Gravity', 'Changes the downward acceleration and the still-air terminal speed.'],
  ['Air density', 'Increases or decreases quadratic drag in both phases.'],
  ['Body drag area', 'Sets aerodynamic resistance before the parachute opens.'],
  ['Parachute enabled', 'Adds a canopy phase with a larger drag area.'],
  ['Deployment altitude', 'Sets where the drag switch occurs and the distance left to slow down.'],
  ['Canopy drag area', 'Changes the opening acceleration and the settling speed.'],
  ['Glide ratio', 'Estimates forward travel per metre descended under canopy.'],
  ['Time step', 'Controls the numerical resolution and affects integration error.'],
  ['Crosswind', 'Adds signed sideways drift while the canopy is open.'],
  ['Vertical air speed', 'Changes vertical drag through the speed relative to the air.'],
  ['Gust start and duration', 'Set when wind begins and how long it acts before contact.'],
]

export function Guide({ about, onSetup, onSimulate }: { about: boolean; onSetup: () => void; onSimulate: () => void }) {
  return <>
    <div className="page-heading">
      <div>
        <h1>{about ? 'About Terminal' : 'How the descent works'}</h1>
        <p>{about ? 'A computational science simulator for exploring vertical descent.' : 'Follow the forces and inputs behind each stage of the run.'}</p>
      </div>
      <button className="button secondary" onClick={onSetup}><SlidersHorizontal size={16} />Open setup</button>
    </div>
    {about ? (
      <div className="glass-card reading-panel">
        <section><h2><BookOpen size={20} />What the model represents</h2><p>Terminal applies gravity and quadratic drag to the skydiver and equipment as one body. Each run starts at release and ends at ground contact. The wind preset adds a time-limited crosswind and vertical air motion.</p></section>
        <section><h2><FlaskConical size={20} />What the animation represents</h2><p>The aircraft, body poses, canopy inflation, and scenery illustrate the calculated trajectory. Forward glide is estimated from a fixed glide ratio, and canopy drift follows the configured crosswind.</p></section>
        <section><h2>Educational use</h2><p>The hard-contact illustration appears when contact speed reaches 80% of the body-only still-air terminal speed. This threshold is a classroom display rule. Use the calculated trajectory, speed, and acceleration for comparisons.</p></section>
        <button className="button primary" onClick={onSimulate}><Play size={17} />Open simulator</button>
      </div>
    ) : <>
      <div className="glass-card reading-panel">
        <section><h2>Free fall</h2><p>Gravity accelerates the skydiver downward. Drag opposes the motion relative to the air and grows with the square of that relative speed. Terminal velocity is the steady speed at which weight and drag balance.</p></section>
        <section><h2>Parachute and gust events</h2><p>At deployment, the model switches to a larger effective drag area. Gusts change air-relative velocity at their start and end. Altitude and velocity stay continuous at these events, while acceleration can jump.</p></section>
        <section><h2>Forward Euler</h2><p>Each step uses the current velocity to advance altitude and the current acceleration to advance velocity. A step is shortened when it reaches deployment, a gust boundary, or ground contact.</p></section>
        <p className="equation" aria-label="Acceleration equals gravity minus air density times drag area over twice mass, times relative velocity times its absolute value">a = g − (ρB / 2m) · vᵣₑₗ|vᵣₑₗ|</p>
      </div>
      <section className="glass-card run-table-card">
        <h2>How each input affects the run</h2>
        <div className="table-scroll">
          <table className="data-table effects-table"><thead><tr><th>Input</th><th>What to watch</th></tr></thead>
            <tbody>{effects.map(([name, effect]) => <tr key={name}><th scope="row">{name}</th><td>{effect}</td></tr>)}</tbody>
          </table>
        </div>
      </section>
    </>}
  </>
}

