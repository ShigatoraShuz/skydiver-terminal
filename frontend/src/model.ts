import presetDocument from './data/scenarios.v1.json'

export interface Scenario {
  mode?: 'drag' | 'gravity-only'
  skydiver: { massKg: number; bodyDragAreaM2: number }
  environment: { gravityMps2: number; airDensityKgM3: number; densityModel?: 'constant' | 'us-standard-1976'; groundElevationM?: number }
  initialAltitudeM: number
  initialVelocityMps: number
  timeStepS: number
  canopy: { deployAltitudeM: number; dragAreaM2: number; glideRatio: number; inflationDurationS?: number } | null
  windGust: { startS: number; durationS: number; crosswindMps: number; verticalWindMps: number } | null
  weatherReference?: { observationId: string; levelIndex: number; headingDegrees: number } | null
}

export interface Sample {
  timeS: number
  altitudeM: number
  velocityMps: number
  accelerationMps2: number
  phase: 'FREE_FALL' | 'CANOPY'
  forwardM: number
  sideDriftM: number
  crosswindMps: number
  verticalWindMps: number
  verticalDragN: number
}

export type EventKind = 'DEPLOYMENT' | 'GUST_START' | 'GUST_END' | 'GROUND_CONTACT'

export interface SimulationEvent {
  kind: EventKind
  timeS: number
  altitudeM: number
  velocityMps: number
  accelerationBeforeMps2: number
  accelerationAfterMps2: number | null
  verticalDragBeforeN: number
  verticalDragAfterN: number | null
}

export interface SimulationResult {
  weatherSource?: { dataset: string; observedAt: string; sourceUrl: string; station: { name: string }; approximation: string } | null
  samples: Sample[]
  events: SimulationEvent[]
  summary: {
    durationS: number
    contactSpeedMps: number
    forwardGlideM: number
    sideDriftM: number
    bodyTerminalSpeedMps: number | null
    canopyTerminalSpeedMps: number | null
    deploymentTimeS: number | null
    openingAccelerationMps2: number | null
    fullInflationTimeS: number | null
    peakOpeningDecelerationMps2: number | null
    inflationAltitudeLossM: number | null
    illustrativeHardContact: boolean
  }
}

export interface Run {
  telemetrySource?: string
  id: number
  title: string
  scenario: Scenario
  result: SimulationResult
}

export interface Preset {
  id: string
  title: string
  description: string
  scenario: Scenario
}

export const presets: Preset[] = presetDocument.presets.map(({ overrides, ...preset }) => ({
  ...preset,
  scenario: { ...presetDocument.base, ...overrides } as Scenario,
}))

export interface InputIssue {
  field: string
  message: string
  code: string
}

export class SimulationRequestError extends Error {
  constructor(readonly issue: InputIssue) {
    super(issue.message)
  }
}

export async function calculate(scenario: Scenario, signal: AbortSignal): Promise<SimulationResult> {
  const response = await fetch('/api/simulations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(scenario),
    signal,
  })
  if (!response.ok) {
    const details = response.status === 422 ? await response.json() : null
    throw new SimulationRequestError(details?.error ?? {
      field: '',
      message: 'The simulation server could not complete this run. Try again.',
      code: 'request_failed',
    })
  }
  return response.json()
}

export const interpolate = (from: number, to: number, fraction: number) => from + (to - from) * fraction
export const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value))

export function createTrace(result: SimulationResult) {
  const boundaries = new Map(result.events.filter(event => event.accelerationAfterMps2 !== null).map(event => [event.timeS, event]))
  const sampleAt = (timeS: number): Sample => {
    const { samples } = result
    if (timeS <= 0) return samples[0]
    if (timeS >= result.summary.durationS) return samples[samples.length - 1]
    let low = 0
    let high = samples.length - 1
    while (high - low > 1) {
      const middle = (low + high) >>> 1
      if (samples[middle].timeS <= timeS) low = middle
      else high = middle
    }
    const a = samples[low]
    const b = samples[high]
    if (timeS === a.timeS) return a
    const progress = (timeS - a.timeS) / (b.timeS - a.timeS)
    const boundary = boundaries.get(b.timeS)
    return {
      ...a,
      timeS,
      altitudeM: interpolate(a.altitudeM, b.altitudeM, progress),
      velocityMps: interpolate(a.velocityMps, b.velocityMps, progress),
      accelerationMps2: interpolate(a.accelerationMps2, boundary?.accelerationBeforeMps2 ?? b.accelerationMps2, progress),
      verticalDragN: interpolate(a.verticalDragN, boundary?.verticalDragBeforeN ?? b.verticalDragN, progress),
      forwardM: interpolate(a.forwardM, b.forwardM, progress),
      sideDriftM: interpolate(a.sideDriftM, b.sideDriftM, progress),
    }
  }
  return { sampleAt, boundaries }
}

export function format(value: number | null, digits = 2) {
  if (value === null) return 'N/A'
  const clean = Math.abs(value) < 0.5 * 10 ** -digits ? 0 : value
  return clean.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

export function distance(value: number) {
  return format(value, Math.abs(value - Math.round(value)) > 0.05 ? 1 : 0)
}

export function outcome(result: SimulationResult) {
  if (result.summary.illustrativeHardContact) return 'Hard contact'
  if (Math.abs(result.summary.sideDriftM) > 0.1) return 'Wind drift'
  return 'Ground contact'
}

