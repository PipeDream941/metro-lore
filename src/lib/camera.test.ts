import { afterEach, expect, it, vi } from 'vitest'
import { Camera } from './camera'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('keeps a settled zoom at its limit asleep until the gesture reverses', () => {
  const frame = vi.fn(() => 1)
  vi.stubGlobal('requestAnimationFrame', frame)
  for (const [k, factor] of [[4, 2], [0.05, 0.5]] as const) {
    const camera = new Camera()
    camera.set({ k, x: 0, y: 0 })
    const changed = vi.fn()
    camera.subscribe(changed)
    frame.mockClear()
    camera.zoomAround(20, 10, factor)
    camera.zoomAround(22, 12, factor, false)
    expect(frame).not.toHaveBeenCalled()
    expect(changed).not.toHaveBeenCalled()
    expect(camera.busy).toBe(false)
    camera.zoomAround(22, 12, 1 / factor)
    expect(frame).toHaveBeenCalledOnce()
    expect(camera.busy).toBe(true)
  }
})

it('does not run a deferred redraw between slow zoom frames', () => {
  let timer: (() => void) | undefined
  const schedule = vi.fn((fn: () => void) => {
    timer = fn
    return 1
  })
  vi.stubGlobal('window', { setTimeout: schedule })
  vi.stubGlobal('requestAnimationFrame', () => 1)
  const camera = new Camera()
  const draw = vi.fn()
  camera.redrawAfter(120, draw)
  camera.zoomAround(10, 10, 2)
  timer?.()
  expect(draw).not.toHaveBeenCalled()
  camera.redrawAfter(120, draw)
  expect(schedule).toHaveBeenCalledOnce()
  camera.stop()
  camera.redrawAfter(120, draw)
  timer?.()
  expect(draw).toHaveBeenCalledExactlyOnceWith(camera.view)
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
  expect(scales[1]).toBeGreaterThan(scales[0]!)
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
    return true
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

  // A flight without visible changes to prepare can use its first fresh frame.
  vi.mocked(performance.now).mockReturnValue(1100)
  camera.onFlight = () => false
  const k = camera.view.k
  camera.flyTo(destination, { duration: 800 })
  nextFrame?.(1116)
  expect(camera.view.k).toBeLessThan(k)
})
