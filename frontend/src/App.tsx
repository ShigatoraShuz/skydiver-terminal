import { loadSceneImages, sceneAssets } from './assets'
import { drawWelcome } from './welcomeShot'
import { ArrowDown, ArrowUpRight, RotateCcw } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import type { CompareView } from './Compare'
import { Guide } from './Guide'
import aboutIcon from './icons/about.svg'
import compareIcon from './icons/compare.svg'
import learnIcon from './icons/learn.svg'
import setupIcon from './icons/setup.svg'
import simulateIcon from './icons/simulate.svg'
import hero from '../../assets/terminal-visuals/aerovell-intro.webp'
import mark from '../../assets/terminal-visuals/aerovell-logo-night.webp'
import { calculate, presets, SimulationRequestError, type InputIssue, type Run, type Scenario } from './model'
import { Player } from './Player'
import { Setup } from './Setup'

const Compare = lazy(async () => ({ default: (await import('./Compare')).Compare }))
const Verification = lazy(async () => ({ default: (await import('./Verification')).Verification }))

const nav = [
  { id: 'setup', label: 'Setup', icon: setupIcon },
  { id: 'simulate', label: 'Simulate', icon: simulateIcon },
  { id: 'compare', label: 'Compare', icon: compareIcon },
  { id: 'verification', label: 'Verification', icon: compareIcon },
  { id: 'validation', label: 'Validation', icon: compareIcon },
  { id: 'learn', label: 'Learn', icon: learnIcon },
  { id: 'about', label: 'About', icon: aboutIcon },
] as const
type Page = typeof nav[number]['id']
type Route = Page | CompareView

function isCompareRoute(route: string): route is CompareView {
  return route === 'compare' || route === 'outcomes' || route === 'experiments' || route === 'validation' || route === 'validation-results'
}

function readRoute(): Route {
  const current = window.location.hash.slice(1)
  return isCompareRoute(current) ? current : nav.find(item => item.id === current)?.id ?? 'setup'
}

