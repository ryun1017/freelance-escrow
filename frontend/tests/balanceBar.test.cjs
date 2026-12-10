const assert = require('node:assert/strict')
const { readFileSync, existsSync } = require('node:fs')
const { createRequire } = require('node:module')
const path = require('node:path')
const { test } = require('node:test')
const ts = require('typescript')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
const { parseEther, formatEther, maxUint256 } = require('viem')

// Render the actual components and load the adapter with the existing compiler.
// CSS is omitted for server rendering; only the RPC read is stubbed in adapter tests.
function sourceLoader(overrides = {}) {
  const cache = new Map()
  function load(filename) {
    if (cache.has(filename)) return cache.get(filename)
    const compiled = ts.transpileModule(readFileSync(filename, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2023,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText
    const result = {}
    cache.set(filename, result)
    const localRequire = createRequire(filename)
    new Function('require', 'exports', compiled)((specifier) => {
      if (Object.hasOwn(overrides, specifier)) return overrides[specifier]
      if (specifier.endsWith('.css')) return {}
      if (specifier.startsWith('.')) {
        const target = path.resolve(path.dirname(filename), specifier)
        const source = [target + '.ts', target + '.tsx'].find(existsSync)
        if (source) return load(source)
      }
      return localRequire(specifier)
    }, result)
    return result
  }
  return (relative) => load(path.resolve(__dirname, '../src', relative))
}

const load = sourceLoader()
const BalanceBar = load('components/BalanceBar.tsx').default
const Dashboard = load('components/Dashboard.tsx').default
const { mockAgreements } = load('data/mockAgreements.ts')
const client = '0xAa00000000000000000000000000000000000002'
const freelancer = '0xBb00000000000000000000000000000000000001'
const arbiter = '0xCc00000000000000000000000000000000000003'
const makeAgreement = (depositedWei, releasedWei = 0n, refundedWei = 0n, status = 'ACTIVE') => ({
  id: 1, title: 'Precision test', client, freelancer, arbiter,
  depositedWei, releasedWei, refundedWei, status,
  totalMilestones: 2, completedMilestones: 0,
})
const renderDashboard = (agreements) => renderToStaticMarkup(React.createElement(Dashboard, {
  data: { status: 'ready', agreements },
  wallet: { status: 'disconnected' },
  onCreate() {}, onRefresh() {}, onViewDetails() {},
}))

const cases = [
  ['zero deposit', makeAgreement(0n), '0', [0, 0, 0]],
  ['fully released', makeAgreement(parseEther('1'), parseEther('1')), '0', [0, 100, 0]],
  ['one wei remains', makeAgreement(parseEther('1'), parseEther('1') - 1n), '0.000000000000000001'],
  ['0.001 ETH remains', makeAgreement(parseEther('0.001')), '0.001', [100, 0, 0]],
  ['partial release', makeAgreement(parseEther('1'), parseEther('0.25')), '0.75', [75, 25, 0]],
  ['partial refund', makeAgreement(parseEther('1'), 0n, parseEther('0.25')), '0.75', [75, 0, 25]],
  ['release and refund', makeAgreement(parseEther('1'), parseEther('0.2'), parseEther('0.3')), '0.5', [50, 20, 30]],
  ['cancelled and refunded', makeAgreement(parseEther('0.6'), 0n, parseEther('0.6'), 'CANCELLED'), '0', [0, 0, 100]],
  ['18 decimal places', makeAgreement(parseEther('1.234567890123456789'), parseEther('0.1'), parseEther('0.2')), '0.934567890123456789'],
  ['large ETH amount', makeAgreement(parseEther('9007199254740993.123456789012345678'), parseEther('9007199254740993.123456789012345677')), '0.000000000000000001'],
  ['uint256 limit', makeAgreement(maxUint256, maxUint256 - 1n), '0.000000000000000001'],
  ['no floating point residue', makeAgreement(parseEther('0.3'), parseEther('0.1'), parseEther('0.2')), '0'],
]

for (const [name, agreement, expectedLocked, expectedWidths] of cases) {
  test(`BalanceBar renders exact balances: ${name}`, () => {
    const html = renderToStaticMarkup(React.createElement(BalanceBar, { agreement }))
    const released = formatEther(agreement.releasedWei)
    const refunded = formatEther(agreement.refundedWei)
    assert.ok(html.includes(`aria-label="Locked ${expectedLocked} ETH, Released ${released} ETH, Refunded ${refunded} ETH"`))
    for (const amount of [expectedLocked, released, refunded]) {
      assert.ok(html.includes(`<strong>${amount} ETH</strong>`))
    }
    const widths = [...html.matchAll(/style="width:([^%]+)%"/g)].map((match) => Number(match[1]))
    assert.equal(widths.length, 3)
    assert.ok(widths.every((width) => Number.isFinite(width) && width >= 0 && width <= 100))
    if (expectedWidths) assert.deepEqual(widths, expectedWidths)
    assert.doesNotMatch(html, /NaN|Infinity|0\.00 ETH/)
  })
}

test('adapter preserves exact bigint wei from the RPC response through rendering', async () => {
  const deposited = parseEther('9007199254740993.123456789012345678')
  const adapter = sourceLoader({
    './escrowRead': {
      getAllEscrowAgreements: async () => [{
        agreement: {
          id: 1n, projectTitle: 'Precision test',
          client, freelancer, arbiter,
          totalDeposited: deposited, totalReleased: deposited - 1n, totalRefunded: 0n,
          state: 0,
        },
        milestones: [{ state: 2 }, { state: 0 }],
      }],
    },
  })('contracts/escrowAdapter.ts')
  const [agreement] = await adapter.fetchDashboardAgreements()
  assert.deepEqual([agreement.client, agreement.freelancer, agreement.arbiter], [client, freelancer, arbiter])
  assert.equal(agreement.depositedWei, deposited)
  assert.equal(agreement.releasedWei, deposited - 1n)
  assert.equal(agreement.refundedWei, 0n)
  assert.equal(agreement.completedMilestones, 1)
  const html = renderToStaticMarkup(React.createElement(BalanceBar, { agreement }))
  assert.ok(html.includes('Locked 0.000000000000000001 ETH'))
})

test('Dashboard sums large and tiny balances exactly and renders each card', () => {
  const agreementData = [
    makeAgreement(parseEther('9007199254740993.123456789012345678'), parseEther('0.1'), parseEther('0.2')),
    { ...makeAgreement(1n, 1n), id: 2 },
    { ...makeAgreement(1n, 0n, 1n), id: 3 },
  ]
  const html = renderDashboard(agreementData)
  for (const amount of ['9007199254740993.12345678901234568', '0.100000000000000001', '0.200000000000000001', '9007199254740992.823456789012345678']) {
    assert.ok(html.includes(`<h3>${amount} ETH</h3>`))
  }
  assert.ok(html.includes('<p>Total Contracts</p><h3>3</h3>'))
  assert.ok(html.includes('<strong>0.000000000000000001 ETH</strong>'))
})

test('empty Dashboard renders exact zero totals', () => {
  const html = renderDashboard([])
  assert.equal([...html.matchAll(/<h3>0 ETH<\/h3>/g)].length, 4)
  assert.doesNotMatch(html, /NaN|Infinity/)
})

test('mock fixtures use bigint and include the cancelled agreement refund', () => {
  for (const agreement of mockAgreements) {
    assert.equal(typeof agreement.depositedWei, 'bigint')
    assert.equal(typeof agreement.releasedWei, 'bigint')
    assert.equal(typeof agreement.refundedWei, 'bigint')
    if (agreement.status === 'CANCELLED') {
      assert.equal(agreement.depositedWei - agreement.releasedWei - agreement.refundedWei, 0n)
    }
  }
})
