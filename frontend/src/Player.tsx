import { Gauge, Layers, LocateFixed, Mountain, Pause, Plane, Play, RotateCcw, Wind, ArrowDown, BarChart3, Pencil } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { loadSceneImages, type SceneImages } from './assets'
import { clamp, createTrace, distance, format, interpolate, type Run, type Sample, type SimulationEvent } from './model'
import { createScene, sceneHeight, sceneWidth } from './scene'

interface PlayerProps {
  run: Run
  visible: boolean
  preparing: boolean
  setupPanel: ReactNode
  onEdit: () => void
  onCompare: () => void
}

function Metric({ icon, label, value, unit }: { icon: ReactNode; label: string; value: string; unit?: string }) {
  return (
    <div className="metric">
      <dt>{icon}{label}</dt>
      <dd><strong>{value}</strong>{unit && <span>{unit}</span>}</dd>
    </div>
  )
}

function playbackStatus(state: Sample, duration: number, deployment: SimulationEvent | undefined, hard: boolean, inflationDuration: number) {
  if (state.timeS === 0) return { phase: 'Ready', status: 'At release', tone: 'teal' }
  if (state.timeS >= duration) return {
    phase: hard ? 'Hard ground contact' : 'Ground contact',
    status: hard ? 'Possible injury' : Math.abs(state.sideDriftM) > 0.1 ? 'Wind drift' : 'Run complete',
    tone: hard ? 'warm' : 'blue',
  }
  if (state.crosswindMps || state.verticalWindMps) return { phase: 'Gust active', status: 'Wind changes the descent', tone: 'teal' }
  if (state.phase === 'CANOPY' && deployment) {
    const age = state.timeS - deployment.timeS
    const opening = age < inflationDuration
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

const overview = { zoom: 1, x: sceneWidth * .50, y: sceneHeight * .43 }
const ease = (value: number) => value * value * (3 - 2 * value)

export function Player({ run, visible, preparing, setupPanel, onEdit, onCompare }: PlayerProps) {
  const { result, scenario } = run
  const { durationS, illustrativeHardContact } = result.summary
  const trace = useMemo(() => createTrace(result), [result])
  const paintScene = useMemo(() => createScene(run, trace), [run, trace])
  const canvas = useRef<HTMLCanvasElement>(null)
  const clock = useRef(0)
  const cameraTime = useRef<number | null>(null)
  const [images, setImages] = useState<SceneImages | null>(null)
  const [assetError, setAssetError] = useState(false)
  const [time, setTime] = useState(0)
  const [rate, setRate] = useState(10)
  const [playing, setPlaying] = useState(false)
  const [launching, setLaunching] = useState(false)
  const [focused, setFocused] = useState<number | null>(null)
  const reducedMotion = useRef(window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const previousRun = useRef(run.id)
  const launch = useRef(preparing ? 0 : 1)
  const camera = useRef(overview)
  const highlight = useRef<number | null>(null)
  const cameraFrame = useRef(0)
  const cinematic = preparing || launching
  const state = trace.sampleAt(time)
  const deployment = result.events.find(event => event.kind === 'DEPLOYMENT')
  const gustStart = result.events.find(event => event.kind === 'GUST_START')
  const gustEnd = result.events.find(event => event.kind === 'GUST_END')
  const landed = time >= durationS
  const display = playbackStatus(state, durationS, deployment, illustrativeHardContact, run.scenario.canopy?.inflationDurationS ?? 0)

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
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75)
    const width = Math.max(1, Math.round(node.clientWidth * dpr))
    const height = Math.max(1, Math.round(node.clientHeight * dpr))
    if (node.width !== width || node.height !== height) {
      node.width = width
      node.height = height
    }
    const ctx = node.getContext('2d')
    if (!ctx) return
    const { clientWidth, clientHeight } = node
    const reserved = clientWidth >= 960 ? interpolate(Math.min(510, clientWidth * .47), 0, launch.current) : 0
    const inset = clientWidth <= 640 ? 9 : 28
    const top = clientWidth <= 640 ? 78 : 110
    const viewWidth = clientWidth - reserved - inset * 2
    const dock = clientWidth >= 960 ? 220 * launch.current : 0
    const viewHeight = clientHeight - top - dock - 10
    const scale = Math.min(viewWidth / sceneWidth, viewHeight / sceneHeight)
    const x = inset + (viewWidth - sceneWidth * scale) / 2
    const y = top + (viewHeight - sceneHeight * scale) / 2

    ctx.setTransform(scale * dpr, 0, 0, scale * dpr, x * dpr, y * dpr)
    paintScene(ctx, images, cameraTime.current ?? clock.current, {
      x: -x / scale, y: -y / scale, width: clientWidth / scale, height: clientHeight / scale,
    }, launch.current, camera.current, highlight.current)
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

  const finishLaunch = useCallback(() => {
    launch.current = 1
    setLaunching(false)
    setPlaying(!reducedMotion.current)
    draw()
  }, [draw])

  useLayoutEffect(() => {
    if (preparing) {
      cancelAnimationFrame(cameraFrame.current)
      launch.current = 0
      cameraTime.current = null
      camera.current = overview
      highlight.current = null
      setFocused(null)
      setLaunching(false)
      setPlaying(false)
      draw()
      return
    }
    if (previousRun.current !== run.id) {
      previousRun.current = run.id
      clock.current = 0
      setTime(0)
      setRate(10)
      launch.current = reducedMotion.current ? 1 : 0
      setLaunching(!reducedMotion.current)
      draw()
    } else if (!launching) {
      launch.current = 1
      draw()
    }
  }, [draw, launching, preparing, run.id])

  useEffect(() => {
    if (!launching || !visible || (!images && !assetError)) return
    if (assetError) { finishLaunch(); return }
    const start = performance.now() - launch.current * 7200
    let frame = 0
    const tick = (now: number) => {
      launch.current = clamp((now - start) / 7200)
      draw()
      if (launch.current < 1) frame = requestAnimationFrame(tick)
      else finishLaunch()
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [assetError, draw, finishLaunch, images, launching, visible])

  useEffect(() => () => cancelAnimationFrame(cameraFrame.current), [])

  useEffect(() => {
    if (!playing || cinematic || !visible || (!images && !assetError)) return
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
  }, [assetError, cinematic, draw, durationS, images, playing, rate, visible])

  const seek = (next: number) => {
    clock.current = clamp(next, 0, durationS)
    setTime(clock.current)
    draw()
  }
  const frameEvent = (time: number | null, previousTime = clock.current) => {
    cancelAnimationFrame(cameraFrame.current)
    setFocused(time)
    highlight.current = time
    const from = camera.current
    const fromTime = cameraTime.current ?? previousTime
    cameraTime.current = null
    const point = time === null ? null : paintScene.pointAt(time)
    const to = point ? { zoom: 1.65, x: point.x, y: point.y } : overview
    if (reducedMotion.current) {
      camera.current = to
      draw()
      return
    }
    const start = performance.now()
    const tick = (now: number) => {
      const progress = ease(clamp((now - start) / 850))
      if (time !== null) cameraTime.current = progress < 1 ? interpolate(fromTime, time, progress) : null
      camera.current = {
        zoom: interpolate(from.zoom, to.zoom, progress),
        x: interpolate(from.x, to.x, progress),
        y: interpolate(from.y, to.y, progress),
      }
      draw()
      if (progress < 1) cameraFrame.current = requestAnimationFrame(tick)
    }
    cameraFrame.current = requestAnimationFrame(tick)
  }

  const toggle = () => {
    if (playing) {
      setPlaying(false)
      setTime(clock.current)
    } else {
      if (clock.current >= durationS) seek(0)
      frameEvent(null)
      setPlaying(true)
    }
  }
  const reset = () => {
    setPlaying(false)
    frameEvent(null)
    seek(0)
  }

  const percent = (t: number) => 100 * t / durationS
  const cue = (t: number, zoom = false) => {
    setPlaying(false)
    if (zoom) {
      const previousTime = clock.current
      clock.current = clamp(t, 0, durationS)
      setTime(clock.current)
      frameEvent(t, previousTime)
    } else {
      if (focused !== null) frameEvent(null)
      seek(t)
    }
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
      <div className={'flight-deck' + (cinematic ? ' preflight' : ' in-flight')}>
        <section className="flight-stage" aria-labelledby="scene-title">
          <canvas ref={canvas} className="scene-canvas" role="img" aria-label={preparing ? 'Aircraft waiting on the runway' : launching ? 'Aircraft taking off and climbing' : 'Animated descent scene. ' + display.phase} data-ready={images ? 'true' : 'false'} />
          {!images && <p className="scene-placeholder" role={assetError ? 'alert' : 'status'}>{assetError ? 'The scene artwork could not load. Telemetry and playback are available.' : 'Loading simulation artwork…'}</p>}
          <div className="flight-heading">
            <span className="flight-context">{preparing ? 'Alpine airfield' : launching ? 'Departure' : display.phase}</span>
            <h1 id="scene-title">{preparing ? 'Departure' : launching ? 'Climb to altitude' : 'Descent simulator'}</h1>
            <p>{preparing ? 'Configure your jump before takeoff' : run.title}</p>
            {focused !== null && <span className="event-caption">
              {focused === 0 ? 'Release' : focused === durationS ? 'Ground contact' : focused === deployment?.timeS ? 'Deployment' : 'Wind gust'}
              {' · ' + distance(state.altitudeM) + ' m'}
            </span>}
            {launching && <button className="button secondary compact skip-takeoff" onClick={finishLaunch}>Skip to descent</button>}
          </div>
        </section>
        <div className={'preflight-panel' + (launching ? ' departing' : '')} hidden={!cinematic} inert={launching}>{setupPanel}</div>
        <div className="flight-console" hidden={cinematic}>
          <section className="glass-card telemetry" aria-labelledby="telemetry-title">
            <div className="telemetry-heading">
              <h2 id="telemetry-title">Flight telemetry</h2>
              <span className="number" data-testid="elapsed">{format(time)} s</span>
            </div>
            <span className={'phase-pill ' + display.tone} data-testid="phase"><span />{display.phase}</span>
            <dl className="metrics">
              <Metric icon={<Mountain />} label="Altitude" value={distance(state.altitudeM)} unit="m" />
              <Metric icon={<ArrowDown />} label={landed ? 'Contact speed' : 'Downward velocity'} value={format(landed ? result.summary.contactSpeedMps : state.velocityMps)} unit="m/s" />
              <Metric icon={<Gauge />} label={landed ? 'Pre-contact accel.' : 'Acceleration'} value={format(state.accelerationMps2)} unit="m/s²" />

            </dl>
            <p className="telemetry-note"><strong>{display.status}</strong>{detail}</p>
            {scenario.windGust && (
              <dl className="wind-metrics">
                <div><dt>Crosswind</dt><dd>{direction(state.crosswindMps, '→', '←')}</dd></div>
                <div><dt>Vertical air</dt><dd>{direction(state.verticalWindMps, '↓', '↑')}</dd></div>
                <div><dt>Side drift</dt><dd data-testid="side-drift">{distance(state.sideDriftM)} m</dd></div>
              </dl>
            )}
            {landed && <button className="button secondary compact" onClick={onCompare}><BarChart3 size={16} />Compare scenario outcomes</button>}
          </section>
          <section className="timeline" aria-label="Playback timeline">
            <div className="timeline-heading">
              <div className="play-controls">
                <button className="button primary" onClick={toggle}>
                  {playing ? <Pause size={18} /> : <Play size={18} />}
                  {playing ? 'Pause' : landed ? 'Replay descent' : time > 0 ? 'Resume' : 'Play preview'}
                </button>
                <button className="button secondary icon-button" onClick={reset} disabled={time === 0 && !playing && focused === null} aria-label="Reset playback"><RotateCcw size={18} /></button>
                {focused !== null && <button className="button secondary" onClick={() => frameEvent(null)}>Wide view</button>}
                <button className="button secondary edit-scenario" onClick={onEdit}><Pencil size={15} />Edit scenario</button>
              </div>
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
              <button aria-pressed={focused === 0} onClick={() => cue(0, true)}><Plane /><span><strong>Release</strong><small>0.00 s</small></span></button>
              {deployment && <button aria-pressed={focused === deployment.timeS} onClick={() => cue(deployment.timeS, true)}><Layers /><span><strong>Deployment</strong><small>{format(deployment.timeS)} s</small></span></button>}
              {gustStart && <button aria-pressed={focused === gustStart.timeS} onClick={() => cue(gustStart.timeS, true)}><Wind /><span><strong>Wind gust</strong><small>{format(gustStart.timeS)}–{format(gustStop)} s</small></span></button>}
              <button aria-pressed={focused === durationS} onClick={() => cue(durationS, true)}><LocateFixed /><span><strong>Ground contact</strong><small>{format(durationS)} s</small></span></button>
            </div>
          </section>
        </div>
        <p className="model-footer">Forward Euler <span>·</span> Δt {scenario.timeStepS} s <span>·</span> Illustrative flight path
          {run.telemetrySource && <><br />Modeled from {run.telemetrySource}. Animation shows the solver trajectory, not GPS playback.</>}
          {scenario.environment.densityModel === 'us-standard-1976' && <><br />U.S. Standard Atmosphere 1976 · density varies with altitude · terminal-speed summaries use ground-level density</>}
          {result.weatherSource && <><br /><a href={result.weatherSource.sourceUrl} target="_blank" rel="noreferrer">{result.weatherSource.dataset} · {result.weatherSource.station.name} · {result.weatherSource.observedAt}</a><br />{result.weatherSource.approximation}</>}
        </p>
      </div>
    </>
  )
}