export function App() {
  const [welcome, setWelcome] = useState<'open' | 'leaving' | 'closed'>(() => window.location.hash ? 'closed' : 'open')
  const [chapter, setChapter] = useState(0)
  const intro = useRef<HTMLElement>(null)
  const shot = useRef<HTMLCanvasElement>(null)
  const [route, setRoute] = useState(readRoute)
  const [hasCompared, setHasCompared] = useState(() => isCompareRoute(route))
  const [runs, setRuns] = useState<Run[]>([])
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState<InputIssue | null>(null)
  const nextId = useRef(1)
  const pending = useRef<AbortController | null>(null)
  const compareView = isCompareRoute(route) ? route : 'compare'
  const page = isCompareRoute(route) ? 'compare' : route
  const active = runs[runs.length - 1]
  const inFlight = page === 'setup' || page === 'simulate'
  const navigate = useCallback((target: Route) => {
    if (window.location.hash !== '#' + target) window.location.hash = target
    setRoute(target)
  }, [])
  useEffect(() => {
    const sync = () => setRoute(readRoute())
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])
  useEffect(() => {
    window.scrollTo(0, 0)
    if (isCompareRoute(route)) setHasCompared(true)
  }, [route])

  const run = useCallback(async (scenario: Scenario, title: string, play: boolean) => {
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    setError(null)
    try {
      const result = await calculate(scenario, controller.signal)
      if (controller.signal.aborted) return
      const id = nextId.current++
      setRuns(previous => [...previous, { id, scenario, title, result }])
      if (play) navigate('simulate')
    } catch (failure) {
      if (controller.signal.aborted) return
      setError(failure instanceof SimulationRequestError ? failure.issue : {
        field: '', code: 'network_error', message: 'The simulation server is unavailable. Check the backend and try again.',
      })
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }, [navigate])

  useEffect(() => {
    void run(presets[0].scenario, presets[0].title, false)
    return () => pending.current?.abort()
  }, [run])

  useEffect(() => {
    const node = intro.current
    const canvas = shot.current
    if (!node || !canvas || welcome !== 'open') return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    let mounted = true
    let frame = 0
    let dispose: (() => void) | undefined
    void loadSceneImages().then(images => {
      if (!mounted) return
      const render = () => {
        const p = node.scrollTop / Math.max(1, node.scrollHeight - node.clientHeight)
        drawWelcome(canvas, images, reduced.matches ? (p >= .98 ? 1 : p >= .43 ? .54 : p >= .13 ? .25 : 0) : p)
        canvas.dataset.ready = 'true'
      }
      const request = () => {
        cancelAnimationFrame(frame)
        frame = requestAnimationFrame(render)
      }
      const resize = new ResizeObserver(request)
      resize.observe(canvas)
      node.addEventListener('scroll', request, { passive: true })
      reduced.addEventListener('change', request)
      dispose = () => {
        resize.disconnect()
        node.removeEventListener('scroll', request)
        reduced.removeEventListener('change', request)
      }
      render()
    }).catch(() => { /* Keep the cover image visible when artwork fails to load. */ })
    return () => {
      mounted = false
      cancelAnimationFrame(frame)
      dispose?.()
    }
  }, [welcome])

  function finishWelcome() {
    setWelcome('closed')
    document.getElementById('main-content')?.focus()
  }

  function enter() {
    if (welcome !== 'open') return
    navigate('setup')
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) finishWelcome()
    else setWelcome('leaving')
  }

  const setupPanel = <Setup busy={busy} issue={error} onClear={() => setError(null)} onRun={(scenario, title) => void run(scenario, title, true)} onLearn={() => navigate('learn')} />

  return (
    <>
    {welcome !== 'closed' && <section
      ref={intro}
      className={'welcome ' + welcome}
      aria-label="AEROVELL introduction"
      tabIndex={0}
      onScroll={event => {
        const node = event.currentTarget
        const progress = Math.min(1, node.scrollTop / Math.max(1, node.scrollHeight - node.clientHeight))
        node.style.setProperty('--progress', String(progress))
        setChapter(progress >= .98 ? 3 : progress >= .43 ? 2 : progress >= .13 ? 1 : 0)
      }}
      onAnimationEnd={event => {
        if (event.target === event.currentTarget && welcome === 'leaving') finishWelcome()
      }}
    >
      <div className="welcome-track">
        <div className="welcome-frame">
          <div className="welcome-visual" aria-hidden="true">
            <img className="welcome-image" src={hero} alt="" fetchPriority="high" />
            <canvas ref={shot} className="welcome-shot" />
          </div>
          <div className="welcome-brand"><img src={mark} alt="AEROVELL" /></div>
          <div className="welcome-copy" key={chapter}>
            <p className="welcome-kicker">{['Above the Alps', 'Aircraft exit', 'Through the clouds', 'Alpine airfield'][chapter]}</p>
            {chapter === 0 ? <h1>AEROVELL<span>.</span></h1> :
              <h2>{['', 'At the open door.', 'Into the descent.', 'The runway awaits.'][chapter]}</h2>}
            <p>{['From aircraft exit to ground contact.', 'Watch the skydiver clear the sill.', 'Follow the skydiver through the cloud layer.', 'Choose a scenario and take off.'][chapter]}</p>
            {chapter === 3 && <button className="welcome-enter" onClick={enter} aria-disabled={welcome === 'leaving'}>Enter experience <ArrowUpRight size={19} /></button>}
          </div>
          {chapter < 3 && <button className="welcome-scroll" onClick={() => {
            const node = intro.current
            if (!node) return
            node.scrollTo({
              top: (node.scrollHeight - node.clientHeight) * ([.245, .55, 1][chapter] ?? 1),
              behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
            })
          }}><ArrowDown size={18} /> Scroll to explore</button>}
          <div className="welcome-progress" aria-hidden="true"><span /></div>
        </div>
      </div>
      {welcome === 'leaving' && <div className="welcome-clouds" aria-hidden="true">
        <img src={sceneAssets.clouds} alt="" />
        <img src={sceneAssets.clouds} alt="" />
      </div>}
    </section>}
    <div className={welcome === 'leaving' ? 'app-shell arrival' : 'app-shell'} inert={welcome !== 'closed'}>
      <a href="#main-content" className="skip-link" onClick={event => {
        event.preventDefault()
        document.getElementById('main-content')?.focus()
      }}>Skip to content</a>
      <header className="topbar">
        <a className="brand" href="#simulate" onClick={() => navigate('simulate')}>
          <img className="brand-logo" src={mark} alt="AEROVELL" />
        </a>
        <nav aria-label="Main navigation">
          {nav.map(item => <a key={item.id} href={'#' + item.id} aria-current={(item.id === route || (item.id === page && route !== 'validation')) ? 'page' : undefined} onClick={() => navigate(item.id)}>
            <span className="nav-icon" style={{ maskImage: 'url("' + item.icon + '")' }} aria-hidden="true" />
            {item.label}
          </a>)}
        </nav>
      </header>
      <main className="workspace" id="main-content" tabIndex={-1}>
        <div className={inFlight && active ? 'flight-page' : 'page-content'}>
          <div hidden={!inFlight}>
            {active ? <Player run={active} visible={inFlight} preparing={page === 'setup'} setupPanel={setupPanel} onEdit={() => navigate('setup')} onCompare={() => navigate('outcomes')} /> : <>
              <div className="page-heading"><div><h1>Descent simulator</h1><p>Follow the skydiver from the aircraft to ground contact.</p></div></div>
              <section className="glass-card empty-state" role={error ? 'alert' : 'status'}>
                <h2>{error ? 'The descent could not load' : 'Preparing the classroom reference'}</h2>
                <p>{error?.message ?? 'Calculating the trajectory and playback events.'}</p>
                {error && <button className="button primary" onClick={() => void run(presets[0].scenario, presets[0].title, false)}><RotateCcw size={16} />Retry</button>}
              </section>
            </>}
          </div>
          {(page === 'compare' || hasCompared) && <div hidden={page !== 'compare'}>
            <Suspense fallback={<p className="glass-card empty-state" role="status">Loading comparison…</p>}>
              <Compare runs={runs} view={compareView} onView={navigate} visible={page === 'compare'} onSetup={() => navigate('setup')}
                onSimulate={recording => {
                  pending.current?.abort()
                  setBusy(false)
                  setError(null)
                  const id = nextId.current++
                  setRuns(previous => [...previous, { ...recording, id }])
                  navigate('simulate')
                }} />
            </Suspense>
          </div>}
          {page === 'verification' && <Suspense fallback={<p role="status">Loading verification…</p>}><Verification /></Suspense>}
          {(page === 'learn' || page === 'about') && <Guide about={page === 'about'} onSetup={() => navigate('setup')} onSimulate={() => navigate('simulate')} />}
        </div>
      </main>
    </div>
    </>
  )
}

