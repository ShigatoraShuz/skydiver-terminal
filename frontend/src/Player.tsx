import { Activity, Film, Gauge, Layers, LocateFixed, Mountain, Pause, Plane, Play, RotateCcw, Wind, ArrowDown, BarChart3, Pencil } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { loadSceneImages, type SceneImages } from './assets'
import { clamp, createTrace, distance, format, type Run, type Sample, type SimulationEvent } from './model'
import { createScene, sceneHeight, sceneWidth } from './scene'

interface PlayerProps {
  run: Run
  autoplay: boolean
  visible: boolean
  onEdit: () => void
  onCompare: () => void
}

function Metric({ icon, label, value, unit, status }: { icon: ReactNode; label: string; value: string; unit?: string; status?: boolean }) {
  return (
    <div className="metric">
      <dt>{icon}{label}</dt>
      <dd className={status ? 'metric-status' : ''}><strong>{value}</strong>{unit && <span>{unit}</span>}</dd>
    </div>
  )
}

function playbackStatus(state: Sample, duration: number, deployment: SimulationEvent | undefined, hard: boolean) {
  if (state.timeS === 0) return { phase: 'Ready', status: 'At release', tone: 'teal' }
  if (state.timeS >= duration) return {
    phase: hard ? 'Hard ground contact' : 'Ground contact',
    status: hard ? 'Possible injury' : Math.abs(state.sideDriftM) > 0.1 ? 'Wind drift' : 'Run complete',
    tone: hard ? 'warm' : 'blue',
  }
  if (state.crosswindMps || state.verticalWindMps) return { phase: 'Gust active', status: 'Wind changes the descent', tone: 'teal' }
  if (state.phase === 'CANOPY' && deployment) {
    const age = state.timeS - deployment.timeS
    const opening = age < Math.min(5, 0.65 * (duration - deployment.timeS))
    return opening
      ? { phase: 'Parachute opening', status: 'Drag area increases', tone: 'teal' }
      : { phase: 'Canopy descent', status: 'Canopy drag active', tone: 'teal' }
  }
  const exit = state.timeS < Math.min(5, (deployment?.timeS ?? duration) * 0.27)
  return exit
    ? { phase: 'Aircraft exit', status: 'Leaving the aircraft', tone: 'blue' }
    : { phase: 'Free fall', status: 'Body drag active', tone: 'blue' }
}

function direction(value: number, positive: string, negative: string) {
  return format(Math.abs(value), 1) + ' m/s' + (value ? ' ' + (value > 0 ? positive : negative) : '')
}

