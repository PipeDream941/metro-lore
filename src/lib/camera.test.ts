import { afterEach, expect, it, vi } from 'vitest'
import { Camera } from './camera'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('keeps station focus from zooming out through the station-name threshold', () => {
  let now = 1000
  let nextFrame: FrameRequestCallback | undefined
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => {
    nextFrame = frame
    return 1
  })

  const camera = new Camera()
  camera.width = 1680
  camera.height = 1050
  camera.content = { x0: 0, y0: 0, x1: 2400, y1: 2100 }
  camera.insets.right = 400
  camera.set(camera.viewAt({ x: 1000, y: 1000 }, 0.942))
  const destination = camera.viewAt({ x: 1800, y: 600 }, 1.32)
  camera.flyTo(destination, { duration: 600, zoom: 'direct' })

  const scales = [camera.view.k]
  for (let elapsed = 50; elapsed <= 600; elapsed += 50) {
    now = 1000 + elapsed
    nextFrame?.(now)
    scales.push(camera.view.k)
  }

  expect(scales).toEqual([...scales].sort((a, b) => a - b))
  expect(camera.view.k).toBeCloseTo(destination.k)
  expect(camera.view.x).toBeCloseTo(destination.x)
  expect(camera.view.y).toBeCloseTo(destination.y)
})
