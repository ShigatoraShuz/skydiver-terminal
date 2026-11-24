import type { SceneImages } from './assets'
import { clamp, createTrace, interpolate, type Run, type Sample } from './model'

export const sceneWidth = 786
export const sceneHeight = 464

const sprites = {
  plane: ['aircraft', 0, 0, 1939, 803],
  tuck: ['crew', 4, 4, 470, 452],
  fall: ['crew', 478, 4, 994, 202],
  canopy: ['crew', 1002, 4, 1394, 459],
  landed: ['crew', 1402, 4, 1607, 517],
  hard: ['crew', 1615, 4, 2111, 371],
  inflation: ['crew', 2119, 4, 2496, 513],
} as const

export function sprite(
  ctx: CanvasRenderingContext2D, images: SceneImages, name: keyof typeof sprites,
  x: number, y: number, width: number, anchor: number, opacity = 1, angle = 0,
) {
  if (opacity <= 0) return
  const [file, x0, y0, x1, y1] = sprites[name]
  const sourceWidth = x1 - x0
  const sourceHeight = y1 - y0
  const height = width * sourceHeight / sourceWidth
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.globalAlpha *= opacity
  ctx.drawImage(images[file], x0, y0, sourceWidth, sourceHeight, -width / 2, -height * anchor, width, height)
  ctx.restore()
}

function smooth(from: number, to: number, time: number) {
  const p = clamp((time - from) / Math.max(to - from, 0.00001))
  return p * p * (3 - 2 * p)
}

function windStreaks(ctx: CanvasRenderingContext2D, state: Sample) {
  const crosswind = state.crosswindMps
  const vertical = state.verticalWindMps
  if (!crosswind && !vertical) return
  const magnitude = Math.min(24, Math.hypot(crosswind, vertical))
  const direction = Math.atan2(vertical * 1.5, crosswind)
  ctx.save()
  ctx.strokeStyle = 'rgba(210, 255, 252, .42)'
  ctx.lineWidth = 1.5
  ctx.lineCap = 'round'
  for (let i = 0; i < 9; i++) {
    const travel = (state.timeS * magnitude * 5 + i * 173) % 960
    const x = crosswind < 0 ? 850 - travel : travel - 85
    const y = 95 + ((i * 37 + state.timeS * vertical) % 222 + 222) % 222
    const length = 65 + (i % 4) * 24
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(direction)
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(length, 0)
    ctx.lineTo(length - 11, -5)
    ctx.moveTo(length, 0)
    ctx.lineTo(length - 11, 5)
    ctx.stroke()
    ctx.restore()
  }
  ctx.restore()
}

interface SceneBounds { x: number; y: number; width: number; height: number }

function scenery(ctx: CanvasRenderingContext2D, images: SceneImages, altitudeProgress: number, state: Sample, bounds: SceneBounds) {
  const { x, y, width, height } = bounds
  const p = clamp(altitudeProgress)
  const aspect = images.valley.naturalWidth / images.valley.naturalHeight
  const photoWidth = Math.max(width, height * aspect) * interpolate(1, 1.22, p)
  const photoHeight = photoWidth / aspect
  ctx.fillStyle = '#04070f'
  ctx.fillRect(x, y, width, height)
  ctx.save()
  ctx.globalAlpha = 0.89
  ctx.drawImage(images.valley, x + (width - photoWidth) * 0.5, y + (height - photoHeight) * interpolate(0.21, 0.74, p), photoWidth, photoHeight)
  ctx.restore()
  ctx.save()
  ctx.globalAlpha = interpolate(0.22, 0.12, p)
  const farCloudWidth = interpolate(247, 315, p)
  ctx.drawImage(images.clouds, interpolate(581, 312, p) + state.sideDriftM * 0.22, interpolate(27, -22, p), farCloudWidth, farCloudWidth / 3)
  ctx.globalAlpha = 0.09 + 0.16 * Math.sin(Math.PI * p)
  const nearCloudWidth = interpolate(350, 442, p)
  ctx.drawImage(images.clouds, interpolate(627, -332, p) + state.sideDriftM * 0.52, interpolate(260, 53, p), nearCloudWidth, nearCloudWidth / 3)
  ctx.restore()
  const grade = ctx.createLinearGradient(0, y, 0, y + height)
  grade.addColorStop(0, 'rgba(2, 6, 15, .94)')
  grade.addColorStop(0.40, 'rgba(4, 13, 32, .48)')
  grade.addColorStop(0.70, 'rgba(8, 22, 39, .22)')
  grade.addColorStop(1, 'rgba(3, 9, 18, .93)')
  ctx.fillStyle = grade
  ctx.fillRect(x, y, width, height)
  const vignette = ctx.createLinearGradient(x, 0, x + width, 0)
  vignette.addColorStop(0, 'rgba(2, 7, 14, .60)')
  vignette.addColorStop(0.48, 'rgba(3, 12, 25, .04)')
  vignette.addColorStop(1, 'rgba(2, 7, 14, .78)')
  ctx.fillStyle = vignette
  ctx.fillRect(x, y, width, height)
  windStreaks(ctx, state)
}

