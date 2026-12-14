import { afterEach, expect, it, vi } from 'vitest'
import { Camera } from './camera'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('does not zoom past the closest view when the first frame predates the flight', () => {
  let nextFrame: FrameRequestCallback | undefined
  vi.spyOn(performance, 'now').mockReturnValue(1000)
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => {
    nextFrame = frame
    return 1
  })
  const camera = new Camera()
  camera.width = 1664
  camera.height = 844
  camera.content = { x0: 0, y0: 0, x1: 2400, y1: 2100 }
  camera.set(camera.viewAt({ x: 845, y: 1448 }, camera.kMax))
  const start = camera.view
  const destination = camera.viewAt({ x: 1000, y: 1500 }, 0.72)
  camera.flyTo(destination, { duration: 800 })
  nextFrame?.(950)
  expect(camera.view).toEqual(start)
  nextFrame?.(1200)
  expect(camera.view.k).toBeLessThan(start.k)
  nextFrame?.(1800)
  expect(camera.view.k).toBeCloseTo(destination.k)
  expect(camera.busy).toBe(false)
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

it('tells of a flight before it moves, and where it will pass', () => {
  let nextFrame: FrameRequestCallback | undefined
  vi.spyOn(performance, 'now').mockReturnValue(1000)
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => {
    nextFrame = frame
    return 1
  })
  const camera = new Camera()
  camera.width = 1664
  camera.height = 844
  camera.content = { x0: 0, y0: 0, x1: 2400, y1: 2100 }
  camera.set(camera.viewAt({ x: 845, y: 1448 }, 2.64))
  const start = camera.view
  const destination = camera.viewAt({ x: 1000, y: 1200 }, 0.5)
  let course = camera.course()
  expect(course).toEqual([])
  camera.onFlight = () => {
    expect(camera.view).toEqual(start)
    expect(camera.destination).toEqual(camera.clamp(destination))
    course = camera.course(10)
  }
  camera.flyTo(destination, { duration: 800 })
  expect(course).toHaveLength(11)
  expect(course[0]!.k).toBeCloseTo(start.k)
  expect(course[0]!.x).toBeCloseTo(start.x)
  expect(course[10]!.k).toBeCloseTo(0.5)
  // What was got ready is drawn in a frame that stays put, even one later than the start.
  nextFrame?.(1016)
  expect(camera.view).toEqual(start)
  nextFrame?.(1032)
  expect(camera.view.k).toBeLessThan(start.k)
  camera.stop()
  expect(camera.destination).toBeUndefined()
})
