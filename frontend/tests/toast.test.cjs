const assert = require('node:assert/strict')
const { test } = require('node:test')
const { browser, runBrowserFixture } = require('./helpers/chromium.cjs')

test('Toast effects in a real headless browser with a controlled clock', {
  skip: browser ? false : 'Install Chrome/Chromium or set CHROME_BIN to run React effect tests.',
  timeout: 60000,
}, async (t) => {
  const cases = await runBrowserFixture('toast-timers.jsx')
  assert.equal(cases.length, 12)
  for (const item of cases) {
    await t.test(item.name, () => assert.equal(item.pass, true, item.error))
  }
})
