import type { SceneImages } from './assets'
import { clamp, interpolate } from './model'
import { sprite } from './scene'

function ease(start: number, end: number, progress: number) {
  const t = clamp((progress - start) / (end - start))
  return t * t * (3 - 2 * t)
}

export function drawWelcome(canvas: HTMLCanvasElement, images: SceneImages, progress: number) {
  const width = canvas.clientWidth
  const height = canvas.clientHeight
  if (!width || !height) return
  const ratio = Math.min(window.devicePixelRatio || 1, 1.75)
  const pixelWidth = Math.round(width * ratio)
  const pixelHeight = Math.round(height * ratio)
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth
    canvas.height = pixelHeight
  }
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  const p = clamp(progress)
  const push = ease(.025, .235, p)
  const release = ease(.225, .405, p)
  const chase = ease(.35, .57, p)
  const dive = ease(.36, .72, p)
  const approach = ease(.63, .96, p)
  const runway = ease(.70, .92, p)
  const focusX = width * (width < 640 ? .62 : .72)
  const unit = Math.min(width, height * 1.45)

  function plate(image: HTMLImageElement, zoom: number, panX: number, panY: number, opacity = 1) {
    const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight) * zoom
    const w = image.naturalWidth * scale
    const h = image.naturalHeight * scale
    ctx!.globalAlpha = opacity
    ctx!.drawImage(image, (width - w) * panX, (height - h) * panY, w, h)
    ctx!.globalAlpha = 1
  }

  plate(images.valley, 1.16 + push * .11 + dive * .52, .63 - dive * .17, .20 + dive * .71)
  ctx.fillStyle = '#07132165'
  ctx.fillRect(0, 0, width, height)
  if (runway > 0) plate(images.airfield, 1.35 - approach * .20, .63, .56, runway)

  // The door and sill are anchored to the same image coordinates as the aircraft.
  const planeWidth = unit * (.66 + .86 * push - .27 * chase)
  const doorX = interpolate(focusX, width * (width < 640 ? .57 : .65), push) + chase * width * .55
  const doorY = height * (.51 - .035 * push - .86 * chase)
  const planeX = doorX + planeWidth * .056
  const planeY = doorY - planeWidth * .025
  sprite(ctx, images, 'plane', planeX, planeY, planeWidth, .5, 1 - ease(.48, .60, p))

  const diverX = interpolate(doorX, width * (width < 640 ? .61 : .70), ease(.34, .48, p))
  const stepY = doorY + planeWidth * (.003 + .18 * release)
  const diverY = interpolate(stepY, height * (.51 + .27 * approach), ease(.35, .49, p))
  const exitSize = planeWidth * (.074 + .023 * release)
  const diverWidth = interpolate(exitSize, unit * (.26 + .10 * dive), ease(.36, .54, p))
  const spread = ease(.38, .51, p)
  const canopy = ease(.57, .76, p)
  const settle = ease(.81, .94, p)
  const atDoor = ease(.14, .225, p)
  const clear = ease(.235, .32, p)
  if (atDoor > 0 && clear < 1) {
    ctx.save()
    ctx.beginPath()
    ctx.moveTo(doorX - planeWidth * .047, doorY - planeWidth * .057)
    ctx.lineTo(doorX + planeWidth * .047, doorY - planeWidth * .069)
    ctx.lineTo(doorX + planeWidth * .048, doorY + planeWidth * .063)
    ctx.lineTo(doorX - planeWidth * .047, doorY + planeWidth * .078)
    ctx.closePath()
    ctx.clip()
    ctx.filter = 'brightness(.66) saturate(.81)'
    sprite(ctx, images, 'tuck', doorX, stepY, exitSize * .79, .49, atDoor * (1 - clear))
    ctx.restore()
  }
  sprite(ctx, images, 'tuck', diverX, diverY, diverWidth * .79, .49, clear * (1 - spread), -.32 * release)
  sprite(ctx, images, 'fall', diverX, diverY, diverWidth, .49, spread * (1 - canopy), interpolate(-.34, .16, dive))
  sprite(ctx, images, 'canopy', diverX, diverY + height * .11, unit * (.21 - .095 * approach), .93, canopy * (1 - settle), .09 * (1 - approach))
  sprite(ctx, images, 'landed', diverX, diverY + height * .11, unit * .046, .98, settle * (1 - ease(.90, .99, p)))

  // Cloud banks sweep across the lens and carry the change in altitude and scenery.
  for (const [start, span, side, size] of [[.36, .26, 1, 1.02], [.48, .30, -1, 1.36], [.62, .33, 1, 1.58]]) {
    const t = clamp((p - start) / span)
    if (t === 0 || t === 1) continue
    const opacity = Math.sin(Math.PI * t)
    const w = width * size
    const x = width * .5 - w / 2 + side * width * (.88 - 1.76 * t)
    const y = height * (.90 - t * 1.29)
    ctx.globalAlpha = opacity * .94
    ctx.drawImage(images.clouds, x, y, w, Math.max(height * .45, w * .36))
  }
  ctx.globalAlpha = 1
  const mist = Math.sin(Math.PI * clamp((p - .64) / .25)) ** 3
  ctx.fillStyle = 'rgba(146, 177, 204, ' + mist * .29 + ')'
  ctx.fillRect(0, 0, width, height)
}
