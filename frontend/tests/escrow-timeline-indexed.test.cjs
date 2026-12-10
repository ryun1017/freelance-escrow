const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const path = require('node:path')
const { test } = require('node:test')
const ts = require('typescript')

const abi = require('../src/contracts/escrowAbi.json')
const address = '0x5FbDB2315678afecb367f032d93F642f64180aa3'
const eventNames = [
  'EscrowCreated', 'Deposited', 'MilestoneSubmitted', 'MilestoneApproved',
  'PaymentReleased', 'DisputeRaised', 'DisputeResolved', 'RefundClaimed',
]

function makeTimelineClient(eventsByName) {
  const calls = []
  const blocks = []
  const client = {
    async getContractEvents(query) {
      calls.push(query)
      return eventsByName[query.eventName] ?? []
    },
    async getBlock({ blockNumber }) {
      blocks.push(blockNumber)
      return { timestamp: 1000n + blockNumber }
    },
  }

  const source = readFileSync(path.join(__dirname, '../src/contracts/escrowEvents.ts'), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const exports = {}
  const requireMock = (name) => {
    if (name === './escrowAbi') return { escrowAbi: abi }
    if (name === './escrowClient') return { escrowPublicClient: client }
    if (name === './escrowConfig') return { ESCROW_CONTRACT_ADDRESS: address }
    throw new Error(`Unexpected import ${name}`)
  }
  new Function('require', 'exports', outputText)(requireMock, exports)
  return { fetch: exports.fetchEscrowTimeline, calls, blocks }
}

function event(name, blockNumber, logIndex, milestoneId, agreementId = 2n) {
  return {
    eventName: name,
    args: { agreementId, ...(milestoneId === null ? {} : { milestoneId: BigInt(milestoneId) }) },
    transactionHash: `0x${String(logIndex + 1).padStart(64, '0')}`,
    blockNumber: BigInt(blockNumber),
    logIndex,
  }
}

test('timeline filters all event types by the indexed agreement ID', async () => {
  const { fetch, calls } = makeTimelineClient({})
  assert.deepEqual(await fetch(2), [])
  assert.deepEqual(calls.map((call) => call.eventName), eventNames)
  for (const call of calls) {
    assert.equal(call.address, address)
    assert.equal(call.args.agreementId, 2n)
    assert.equal(call.fromBlock, 0n)
    assert.equal(call.toBlock, 'latest')
    assert.equal(call.strict, true)
  }
  for (const name of eventNames) {
    const definition = abi.find((item) => item.type === 'event' && item.name === name)
    assert.ok(definition, `Missing ABI event ${name}`)
    assert.equal(definition.inputs[0].name, 'agreementId')
    assert.equal(definition.inputs[0].indexed, true)
  }
})

test('timeline preserves event order, milestone IDs, timestamps and ignores unrelated agreements', async () => {
  const { fetch, blocks } = makeTimelineClient({
    EscrowCreated: [event('EscrowCreated', 4, 0, null)],
    MilestoneSubmitted: [event('MilestoneSubmitted', 5, 2, 0), event('MilestoneSubmitted', 5, 0, 1n, 3n)],
    PaymentReleased: [event('PaymentReleased', 5, 1, 0)],
  })
  const entries = await fetch(2)
  assert.deepEqual(entries.map((entry) => entry.eventName), ['EscrowCreated', 'PaymentReleased', 'MilestoneSubmitted'])
  assert.deepEqual(entries.map((entry) => entry.milestoneId), [null, 0, 0])
  assert.deepEqual(entries.map((entry) => entry.timestamp), [1004, 1005, 1005])
  assert.deepEqual(blocks.sort((a, b) => Number(a - b)), [4n, 5n])
})

test('timeline rejects invalid agreement IDs without contacting RPC', async () => {
  const { fetch, calls } = makeTimelineClient({})
  for (const id of [0, -1, 0.25, NaN, Number.MAX_SAFE_INTEGER + 1]) {
    await assert.rejects(fetch(id), /Invalid agreement ID/)
  }
  assert.equal(calls.length, 0)
})
