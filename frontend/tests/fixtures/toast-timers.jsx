import { act, createElement, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Toast from '../../src/components/Toast'

// This fixture runs real React development effects in a browser. Only the
// clock is replaced, so the assertions exercise Toast.tsx itself.
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const nativeSetTimeout = window.setTimeout
const nativeClearTimeout = window.clearTimeout
const results = []

function check(condition, message) {
  if (!condition) throw new Error(message)
}

function Parent({ notification, version, onClosed }) {
  return createElement(Toast, {
    notification,
    onClose: () => onClosed(version),
  })
}

function scenario(name, run) {
  let now = 0
  let nextId = 0
  const timers = new Map()
  const calls = []
  const container = document.createElement('div')
  document.body.append(container)
  let root = createRoot(container)

  window.setTimeout = (callback, delay) => {
    const id = ++nextId
    timers.set(id, { callback, at: now + delay })
    return id
  }
  window.clearTimeout = (id) => timers.delete(id)

  const unmount = () => {
    if (root) act(() => root.unmount())
    root = null
  }
  const render = (notification, version = 0, strict = false, onClosed = (value) => calls.push(value)) => {
    const child = createElement(Parent, { notification, version, onClosed })
    act(() => root.render(strict ? createElement(StrictMode, null, child) : child))
  }
  const renderStack = (notifications) => act(() => root.render(createElement('div', null,
    notifications.map(({ id, notification }) => createElement(Toast, {
      key: id, notification, global: true, onClose: () => calls.push(id),
    })),
  )))
  const advance = (milliseconds) => {
    const target = now + milliseconds
    act(() => {
      while (true) {
        const due = [...timers].filter(([, timer]) => timer.at <= target)
          .sort((a, b) => a[1].at - b[1].at)[0]
        if (!due) break
        const [id, timer] = due
        now = timer.at
        timers.delete(id)
        timer.callback()
      }
      now = target
    })
  }

  try {
    run({ render, renderStack, advance, unmount, calls, container,
      pending: () => timers.size, scheduled: () => nextId })
    results.push({ name, pass: true })
  } catch (error) {
    results.push({ name, pass: false, error: String(error) })
  } finally {
    unmount()
    container.remove()
    window.setTimeout = nativeSetTimeout
    window.clearTimeout = nativeClearTimeout
  }
}

const success = () => ({ type: 'success', message: 'Transaction confirmed.' })

scenario('success closes at 5000ms, not 4999ms', ({ render, advance, calls }) => {
  render(success())
  advance(4999)
  check(calls.length === 0, 'Closed before five seconds')
  advance(1)
  check(calls.length === 1, 'Did not close at five seconds')
  advance(5000)
  check(calls.length === 1, 'Closed more than once')
})

scenario('parent renders do not reset the timer and the latest callback is used', ({ render, advance, calls, scheduled }) => {
  const notification = success()
  render(notification)
  for (let version = 1; version <= 4; version++) {
    advance(1000)
    render(notification, version)
  }
  check(scheduled() === 1, 'Parent renders scheduled additional timers')
  advance(1000)
  check(calls.length === 1 && calls[0] === 4, 'Timer reset or callback was stale')
})

scenario('identical consecutive notifications get separate timeout cycles', ({ render, advance, calls, pending }) => {
  render(success(), 1)
  advance(2000)
  render(success(), 2)
  check(pending() === 1, 'Previous timer was not cancelled')
  advance(3000)
  check(calls.length === 0, 'Old notification closed the new one')
  advance(1999)
  check(calls.length === 0, 'New timeout was shortened')
  advance(1)
  check(calls.length === 1 && calls[0] === 2, 'New notification did not get five seconds')
})

scenario('replacement at 4999ms cancels the old timer', ({ render, advance, calls }) => {
  render(success(), 1)
  advance(4999)
  render({ type: 'success', message: 'Another notification.' }, 2)
  advance(1)
  check(calls.length === 0, 'Old timeout closed replacement')
  advance(4999)
  check(calls.length === 1 && calls[0] === 2, 'Replacement timer failed')
})

scenario('success replaced by error cancels automatic dismissal', ({ render, advance, calls, pending }) => {
  render(success())
  advance(4999)
  render({ type: 'error', message: 'Please read this error.' })
  check(pending() === 0, 'Success timer survived error replacement')
  advance(20000)
  check(calls.length === 0, 'Error closed automatically')
})

for (const type of ['error', 'info']) {
  scenario(`${type} stays open and can be closed manually`, ({ render, advance, calls, container, pending }) => {
    render({ type, message: 'Persistent notification.' })
    check(pending() === 0, 'Persistent notification scheduled a timer')
    advance(20000)
    check(calls.length === 0, 'Persistent notification closed automatically')
    act(() => container.querySelector('button').click())
    check(calls.length === 1, 'Close button failed')
  })
}

scenario('manual close before timeout removes the timer', ({ render, advance, calls, container, pending, unmount }) => {
  render(success(), 0, false, () => {
    calls.push('manual')
    unmount()
  })
  advance(2000)
  act(() => container.querySelector('button').click())
  check(pending() === 0, 'Manual close left a timer')
  advance(10000)
  check(calls.length === 1, 'Callback fired after manual dismissal')
})

scenario('unmount cancels the timer without calling onClose', ({ render, advance, unmount, calls, pending }) => {
  render(success())
  advance(2000)
  unmount()
  check(pending() === 0, 'Unmount left a timer')
  advance(10000)
  check(calls.length === 0, 'Callback fired after unmount')
})

scenario('StrictMode replays effects but leaves only one active timer', ({ render, advance, calls, pending, scheduled }) => {
  render(success(), 0, true)
  check(scheduled() === 2, 'Development StrictMode effect replay did not run')
  check(pending() === 1, 'StrictMode left duplicate timers')
  advance(5000)
  check(calls.length === 1, 'StrictMode caused missing or duplicate callbacks')
})

scenario('StrictMode unmount does not invoke onClose', ({ render, advance, unmount, calls, pending }) => {
  render(success(), 0, true)
  unmount()
  check(pending() === 0, 'StrictMode unmount left a timer')
  advance(10000)
  check(calls.length === 0, 'Callback fired after StrictMode unmount')
})

scenario('stacked success timers close only their own keyed notifications', ({
  renderStack, advance, calls, pending,
}) => {
  const first = success()
  const second = { type: 'success', message: 'A second transaction confirmed.' }
  renderStack([{ id: 1, notification: first }])
  advance(2000)
  renderStack([{ id: 1, notification: first }, { id: 2, notification: second }])
  check(pending() === 2, 'Stacked outcomes did not retain separate timers')
  advance(3000)
  check(calls.join() === '1' && pending() === 1, 'The first timer dismissed the newer notification')
  advance(2000)
  check(calls.join() === '1,2' && pending() === 0, 'The newer notification did not keep its own timer')
})

document.getElementById('browser-test-results').textContent = btoa(JSON.stringify(results))