function landingRing(ctx: CanvasRenderingContext2D, x: number, color: string, dashed = false) {
  ctx.save()
  ctx.strokeStyle = color
  ctx.fillStyle = 'rgba(17, 66, 84, .25)'
  ctx.lineWidth = 2
  if (dashed) ctx.setLineDash([4, 5])
  ctx.beginPath()
  ctx.ellipse(x, 420, 39, 8.5, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.beginPath()
  ctx.ellipse(x, 420, 17, 4, 0, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()
}

export function createScene(run: Run, trace: ReturnType<typeof createTrace>) {
  const { result } = run
  const duration = result.summary.durationS
  const deployment = result.events.find(event => event.kind === 'DEPLOYMENT')
  const freeFallEnd = deployment?.timeS ?? duration
  const highest = result.samples.reduce((maximum, sample) => Math.max(maximum, sample.altitudeM), run.scenario.initialAltitudeM)
  const ascentScale = Math.max(highest, Number.EPSILON)
  const y = (height: number) => 70 + (1 - clamp(height / ascentScale)) * 316
  const lateral = (s: Sample) => 0.18 * s.forwardM + 0.31 * s.sideDriftM
  const maxMotion = result.samples.reduce((max, sample) => Math.max(max, Math.abs(lateral(sample))), 1)
  const horizontalScale = Math.min(1, 222 / maxMotion)
  const freeX = (time: number) => interpolate(238, 420, Math.sqrt(clamp(time / freeFallEnd)))
  const canvasX = (s: Sample) => s.phase === 'CANOPY' ? 420 + horizontalScale * lateral(s) : freeX(s.timeS)
  const ground = result.samples[result.samples.length - 1]
  const actualX = canvasX(ground)
  const calmX = deployment ? 420 + horizontalScale * 0.18 * ground.forwardM : actualX
  const hasDrift = Math.abs(result.summary.sideDriftM) > 0.1
  const hard = result.summary.illustrativeHardContact
  const approachHeight = Math.min(480, highest * .18)
  const approachAt = (altitude: number) => 1 - smooth(0, approachHeight, altitude)
  const path = Array.from({ length: 65 }, (_, index) => {
    const s = trace.sampleAt(duration * index / 64)
    return [canvasX(s), s.altitudeM <= 0 ? 416 : y(s.altitudeM) + 9] as const
  })
  const releaseWindow = Math.min(12, freeFallEnd * 0.65)

  function guides(ctx: CanvasRenderingContext2D) {
    ctx.save()
    ctx.strokeStyle = '#b9d5fa9c'
    ctx.lineWidth = 1.2
    ctx.shadowBlur = 12
    ctx.shadowColor = '#78c8ff'
    ctx.lineCap = 'round'

    ctx.beginPath()
    for (const [i, point] of path.entries()) {
      if (i === 0) ctx.moveTo(...point)
      else ctx.lineTo(...point)
    }
    ctx.stroke()
    ctx.fillStyle = '#e7f2ff'
    for (const time of [0, deployment?.timeS, duration]) {
      if (time === undefined) continue
      const point = pointAt(time)
      ctx.beginPath()
      ctx.arc(point.x, point.y, 2.6, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
    if (hasDrift) landingRing(ctx, calmX, '#e0f7ff', true)
    landingRing(ctx, actualX, hasDrift ? '#97fff4' : '#f7fcff')
    if (hasDrift) {
      ctx.save()
      ctx.font = '500 10px "IBM Plex Mono", monospace'
      ctx.textAlign = 'center'
      ctx.fillStyle = '#f1fbff'
      const close = Math.abs(actualX - calmX) < 78
      ctx.fillText('Calm target', calmX, close ? 447 : 442)
      ctx.fillStyle = '#b6fff8'
      ctx.fillText('Wind landing', actualX, close ? 431 : 442)
      ctx.restore()
    }
  }

  function pointAt(time: number) {
    const state = trace.sampleAt(time)
    return { x: canvasX(state), y: time >= duration ? 416 : y(state.altitudeM) + 9 }
  }

  function paint(ctx: CanvasRenderingContext2D, images: SceneImages, time: number, bounds: SceneBounds,
    takeoff: number, camera: { zoom: number; x: number; y: number }, focused: number | null,
  ) {
    const state = trace.sampleAt(time)
    const roll = smooth(0, .57, takeoff)
    const climb = smooth(.29, .94, takeoff)
    const track = smooth(.04, 1, takeoff)
    const reveal = smooth(.78, 1, takeoff)
    const exit = clamp(time / releaseWindow)
    const planeX = interpolate(341 + 33 * roll, 200, track)
    const planeY = interpolate(343, 68, climb)
    const approach = approachAt(state.altitudeM)
    const airborne = takeoff < 1 ? reveal : 1
    const follow = focused === null ? airborne * (1 - .28 * smooth(.16, .88, exit)) : 0
    const flightHeight = 1 - state.altitudeM / ascentScale
    scenery(ctx, images, flightHeight, state, bounds)

    if (approach > 0) {
      const { x, y, width, height } = bounds
      const meadow = images.landing
      const scale = Math.max(width / meadow.naturalWidth, height / meadow.naturalHeight) * 1.12
      const w = meadow.naturalWidth * scale
      const h = meadow.naturalHeight * scale
      ctx.save()
      ctx.globalAlpha = approach
      ctx.drawImage(meadow, x + (width - w) / 2, y + (height - h) * .5 + (1 - approach) * height * .25, w, h)
      ctx.fillStyle = '#06090f35'
      ctx.fillRect(x, y, width, height)
      ctx.restore()
    }

    if (takeoff < 1) {
      const { x, y, width, height } = bounds
      const ground = images.airfield
      const scale = Math.max(width / ground.naturalWidth, height / ground.naturalHeight) * (1.14 + .45 * roll)
      const photoWidth = ground.naturalWidth * scale
      const photoHeight = ground.naturalHeight * scale
      ctx.save()
      ctx.globalAlpha = 1 - smooth(.39, .96, takeoff)
      ctx.drawImage(ground, x + (width - photoWidth) * (.32 + .62 * roll),
        y + (height - photoHeight) * .52 + climb * height * .30, photoWidth, photoHeight)
      const shade = ctx.createLinearGradient(x, y, x + width, y)
      shade.addColorStop(0, '#06091228')
      shade.addColorStop(.62, '#06091218')
      shade.addColorStop(1, '#050810b0')
      ctx.fillStyle = shade
      ctx.fillRect(x, y, width, height)
      ctx.restore()

      ctx.save()
      ctx.globalAlpha = .55 * (1 - climb)
      ctx.fillStyle = '#05070a'
      ctx.filter = 'blur(9px)'
      ctx.beginPath()
      ctx.ellipse(planeX, planeY + 91, 143, 11, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }

    ctx.save()
    const centerX = sceneWidth * .50
    const centerY = sceneHeight * .43
    const chase = pointAt(time)
    const zoom = camera.zoom + (.24 + .25 * smooth(.12, .72, exit)) * follow + approach * .28
    const targetX = interpolate(interpolate(camera.x, chase.x + interpolate(95, -38, smooth(.03, .85, exit)), follow * .76), actualX, approach)
    const grassLine = bounds.y + bounds.height * .66
    const touchdownFrame = 417 - (grassLine - centerY) / zoom
    const targetY = interpolate(interpolate(camera.y, chase.y + interpolate(80, -31, smooth(.03, .85, exit)), follow * .76), touchdownFrame, approach)
    ctx.translate(centerX - targetX * zoom, centerY - targetY * zoom)
    ctx.scale(zoom, zoom)
    if (time <= 0) {
      sprite(ctx, images, 'plane', planeX, planeY, interpolate(418, 190, track), .5, 1,
        -.12 * Math.sin(Math.PI * climb))
    }
    ctx.globalAlpha = reveal
    ctx.save()
    ctx.globalAlpha *= (focused !== null ? .48 : interpolate(.20, .80, 1 - follow)) * (1 - .94 * approach)
    guides(ctx)
    ctx.restore()
    if (focused !== null) {
      const point = pointAt(focused)
      const segment = Math.min(8, duration * .15)
      ctx.save()
      ctx.strokeStyle = '#56d6ff'
      ctx.fillStyle = '#fff4d5'
      ctx.lineWidth = 2.5
      ctx.lineCap = 'round'
      ctx.shadowColor = '#63dfff'
      ctx.shadowBlur = 15
      ctx.beginPath()
      for (let i = 0; i <= 24; i++) {
        const time = interpolate(Math.max(0, focused - segment), Math.min(duration, focused + segment), i / 24)
        const { x, y } = pointAt(time)
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.stroke()
      ctx.beginPath()
      ctx.ellipse(point.x, point.y, 13, interpolate(13, 3, approach), 0, 0, 2 * Math.PI)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(point.x, point.y, 3, 0, 2 * Math.PI)
      ctx.fill()
      ctx.restore()
    }
    if (time <= 0) {
      sprite(ctx, images, 'tuck', 238, y(state.altitudeM) + 20, 60, .56, reveal)
      ctx.restore()
      return
    }

    const elapsed = state.timeS
    const x = canvasX(state)
    const height = y(state.altitudeM)
    if (elapsed >= duration) {
      ctx.save()
      ctx.fillStyle = '#02040a88'
      ctx.filter = 'blur(3px)'
      ctx.beginPath()
      ctx.ellipse(actualX + 6, 417, 24, 4, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
      sprite(ctx, images, hard ? 'hard' : 'landed', actualX, 417, hard ? 62 : 35, 1)
    } else if (state.phase === 'CANOPY' && deployment) {
      const canopyDuration = duration - deployment.timeS
      const configuredDuration = run.scenario.canopy?.inflationDurationS ?? 0
      const visualDuration = configuredDuration || Math.min(5.5, canopyDuration * 0.65)
      const inflation = smooth(0, visualDuration, elapsed - deployment.timeS)
      const flare = hard ? 0 : smooth(0, Math.min(5.5, canopyDuration * 0.28), elapsed - Math.max(deployment.timeS, duration - 5.5))
      const width = interpolate(84, 151, inflation) - flare * 30
      const opening = smooth(0, Math.min(2, visualDuration, canopyDuration * .35), elapsed - deployment.timeS)
      sprite(ctx, images, 'fall', x, height + 10, 150, .5, 1 - opening)
      const lean = clamp(-state.crosswindMps * 0.012, -0.25, 0.25)
      const feet = interpolate(height + 18, 417, smooth(duration - Math.min(5.5, canopyDuration), duration, elapsed))
      sprite(ctx, images, 'inflation', x, feet, width * 0.85, 1, (1 - inflation) * opening, lean)
      const settling = smooth(.65, 1, approach)
      sprite(ctx, images, 'canopy', x, feet, width, 1, inflation * (1 - settling), lean - flare * .05)
      sprite(ctx, images, hard ? 'hard' : 'landed', x, feet, hard ? 62 : 35, 1, settling)
    } else {
      const tuck = 1 - smooth(0.18, 0.56, exit)
      const fall = 1 - tuck
      sprite(ctx, images, 'plane', interpolate(200, 480, exit), interpolate(68, 42, exit), 190, 0.5, 1 - smooth(0.18, 0.94, exit))
      const width = interpolate(60 / .68, 150, smooth(0, 1, exit))
      sprite(ctx, images, 'tuck', x, height + 20, width * 0.68, 0.56, tuck, -0.12)
      sprite(ctx, images, 'fall', x, height + 10, width, 0.5, fall)
    }
    ctx.restore()
  }

  return Object.assign(paint, { pointAt })
}
