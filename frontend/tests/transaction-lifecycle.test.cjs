const assert = require('node:assert/strict')
const path = require('node:path')
const { test } = require('node:test')
const { browser, runBrowserFixture } = require('./helpers/chromium.cjs')

const mockedModules = new Set([
  './escrowClient', './contracts/escrowAdapter', '../contracts/escrowDetailAdapter', '../contracts/escrowEvents',
])

test('Transaction lifecycle with real escrow forms and mocked wallet and RPC', {
  skip: browser ? false : 'Install Chrome/Chromium or set CHROME_BIN to run transaction lifecycle tests.',
  timeout: 60000,
}, async (t) => {
  const cases = await runBrowserFixture('transaction-lifecycle.jsx', {
    browserFlags: ['--virtual-time-budget=10000', '--force-dark-mode'],
    plugins: [{
      name: 'mock-transaction-rpc',
      enforce: 'pre',
      resolveId(source, importer) {
        if (mockedModules.has(source) ||
            (source === 'viem/actions' && importer?.endsWith('/escrowReceipt.ts'))) {
          return path.join(__dirname, 'fixtures/transaction-rpc.js').replaceAll('\\', '/')
        }
      },
    }],
  })
  assert.equal(cases.length, 55)
  for (const item of cases) {
    await t.test(item.name, () => assert.equal(item.pass, true, item.error))
  }
})
