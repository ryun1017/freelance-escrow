const assert = require('node:assert/strict')
const path = require('node:path')
const { test } = require('node:test')
const { browser, runBrowserFixture } = require('./helpers/chromium.cjs')

const fixtureModules = new Set([
  '../contracts/escrowDetailAdapter',
  './contracts/escrowAdapter',
  '../contracts/escrowEvents',
  '../components/EvidenceSubmission',
  '../contracts/escrowReceipt',
])

test('Agreement reads and wallet provider races in Chromium', {
  skip: browser ? false : 'Install Chrome/Chromium or set CHROME_BIN to run React race tests.',
  timeout: 60000,
}, async (t) => {
  const cases = await runBrowserFixture('agreement-wallet.jsx', {
    browserFlags: ['--virtual-time-budget=10000'],
    plugins: [{
      name: 'mock-escrow-io',
      enforce: 'pre',
      resolveId(source) {
        if (fixtureModules.has(source)) {
          return path.join(__dirname, 'fixtures/escrow-io.jsx').replaceAll('\\', '/')
        }
      },
    }],
  })
  assert.equal(cases.length, 34)
  for (const item of cases) {
    await t.test(item.name, () => assert.equal(item.pass, true, item.error))
  }
})
