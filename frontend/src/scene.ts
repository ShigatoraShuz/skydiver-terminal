import type { SceneImages } from './assets'
import { clamp, createTrace, distance, format, interpolate, type Run, type Sample } from './model'

export const sceneWidth = 786
export const sceneHeight = 464

const sprites = {
  plane: ['skydiver', 40, 78, 705, 386],
  fall: ['skydiver', 816, 100, 1512, 380],
  canopy: ['skydiver', 157, 468, 647, 994],
  landed: ['skydiver', 994, 456, 1285, 990],
  tuck: ['poses', 222, 75, 593, 466],
  roll: ['poses', 840, 83, 1497, 375],
  inflation: ['poses', 187, 556, 571, 1011],
  flare: ['poses', 887, 515, 1404, 1018],
  hard: ['hardContact', 127, 63, 1253, 993],
} as const

function sprite(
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
  ctx.globalAlpha = opacity
  ctx.drawImage(images[file], x0, y0, sourceWidth, sourceHeight, -width / 2, -height * anchor, width, height)
  ctx.restore()
}

function smooth(from: number, to: number, time: number) {
  const p = clamp((time - from) / Math.max(to - from, 0.00001))
  return p * p * (3 - 2 * p)
}

function tag(ctx: CanvasRenderingContext2D, title: string, detail: string, x: number, y: number, width: number) {
  ctx.save()
  ctx.fillStyle = 'rgba(8, 62, 111, .91)'
  ctx.strokeStyle = 'rgba(204, 234, 255, .84)'
  ctx.beginPath()
  ctx.roundRect(x, y, width, 42, 7)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#fff'
  ctx.font = '700 12px "Instrument Sans Variable", sans-serif'
  ctx.fillText(title, x + 10, y + 16, width - 20)
  ctx.fillStyle = '#dff4ff'
  ctx.font = '500 10px "IBM Plex Mono", monospace'
  ctx.fillText(detail, x + 10, y + 31, width - 20)
  ctx.restore()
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

function scenery(ctx: CanvasRenderingContext2D, images: SceneImages, altitudeProgress: number, state: Sample) {
  const p = clamp(altitudeProgress)
  const photoWidth = interpolate(928, 1216, p)
  ctx.drawImage(images.valley, interpolate(-68, -294, p), interpolate(0, -144, p), photoWidth, photoWidth / 2)
  ctx.save()
  ctx.globalAlpha = interpolate(0.38, 0.27, p)
  const farCloudWidth = interpolate(247, 315, p)
  ctx.drawImage(images.clouds, interpolate(581, 312, p) + state.sideDriftM * 0.22, interpolate(27, -22, p), farCloudWidth, farCloudWidth / 3)
  ctx.globalAlpha = 0.16 + 0.35 * Math.sin(Math.PI * p)
  const nearCloudWidth = interpolate(350, 442, p)
  ctx.drawImage(images.clouds, interpolate(627, -332, p) + state.sideDriftM * 0.52, interpolate(260, 53, p), nearCloudWidth, nearCloudWidth / 3)
  ctx.restore()
  const contrast = ctx.createLinearGradient(0, 0, sceneWidth, 0)
  contrast.addColorStop(0, 'rgba(6, 41, 87, .40)')
  contrast.addColorStop(1, 'rgba(38, 141, 213, .03)')
  ctx.fillStyle = contrast
  ctx.fillRect(0, 0, sceneWidth, sceneHeight)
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
  const path = Array.from({ length: 65 }, (_, index) => {
    const s = trace.sampleAt(duration * index / 64)
    return [canvasX(s), s.altitudeM <= 0 ? 416 : y(s.altitudeM) + 9] as const
  })
  const releaseWindow = Math.min(12, freeFallEnd * 0.65)

  function guides(ctx: CanvasRenderingContext2D) {
    ctx.save()
    ctx.font = '500 12px "IBM Plex Mono", monospace'
    ctx.textAlign = 'right'
    for (let i = 0; i <= 5; i++) {
      const height = highest * (1 - i / 5)
      const lineY = y(height)
      ctx.fillStyle = '#f6fbff'
      ctx.fillText(distance(height) + ' m', 67, lineY + 4, 59)
      ctx.strokeStyle = 'rgba(221, 245, 255, .38)'
      ctx.beginPath()
      ctx.moveTo(76, lineY)
      ctx.lineTo(762, lineY)
      ctx.stroke()
    }
    if (deployment) {
      const lineY = y(deployment.altitudeM)
      ctx.strokeStyle = '#87f7f0'
      ctx.setLineDash([7, 5])
      ctx.beginPath()
      ctx.moveTo(76, lineY)
      ctx.lineTo(762, lineY)
      ctx.stroke()
      ctx.fillStyle = '#b9fff9'
      ctx.fillText('Deployment', 758, lineY - 8)
    }
    ctx.restore()
    ctx.save()
    ctx.strokeStyle = hasDrift ? '#a8fff6' : '#f6fcff'
    ctx.lineWidth = 2.1
    ctx.lineCap = 'round'
    ctx.setLineDash([3, 6])
    ctx.beginPath()
    for (const [i, point] of path.entries()) {
      if (i === 0) ctx.moveTo(...point)
      else ctx.lineTo(...point)
    }
    ctx.stroke()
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

  return (ctx: CanvasRenderingContext2D, images: SceneImages, time: number) => {
    const state = trace.sampleAt(time)
    scenery(ctx, images, 1 - state.altitudeM / ascentScale, state)
    guides(ctx)
    if (time <= 0) {
      sprite(ctx, images, 'plane', 200, 68, 190, 0.5)
      sprite(ctx, images, 'tuck', 248, 101, 55, 0.52)
      const free = trace.sampleAt(freeFallEnd * 0.52)
      sprite(ctx, images, 'fall', canvasX(free), y(free.altitudeM) + 12, 164, 0.5)
      tag(ctx, 'Release', '0.00 s  ·  ' + distance(state.altitudeM) + ' m', 297, 22, 137)
      tag(ctx, 'Free fall', '0.00–' + format(freeFallEnd) + ' s', 480, 118, 118)
      if (deployment) {
        const canopy = trace.sampleAt(interpolate(deployment.timeS, duration, 0.43))
        sprite(ctx, images, 'canopy', canvasX(canopy) + 18, y(canopy.altitudeM) + 14, 139, 0.91)
        tag(ctx, 'Deployment', format(deployment.timeS) + ' s  ·  ' + distance(deployment.altitudeM) + ' m', 326, 244, 151)
      }
      tag(ctx, 'Ground contact', format(duration) + ' s  ·  0 m', 610, 352, 153)
      return
    }

    const elapsed = state.timeS
    const x = canvasX(state)
    const height = y(state.altitudeM)
    let title: string
    if (elapsed >= duration) {
      title = hard ? 'Hard ground contact' : 'Ground contact'
      sprite(ctx, images, hard ? 'hard' : 'landed', actualX, 417, hard ? 96 : 43, 0.97)
    } else if (state.phase === 'CANOPY' && deployment) {
      const canopyDuration = duration - deployment.timeS
      const inflation = smooth(0, Math.min(5.5, canopyDuration * 0.65), elapsed - deployment.timeS)
      const flare = hard ? 0 : smooth(0, Math.min(5.5, canopyDuration * 0.28), elapsed - Math.max(deployment.timeS, duration - 5.5))
      const width = interpolate(84, 151, inflation) - flare * 30
      const lean = clamp(-state.crosswindMps * 0.012, -0.25, 0.25)
      const feet = interpolate(height + 18, 417, smooth(duration - Math.min(5.5, canopyDuration), duration, elapsed))
      sprite(ctx, images, 'inflation', x, feet, width * 0.85, 0.95, 1 - inflation, lean)
      sprite(ctx, images, 'canopy', x, feet, width, 0.93, inflation * (1 - flare), lean)
      sprite(ctx, images, 'flare', x, feet, width, 0.96, inflation * flare, lean)
      title = state.crosswindMps || state.verticalWindMps ? 'Wind gust' :
        inflation < 0.85 ? 'Parachute opening' : flare > 0.25 ? 'Final approach' : 'Canopy descent'
    } else {
      const exit = clamp(elapsed / releaseWindow)
      const tuck = 1 - smooth(0.18, 0.56, exit)
      const roll = smooth(0.18, 0.56, exit) * (1 - smooth(0.56, 0.95, exit))
      const fall = smooth(0.56, 0.95, exit)
      sprite(ctx, images, 'plane', interpolate(200, 480, exit), interpolate(68, 42, exit), 190, 0.5, 1 - smooth(0.18, 0.94, exit))
      const width = interpolate(88, 183, smooth(0, 1, exit))
      sprite(ctx, images, 'tuck', x, height + 20, width * 0.68, 0.56, tuck, -0.12)
      sprite(ctx, images, 'roll', x, height + 15, width * 0.95, 0.56, roll, 0.06)
      sprite(ctx, images, 'fall', x, height + 10, width, 0.5, fall)
      title = exit < 0.42 ? 'Aircraft exit' : 'Free fall'
    }
    tag(ctx, title, format(elapsed) + ' s  ·  ' + distance(state.altitudeM) + ' m', 585, 20, 177)
  }
}
