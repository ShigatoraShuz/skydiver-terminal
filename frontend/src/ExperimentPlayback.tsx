import { useEffect, useMemo, useRef, useState } from 'react'
import { loadSceneImages, type SceneImages } from './assets'
import { createTrace, format, type Run } from './model'
import { createScene, sceneHeight, sceneWidth } from './scene'

function TrialAnimation({ run, time, images }: { run: Run; time: number; images: SceneImages | null }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const trace = useMemo(() => createTrace(run.result), [run])
  const paint = useMemo(() => createScene(run, trace), [run, trace])
  const trialTime = Math.min(time, run.result.summary.durationS)
  const state = trace.sampleAt(trialTime)
  useEffect(() => {
    const node = canvas.current
    if (!node || !images) return
    const ctx = node.getContext('2d')
    if (!ctx) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, sceneWidth, sceneHeight)
    paint(ctx, images, trialTime, { x: 0, y: 0, width: sceneWidth, height: sceneHeight },
      1, { zoom: 1, x: sceneWidth / 2, y: sceneHeight * .43 }, null)
  }, [paint, trialTime, images])
  const landed = time >= run.result.summary.durationS
  return <article className="lab-animation-card">
    <h3>{run.title}</h3>
    <canvas ref={canvas} width={sceneWidth} height={sceneHeight} aria-label={'Animated descent: ' + run.title} data-ready={Boolean(images)} data-time={trialTime} />
    <p>{landed ? 'Ground contact' : state.phase === 'CANOPY' ? 'Canopy descent' : 'Free fall'} · {format(state.altitudeM, 0)} m · {format(state.velocityMps, 1)} m/s</p>
  </article>
}

export function ExperimentPlayback({ runs }: { runs: Run[] }) {
  const [images, setImages] = useState<SceneImages | null>(null)
  const [assetError, setAssetError] = useState(false)
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [rate, setRate] = useState(10)
  const duration = Math.max(...runs.map(run => run.result.summary.durationS))
  useEffect(() => {
    let mounted = true
    loadSceneImages().then(value => { if (mounted) setImages(value) }).catch(() => { if (mounted) setAssetError(true) })
    return () => { mounted = false }
  }, [])
  useEffect(() => {
    if (!playing || !images) return
    let frame = 0
    let previous: number | null = null
    const tick = (now: number) => {
      const delta = previous === null ? 0 : Math.min((now - previous) / 1000, .1)
      previous = now
      setTime(current => Math.min(duration, current + delta * rate))
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, rate, duration, images])
  useEffect(() => { if (time >= duration) setPlaying(false) }, [time, duration])
  return <section className="glass-card lab-playback" aria-labelledby="lab-playback-heading">
    <h2 id="lab-playback-heading">Concurrent descent playback</h2>
    <p>All trials share the same elapsed simulation time. Each stops at its own ground contact.</p>
    {assetError ? <p role="alert">Animation images could not load. Reload to retry; the calculated results remain available below.</p> : <>
      <div className="heading-actions">
        <button className="button secondary" disabled={!images} onClick={() => {
          if (time >= duration) setTime(0)
          setPlaying(current => !current)
        }}>{playing ? 'Pause trials' : time >= duration ? 'Replay trials' : 'Play trials'}</button>
        <button className="button secondary" onClick={() => { setTime(0); setPlaying(false) }}>Reset trials</button>
        <label>Trial playback speed <select value={rate} onChange={event => setRate(Number(event.target.value))}>
          {[1, 5, 10, 30].map(value => <option key={value} value={value}>{value}×</option>)}
        </select></label>
      </div>
      <label className="lab-playback-position">Trial playback position · {format(time, 1)} / {format(duration, 1)} s
        <input type="range" min="0" max={duration} step="any" value={time} onChange={event => { setTime(Number(event.target.value)); setPlaying(false) }} />
      </label>
      {!images && <p role="status">Loading animation…</p>}
      <div className="lab-animation-grid">{runs.map(run => <TrialAnimation key={run.id} run={run} time={time} images={images} />)}</div>
    </>}
  </section>
}
