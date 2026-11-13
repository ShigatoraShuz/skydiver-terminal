import aircraft from '../../assets/terminal-visuals/aerovell-aircraft.webp'
import crew from '../../assets/terminal-visuals/aerovell-crew.webp'
import landing from '../../assets/terminal-visuals/alpine-landing.webp'
import airfield from '../../assets/terminal-visuals/blue-hour-airfield.webp'
import valley from '../../assets/terminal-visuals/alpine-drop-zone.png'
import clouds from '../../assets/terminal-visuals/parallax-cloud-bank.png'

export const sceneAssets = { airfield, valley, clouds, aircraft, crew, landing }

export type SceneImages = Record<keyof typeof sceneAssets, HTMLImageElement>

let loaded: Promise<SceneImages> | undefined
export function loadSceneImages() {
  loaded ??= Promise.all(Object.entries(sceneAssets).map(async ([name, url]) => {
    const image = new Image()
    image.src = url
    await image.decode()
    return [name, image] as const
  })).then(entries => Object.fromEntries(entries) as SceneImages).catch((error: unknown) => {
    loaded = undefined
    throw error
  })
  return loaded
}