export function Player({ run, autoplay, visible, onEdit, onCompare }: PlayerProps) {
  const { result, scenario } = run
  const { durationS, illustrativeHardContact } = result.summary
  const trace = useMemo(() => createTrace(result), [result])
  const paintScene = useMemo(() => createScene(run, trace), [run, trace])
  const canvas = useRef<HTMLCanvasElement>(null)
  const clock = useRef(0)
  const [images, setImages] = useState<SceneImages | null>(null)
  const [assetError, setAssetError] = useState(false)
  const [time, setTime] = useState(0)
  const [rate, setRate] = useState(10)
  const [playing, setPlaying] = useState(() => autoplay && !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const state = trace.sampleAt(time)
  const deployment = result.events.find(event => event.kind === 'DEPLOYMENT')
  const gustStart = result.events.find(event => event.kind === 'GUST_START')
  const gustEnd = result.events.find(event => event.kind === 'GUST_END')
  const landed = time >= durationS
  const display = playbackStatus(state, durationS, deployment, illustrativeHardContact)

  useEffect(() => {
    let mounted = true
    loadSceneImages().then(value => {
      if (mounted) setImages(value)
    }).catch(() => {
      if (mounted) setAssetError(true)
    })
    return () => { mounted = false }
  }, [])

  const draw = useCallback(() => {
    const node = canvas.current
    if (!node || !images || !node.clientWidth) return
    const dpr = window.devicePixelRatio || 1
    const width = Math.max(1, Math.round(node.clientWidth * dpr))
    const height = Math.max(1, Math.round(node.clientHeight * dpr))
    if (node.width !== width || node.height !== height) {
      node.width = width
      node.height = height
    }
    const ctx = node.getContext('2d')
    if (!ctx) return
    ctx.setTransform(width / sceneWidth, 0, 0, height / sceneHeight, 0, 0)
    ctx.clearRect(0, 0, sceneWidth, sceneHeight)
    paintScene(ctx, images, clock.current)
  }, [images, paintScene])

  useEffect(() => {
    const node = canvas.current
    if (!node || !visible) return
    draw()
    const observer = new ResizeObserver(draw)
    observer.observe(node)
    let mounted = true
    void document.fonts.ready.then(() => { if (mounted) draw() })
    return () => {
      mounted = false
      observer.disconnect()
    }
  }, [draw, visible])

  useEffect(() => {
    if (!playing || !visible || (!images && !assetError)) return
    let previous = 0
    let updated = 0
    let frame = 0
    const tick = (now: number) => {
      if (previous) {
        const wallSeconds = Math.min(0.1, (now - previous) / 1000)
        clock.current = Math.min(durationS, clock.current + wallSeconds * rate)
      }
      previous = now
      draw()
      if (now - updated > 32 || clock.current >= durationS) {
        setTime(clock.current)
        updated = now
      }
      if (clock.current >= durationS) setPlaying(false)
      else frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [assetError, draw, durationS, images, playing, rate, visible])

  const seek = (next: number) => {
    clock.current = clamp(next, 0, durationS)
    setTime(clock.current)
    draw()
  }
  const toggle = () => {
    if (playing) {
      setPlaying(false)
      setTime(clock.current)
    } else {
      if (clock.current >= durationS) seek(0)
      setPlaying(true)
    }
  }
  const reset = () => {
    setPlaying(false)
    seek(0)
  }

  const percent = (t: number) => 100 * t / durationS
  const cue = (t: number) => {
    setPlaying(false)
    seek(t)
  }
  const recentGustEvent = [gustEnd, gustStart].find(event => event && time >= event.timeS && time - event.timeS < 4)
  const detail = landed
    ? illustrativeHardContact
      ? 'High modeled contact speed. The braced pose illustrates possible injury.'
      : Math.abs(state.sideDriftM) > 0.1
        ? 'Estimated wind drift at landing is ' + distance(Math.abs(state.sideDriftM)) + ' m ' + (state.sideDriftM > 0 ? 'right.' : 'left.')
        : 'The calculated descent ends at ground contact.'
    : recentGustEvent && recentGustEvent.verticalDragAfterN !== null
      ? 'Vertical drag changes from ' + format(recentGustEvent.verticalDragBeforeN, 0) + ' to ' + format(recentGustEvent.verticalDragAfterN, 0) + ' N.'
      : time === 0
        ? 'Watch the aircraft exit, free fall, and ground contact.'
        : 'Vertical drag ' + format(state.verticalDragN, 0) + ' N · Glide ' + distance(state.forwardM) + ' m'
  const gustStop = gustEnd?.timeS ?? durationS

  return (
    <>
      <div className="page-heading">
        <div><h1>Descent simulator</h1><p>Follow the skydiver from the aircraft to ground contact.</p></div>
        <button className="button secondary" onClick={onEdit}><Pencil size={17} />Edit scenario</button>
      </div>

      <div className="simulation-grid">
        <section className="scene-card" aria-labelledby="scene-title">
          <div className="scene-header">
            <h2 id="scene-title"><span className="scene-play"><Play size={14} /></span>Simulation view</h2>
            <span>Altitude above ground</span>
          </div>
          <div className="scene-surface">
            <canvas ref={canvas} className="scene-canvas" role="img" aria-label={'Animated descent scene. ' + display.phase} data-ready={images ? 'true' : 'false'} />
            {!images && <p className="scene-placeholder" role={assetError ? 'alert' : 'status'}>{assetError ? 'The scene artwork could not load. Telemetry and playback are available.' : 'Loading simulation artwork…'}</p>}
          </div>
        </section>
        <section className="glass-card telemetry" aria-labelledby="telemetry-title">
          <div className="telemetry-heading">
            <h2 id="telemetry-title"><Activity size={23} />Telemetry</h2>
            <span className="number" data-testid="elapsed">{format(time)} s</span>
          </div>
          <span className={'phase-pill ' + display.tone} data-testid="phase"><span />{display.phase}</span>
          <dl className="metrics">
            <Metric icon={<Mountain />} label="Altitude" value={distance(state.altitudeM)} unit="m" />
            <Metric icon={<ArrowDown />} label={landed ? 'Contact speed' : 'Downward velocity'} value={format(landed ? result.summary.contactSpeedMps : state.velocityMps)} unit="m/s" />
            <Metric icon={<Gauge />} label={landed ? 'Pre-contact accel.' : 'Acceleration'} value={format(state.accelerationMps2)} unit="m/s²" />
            <Metric icon={<Layers />} label="Status" value={display.status} status />
          </dl>
          <div className="play-controls">
            <button className="button primary" onClick={toggle}>
              {playing ? <Pause size={18} /> : <Play size={18} />}
              {playing ? 'Pause' : landed ? 'Replay descent' : time > 0 ? 'Resume' : 'Play preview'}
            </button>
            <button className="button secondary icon-button" onClick={reset} disabled={time === 0 && !playing} aria-label="Reset playback"><RotateCcw size={18} /></button>
          </div>
          <p className="telemetry-note">{detail}</p>
          {scenario.windGust && (
            <dl className="wind-metrics">
              <div><dt>Crosswind</dt><dd>{direction(state.crosswindMps, '→', '←')}</dd></div>
              <div><dt>Vertical air</dt><dd>{direction(state.verticalWindMps, '↓', '↑')}</dd></div>
              <div><dt>Side drift</dt><dd data-testid="side-drift">{distance(state.sideDriftM)} m</dd></div>
            </dl>
          )}
          {landed && <button className="button secondary compact" onClick={onCompare}><BarChart3 size={16} />Compare scenario outcomes</button>}
        </section>
      </div>

      <section className="glass-card timeline" aria-labelledby="timeline-title">
        <div className="timeline-heading">
          <h2 id="timeline-title"><Film size={20} />Playback timeline</h2>
          <div className="timeline-meta">
            <label className="speed-control">Speed
              <select aria-label="Playback speed" value={rate} onChange={e => setRate(Number(e.target.value))}>
                {[1, 2, 5, 10, 20, 30].map(speed => <option key={speed} value={speed}>{speed}×</option>)}
              </select>
            </label>
            <span className="number">{format(time)} s / {format(durationS)} s</span>
          </div>
        </div>
        <div className="timeline-track">
          <div className="timeline-band" aria-hidden="true" />
          {deployment && <span className="canopy-band" aria-hidden="true" style={{ left: percent(deployment.timeS) + '%' }} />}
          {gustStart && <span className="gust-band" aria-hidden="true" style={{ left: percent(gustStart.timeS) + '%', width: (percent(gustStop) - percent(gustStart.timeS)) + '%' }} />}
          {[0, deployment?.timeS, durationS].filter((value): value is number => value !== undefined).map(mark => <span key={mark} className="timeline-marker" aria-hidden="true" style={{ left: percent(mark) + '%' }} />)}
          <input
            aria-label="Playback position"
            aria-valuetext={format(time) + ' seconds'}
            type="range" min={0} max={durationS} step="any" value={time}
            onChange={event => cue(Number(event.target.value))}
          />
        </div>
        <div className="timeline-cues">
          <button onClick={() => cue(0)}><Plane /><span><strong>Release</strong><small>0.00 s</small></span></button>
          {deployment && <button onClick={() => cue(deployment.timeS)}><Layers /><span><strong>Deployment</strong><small>{format(deployment.timeS)} s</small></span></button>}
          {gustStart && <button onClick={() => cue(gustStart.timeS)}><Wind /><span><strong>Wind gust</strong><small>{format(gustStart.timeS)}–{format(gustStop)} s</small></span></button>}
          <button onClick={() => cue(durationS)}><LocateFixed /><span><strong>Ground contact</strong><small>{format(durationS)} s</small></span></button>
        </div>
      </section>
      <p className="model-footer">Forward Euler <span>·</span> Δt {scenario.timeStepS} s <span>·</span> Illustrative flight path</p>
    </>
  )
}
