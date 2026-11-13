import { ChevronRight, GraduationCap, RotateCcw } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { sceneAssets } from './assets'
import type { CompareView } from './Compare'
import { Guide } from './Guide'
import aboutIcon from './icons/about.svg'
import compareIcon from './icons/compare.svg'
import learnIcon from './icons/learn.svg'
import setupIcon from './icons/setup.svg'
import simulateIcon from './icons/simulate.svg'
import mark from './icons/terminal-mark.svg'
import { calculate, presets, SimulationRequestError, type InputIssue, type Run, type Scenario } from './model'
import { Player } from './Player'
import { Setup } from './Setup'

const Compare = lazy(async () => ({ default: (await import('./Compare')).Compare }))

const nav = [
  { id: 'simulate', label: 'Simulate', icon: simulateIcon },
  { id: 'setup', label: 'Setup', icon: setupIcon },
  { id: 'compare', label: 'Compare', icon: compareIcon },
  { id: 'learn', label: 'Learn', icon: learnIcon },
  { id: 'about', label: 'About', icon: aboutIcon },
] as const
type Page = typeof nav[number]['id']
type Route = Page | CompareView

function isCompareRoute(route: string): route is CompareView {
  return route === 'compare' || route === 'outcomes' || route === 'experiments'
}

function readRoute(): Route {
  const current = window.location.hash.slice(1)
  return isCompareRoute(current) ? current : nav.find(item => item.id === current)?.id ?? 'simulate'
}

export function App() {
  const [route, setRoute] = useState(readRoute)
  const [hasCompared, setHasCompared] = useState(() => isCompareRoute(route))
  const [runs, setRuns] = useState<Run[]>([])
  const [autoplay, setAutoplay] = useState(false)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState<InputIssue | null>(null)
  const nextId = useRef(1)
  const pending = useRef<AbortController | null>(null)
  const compareView = isCompareRoute(route) ? route : 'compare'
  const page = isCompareRoute(route) ? 'compare' : route
  const active = runs[runs.length - 1]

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
      setAutoplay(play)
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

  return (
    <div className="app-shell" style={{ '--scenery-image': 'url("' + sceneAssets.valley + '")' } as CSSProperties}>
      <a href="#main-content" className="skip-link" onClick={event => {
        event.preventDefault()
        document.getElementById('main-content')?.focus()
      }}>Skip to content</a>
      <aside className="sidebar">
        <a className="brand" href="#simulate" onClick={() => navigate('simulate')}>
          <span className="brand-mark"><img src={mark} alt="" /></span><span>Terminal</span>
        </a>
        <nav aria-label="Main navigation">
          {nav.map(item => <a key={item.id} href={'#' + item.id} aria-current={item.id === page ? 'page' : undefined} onClick={() => navigate(item.id)}>
            <span className="nav-icon" style={{ maskImage: 'url("' + item.icon + '")' }} aria-hidden="true" />
            {item.label}
          </a>)}
        </nav>
        <div className="sidebar-footer"><GraduationCap size={17} />Educational simulator</div>
      </aside>
      <main className="workspace" id="main-content" tabIndex={-1}>
        <header className="topbar">
          <div className="breadcrumb"><span>Descent lab</span><ChevronRight size={15} /><strong>{nav.find(item => item.id === page)?.label}</strong></div>
          <span className="demo-chip">Classroom demo</span>
        </header>
        <div className="page-content">
          <div hidden={page !== 'simulate'}>
            {active ? <Player key={active.id} run={active} autoplay={autoplay} visible={page === 'simulate'} onEdit={() => navigate('setup')} onCompare={() => navigate('outcomes')} /> : <>
              <div className="page-heading"><div><h1>Descent simulator</h1><p>Follow the skydiver from the aircraft to ground contact.</p></div></div>
              <section className="glass-card empty-state" role={error ? 'alert' : 'status'}>
                <h2>{error ? 'The descent could not load' : 'Preparing the classroom reference'}</h2>
                <p>{error?.message ?? 'Calculating the trajectory and playback events.'}</p>
                {error && <button className="button primary" onClick={() => void run(presets[0].scenario, presets[0].title, false)}><RotateCcw size={16} />Retry</button>}
              </section>
            </>}
          </div>
          <div hidden={page !== 'setup'}>
            <Setup busy={busy} issue={error} onClear={() => setError(null)} onRun={(scenario, title) => void run(scenario, title, true)} onLearn={() => navigate('learn')} />
          </div>
          {(page === 'compare' || hasCompared) && <div hidden={page !== 'compare'}>
            <Suspense fallback={<p className="glass-card empty-state" role="status">Loading comparison…</p>}>
              <Compare runs={runs} view={compareView} onView={navigate} visible={page === 'compare'} onSetup={() => navigate('setup')} />
            </Suspense>
          </div>}
          {(page === 'learn' || page === 'about') && <Guide about={page === 'about'} onSetup={() => navigate('setup')} onSimulate={() => navigate('simulate')} />}
        </div>
      </main>
    </div>
  )
}

