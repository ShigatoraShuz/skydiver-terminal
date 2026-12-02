import { Layers, LocateFixed, Plane, Play, SlidersHorizontal } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { sceneAssets } from './assets'
import hero from '../../assets/terminal-visuals/aerovell-intro.webp'
import { FormulaLibrary } from './FormulaLibrary'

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


const team = [
  ['V', 'Von Rodgewine B. Noot'],
  ['L', 'Lloyd Nixon A. Punzalan'],
  ['L', 'Leonard C. Tolentino'],
] as const

function ForceExplorer() {
  const [speed, setSpeed] = useState(20)
  const [canopy, setCanopy] = useState(false)
  const weight = 75 * 9.81
  const drag = .5 * 1.225 * (canopy ? 2.5 : .5) * speed ** 2
  const acceleration = (weight - drag) / 75
  const direction = Math.abs(acceleration) < .05 ? 'approximately balanced' : acceleration > 0 ? 'downward' : 'upward'
  return <section className="force-explorer" aria-labelledby="force-title">
    <div className="force-copy">
      <h2 id="force-title">Gravity pulls. Air pushes back.</h2>
      <p>As downward speed increases, air resistance grows with its square. Double the speed and drag quadruples. When drag matches weight, acceleration reaches zero and the skydiver is at terminal speed.</p>
      <label className="force-slider">Downward speed <strong>{speed} m/s</strong>
        <input type="range" min={0} max={60} value={speed} onChange={event => setSpeed(Number(event.target.value))} />
      </label>
      <label className="field-toggle"><input type="checkbox" checked={canopy} onChange={event => setCanopy(event.target.checked)} /> Open parachute</label>
      <p className="force-result">Net acceleration <strong>{Math.abs(acceleration).toFixed(2)} m/s²</strong> · {direction}</p>
      <small>Example conditions · 75 kg total mass · still air</small>
    </div>
    <div className="force-visual" style={{ '--crew': 'url("' + sceneAssets.crew + '")' } as CSSProperties}>
      <div className="force-vector drag"><span>Drag <strong>{Math.round(drag).toLocaleString()} N</strong></span><div className="force-bar"><i style={{ width: Math.min(100, drag / (weight * 2) * 100) + '%' }} /></div></div>
      <div className="force-art" aria-hidden="true"><div className={canopy ? 'canopy-art' : 'fall-art'} /></div>
      <div className="force-vector weight"><span>Weight <strong>{Math.round(weight)} N</strong></span><div className="force-bar"><i style={{ width: '50%' }} /></div></div>
      {drag > weight * 2 && <small className="force-scale-note">Bar scale capped at twice body weight.</small>}
    </div>
  </section>
}

export function Guide({ about, onSetup, onSimulate }: { about: boolean; onSetup: () => void; onSimulate: () => void }) {
  return <article className={'guide-page' + (about ? ' guide-about' : '')}>
    <header className="guide-hero" style={{ '--guide-image': 'url("' + (about ? sceneAssets.airfield : hero) + '")' } as CSSProperties}>
      <div>
        <p className="guide-kicker">{about ? 'The project' : 'Learn the physics'}</p>
        <h1>{about ? 'About AEROVELL' : 'How the descent works'}</h1>
        <p>{about ? 'A computational science project from De La Salle University–Dasmariñas.' : 'Explore what changes from aircraft exit to ground contact.'}</p>
      </div>
      <button className="button secondary" onClick={about ? onSimulate : onSetup}>{about ? <Play size={16} /> : <SlidersHorizontal size={16} />}{about ? 'Open simulator' : 'Open setup'}</button>
    </header>
    {about ? <>
      <section className="guide-section" aria-labelledby="name-title">
        <h2 id="name-title">Behind the name</h2>
        <div className="name-parts">
          <div><strong>AERO</strong><p>Aviation and the motion of the skydiver through air.</p></div>
          <div><strong>V</strong><p>Wine, also known as Von.</p></div>
          <div><strong>LL</strong><p>Lloyd and Leonard.</p></div>
        </div>
      </section>
      <section className="guide-section" aria-labelledby="team-title">
        <h2 id="team-title">Meet the team</h2>
        <div className="guide-cards">{team.map(([initial, name]) => <article key={name}><span className="team-initial" aria-hidden="true">{initial}</span><h3>{name}</h3></article>)}</div>
      </section>
      <section className="guide-section guide-note">
        <h2>Built for the classroom</h2>
        <p>The simulator applies gravity and quadratic drag from release to ground contact. The aircraft, body poses, and canopy animation illustrate that trajectory. Glide and wind drift are estimates.</p>
        <p>The hard-contact illustration uses a classroom threshold of 80% of body-only still-air terminal speed. The simulator is intended for learning and scenario comparisons.</p>
      </section>
    </> : <>
      <ForceExplorer />
      <FormulaLibrary />
      <section className="guide-section" aria-labelledby="stages-title">
        <h2 id="stages-title">Follow the descent</h2>
        <div className="guide-cards">
          <article><Plane size={22} /><h3>Release</h3><p>Gravity starts pulling the skydiver down. As speed builds, drag reduces the downward acceleration.</p></article>
          <article><Layers size={22} /><h3>Deployment</h3><p>The canopy increases the effective drag area. Velocity stays continuous while acceleration changes sharply.</p></article>
          <article><LocateFixed size={22} /><h3>Ground contact</h3><p>The model stops at zero altitude and reports the speed immediately before contact.</p></article>
        </div>
      </section>
      <section className="guide-section guide-note">
        <h2>How the solver advances time</h2>
        <p>Forward Euler uses the current velocity to update altitude and the current acceleration to update velocity. Steps split at deployment, gust changes, and ground contact.</p>
        <p className="equation" aria-label="Acceleration equals gravity minus air density times drag area over twice mass, times relative velocity times its absolute value">a = g − (ρB / 2m) · vᵣₑₗ|vᵣₑₗ|</p>
        <p>Here B is effective drag area and vᵣₑₗ is downward speed relative to the air.</p>
      </section>
      <section className="guide-section" aria-labelledby="inputs-title">
        <h2 id="inputs-title">How each input affects the run</h2>
        <div className="table-scroll"><table className="data-table effects-table"><thead><tr><th>Input</th><th>What to watch</th></tr></thead>
          <tbody>{effects.map(([name, effect]) => <tr key={name}><th scope="row">{name}</th><td>{effect}</td></tr>)}</tbody>
        </table></div>
      </section>
    </>}
  </article>
}
