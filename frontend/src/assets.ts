import valley from '../../assets/terminal-visuals/alpine-drop-zone.png'
import clouds from '../../assets/terminal-visuals/parallax-cloud-bank.png'
import skydiver from '../../assets/terminal-visuals/skydiver-sprites.png'
import poses from '../../assets/terminal-visuals/skydiver-motion-poses.png'
import hardContact from '../../assets/terminal-visuals/hard-landing-pose.png'

export const sceneAssets = { valley, clouds, skydiver, poses, hardContact }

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

