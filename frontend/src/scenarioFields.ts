import type { Scenario } from './model'

interface FieldDefinition {
  label: string
  unit: string
  path: string
  read: (scenario: Scenario) => number | undefined
  withValue: (scenario: Scenario, value: number) => Scenario
}

type DirectKey = 'initialAltitudeM' | 'initialVelocityMps' | 'timeStepS'
type Group = 'skydiver' | 'environment' | 'canopy' | 'windGust'

function direct(key: DirectKey, label: string, unit: string): FieldDefinition {
  return {
    label, unit, path: key,
    read: scenario => scenario[key],
    withValue: (scenario, value) => ({ ...scenario, [key]: value }),
  }
}

function nested<G extends Group, K extends keyof NonNullable<Scenario[G]>>(
  group: G, key: K, label: string, unit: string,
): FieldDefinition {
  return {
    label, unit, path: group + '.' + String(key),
    read: scenario => {
      const section = scenario[group]
      const value: unknown = section && Reflect.get(section, key)
      return typeof value === 'number' ? value : undefined
    },
    withValue: (scenario, value) => {
      const section = scenario[group]
      if (!section) throw new Error(label + ' is unavailable for this scenario.')
      return { ...scenario, [group]: { ...section, [key]: value },
        ...((scenario.weatherReference && (group === 'windGust' || group === 'environment')) ? { weatherReference: null } : {}) }
    },
  }
}

export const scenarioFields = {
  massKg: nested('skydiver', 'massKg', 'Total mass', 'kg'),
  initialAltitudeM: direct('initialAltitudeM', 'Initial altitude', 'm'),
  initialVelocityMps: direct('initialVelocityMps', 'Initial downward velocity', 'm/s'),
  timeStepS: direct('timeStepS', 'Time step', 's'),
  airDensityKgM3: nested('environment', 'airDensityKgM3', 'Air density', 'kg/m³'),
  bodyDragAreaM2: nested('skydiver', 'bodyDragAreaM2', 'Body drag area B₁', 'm²'),
  gravityMps2: nested('environment', 'gravityMps2', 'Gravity', 'm/s²'),
  deployAltitudeM: nested('canopy', 'deployAltitudeM', 'Deployment altitude', 'm'),
  dragAreaM2: nested('canopy', 'dragAreaM2', 'Canopy drag area', 'm²'),
  inflationDurationS: {
    ...nested('canopy', 'inflationDurationS', 'Canopy inflation duration', 's'),
    read: (scenario: Scenario) => scenario.canopy ? scenario.canopy.inflationDurationS ?? 0 : undefined,
  },
  glideRatio: nested('canopy', 'glideRatio', 'Glide ratio', 'm/m'),
  crosswindMps: nested('windGust', 'crosswindMps', 'Crosswind', 'm/s'),
  verticalWindMps: nested('windGust', 'verticalWindMps', 'Vertical air speed', 'm/s'),
  startS: nested('windGust', 'startS', 'Gust start', 's'),
  durationS: nested('windGust', 'durationS', 'Gust duration', 's'),
}

export type ScenarioField = keyof typeof scenarioFields
export const scenarioFieldKeys = Object.keys(scenarioFields) as ScenarioField[]

