const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { setImmediate: nextTurn } = require('node:timers/promises')
const path = require('node:path')
const { test } = require('node:test')
const ts = require('typescript')
const { TransactionReceiptNotFoundError } = require('viem')
const { waitForTransactionReceipt } = require('viem/actions')

function loadSource(name, imports = {}) {
  const file = path.join(__dirname, '..', 'src', 'contracts', `${name}.ts`)
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 },
  })
  const exports = {}
  new Function('require', 'exports', outputText)((id) => {
    if (id === 'viem') return require(id)
    if (id === 'viem/actions') return { waitForTransactionReceipt: (client, options) => client.waitForTransactionReceipt(options) }
    assert.ok(Object.hasOwn(imports, id), `Unexpected dependency ${id}`)
    return imports[id]
  }, exports)
  return exports
}

const { createEscrowTransactions } = loadSource('escrowTransactions')
const hash = '0x' + '1'.repeat(64)
const actualHash = '0x' + '3'.repeat(64)
const blockHash = '0x' + '4'.repeat(64)
const account = '0x' + 'a'.repeat(40)
const scope = { operation: 'Submit evidence', account, chainId: 31337, agreementId: 4, milestoneId: 0 }
const original = { hash, from: account, nonce: 5, to: '0x' + 'b'.repeat(40), input: '0x1234', value: 7n }

function confirmation({ events = [], finalHash = hash, status = 'success', chainId = 31337 } = {}) {
  const rpc = {
    getChainId: async () => chainId,
    getBlock: async () => ({
      number: 20n, hash: blockHash,
      transactions: [{ ...(events.find((event) => event.transaction.hash === finalHash)?.transaction ?? original),
        blockNumber: 20n, blockHash }],
    }),
    waitForTransactionReceipt: async (options) => {
      assert.equal(options.hash, hash)
      assert.equal(options.checkReplacement, true)
      for (const event of events) options.onReplaced({
        ...event, transactionReceipt: { blockNumber: 20n, blockHash, ...event.transactionReceipt },
      })
      return { transactionHash: finalHash, status, blockNumber: 20n, blockHash }
    },
  }
  return loadSource('escrowReceipt', {
    './escrowClient': { escrowPublicClient: rpc }, './escrowConfig': { ESCROW_CHAIN_ID: 31337 },
  }).confirmEscrowReceipt(hash)
}

function replacement(change = {}, { reason = 'repriced', finalHash = actualHash } = {}) {
  return {
    reason, replacedTransaction: original,
    transaction: { ...original, ...change, hash: finalHash },
    transactionReceipt: { transactionHash: finalHash },
  }
}

test('receipt: normal confirmation returns the original receipt hash', async () => {
  assert.deepEqual(await confirmation(), { hash, status: 'success' })
})

test('receipt: reverted original is a distinct terminal outcome', async () => {
  assert.deepEqual(await confirmation({ status: 'reverted' }), { hash, status: 'reverted' })
})

test('receipt: only the mined Speed Up hash is reported, including repeated fee bumps', async () => {
  // viem emits the mined same-nonce replacement, even if intermediate fee bumps were broadcast.
  const events = [replacement({ maxFeePerGas: 99n })]
  assert.deepEqual(await confirmation({ events, finalHash: actualHash }), { hash: actualHash, status: 'success' })
  assert.deepEqual(await confirmation({ events, finalHash: actualHash, status: 'reverted' }),
    { hash: actualHash, status: 'reverted' })
})

test('receipt: cancellation consumes the nonce without confirming the escrow action', async () => {
  const events = [replacement({ to: account, input: '0x', value: 0n }, { reason: 'cancelled' })]
  assert.deepEqual(await confirmation({ events, finalHash: actualHash }), { hash: actualHash, status: 'cancelled' })
})

for (const [field, value] of Object.entries({ to: account, input: '0x5678', value: 8n })) {
  test(`receipt: labels cannot make a changed ${field} a successful Speed Up`, async () => {
    const events = [replacement({ [field]: value })]
    assert.deepEqual(await confirmation({ events, finalHash: actualHash }),
      { hash: actualHash, status: 'replaced', receiptStatus: 'success' })
  })
}

test('receipt: an unrelated reverted replacement still does not confirm the original operation', async () => {
  const events = [replacement({ input: '0x5678' }, { reason: 'replaced' })]
  assert.deepEqual(await confirmation({ events, finalHash: actualHash, status: 'reverted' }),
    { hash: actualHash, status: 'replaced', receiptStatus: 'reverted' })
})

test('receipt: a different sender, nonce, uncorrelated receipt hash or wrong RPC chain is unverified', async () => {
  for (const events of [[replacement({ nonce: 6 })], [replacement({ from: original.to })], []]) {
    await assert.rejects(confirmation({ events, finalHash: actualHash }), /receipt does not identify/i)
  }
  await assert.rejects(confirmation({ chainId: 1 }), /wrong network/)
})

test('receipt: viem 2.57.7 reports only the mined same-nonce replacement after multiple broadcasts', async () => {
  const winningTransaction = { ...original, hash: actualHash, maxFeePerGas: 30n }
  // An earlier fee bump was also broadcast, but only the winner is in the block.
  const earlierBump = { ...original, hash: '0x' + '2'.repeat(64), maxFeePerGas: 20n }
  const broadcasts = new Map([original, earlierBump, winningTransaction].map((tx) => [tx.hash, tx]))
  const checks = []
  const rpc = {
    uid: 'escrow-replacement-fixture',
    pollingInterval: 100,
    getChainId: async () => 31337,
    getTransaction: async ({ hash: requested }) => broadcasts.get(requested),
    async getTransactionReceipt({ hash: requested }) {
      checks.push(requested)
      if (requested !== actualHash) throw new TransactionReceiptNotFoundError({ hash: requested })
      return { transactionHash: actualHash, status: 'success', blockNumber: 20n, blockHash }
    },
    getBlock: async () => ({ number: 20n, hash: blockHash,
      transactions: [{ ...winningTransaction, blockNumber: 20n, blockHash }] }),
    watchBlockNumber({ onBlockNumber }) {
      queueMicrotask(() => { void onBlockNumber(20n) })
      return () => {}
    },
    waitForTransactionReceipt: (options) => waitForTransactionReceipt(rpc, { ...options, timeout: 1000 }),
  }
  const { confirmEscrowReceipt } = loadSource('escrowReceipt', {
    './escrowClient': { escrowPublicClient: rpc }, './escrowConfig': { ESCROW_CHAIN_ID: 31337 },
  })
  assert.deepEqual(await confirmEscrowReceipt(hash), { hash: actualHash, status: 'success' })
  assert.deepEqual(checks, [hash, hash, actualHash])
})

function fixture(confirm, getStartBlock, observeTerminal = () => {}) {
  const states = []
  const confirmed = []
  const terminal = []
  let invalidations = 0
  const controller = createEscrowTransactions(
    confirm, (pending) => states.push(pending), (value) => confirmed.push(value),
    () => { invalidations += 1 }, getStartBlock, (outcome) => {
      terminal.push(outcome)
      observeTerminal(outcome)
    },
  )
  return { ...controller, states, confirmed, terminal, invalidations: () => invalidations }
}

let observationId = 0
function interruptedReplacement(change = {}, status = 'success', earlierBump = false) {
  const mined = { ...original, ...change, hash: actualHash }
  const blocks = []
  const reads = []
  const state = { anchor: 20n, head: 20n, minedBlock: 20n, offline: true, callbacks: 0, canonical: true,
    blockFailures: new Set(), receiptOverrides: {}, originalMined: false, original: { ...original, blockNumber: null } }
  const transactions = new Map([[hash, state.original]])
  if (earlierBump) transactions.set('0x' + '2'.repeat(64), { ...original, maxFeePerGas: 7n })
  const rpc = {
    uid: `escrow-interrupted-replacement-${++observationId}`,
    pollingInterval: 100,
    getChainId: async () => 31337,
    getBlockNumber: async () => state.head,
    getTransaction: async ({ hash: requested }) => transactions.get(requested),
    async getTransactionReceipt({ hash: requested }) {
      reads.push(requested)
      if (requested !== (state.originalMined ? hash : actualHash)) throw new TransactionReceiptNotFoundError({ hash: requested })
      if (state.offline) throw new Error('RPC lost while reading replacement receipt')
      return { transactionHash: requested, status, blockNumber: state.minedBlock, blockHash, ...state.receiptOverrides }
    },
    async getBlock({ blockNumber, includeTransactions }) {
      assert.equal(includeTransactions, true)
      blocks.push(blockNumber)
      if (state.blockFailures.has(blockNumber) || (state.canonicalFailure && blocks.length > 1)) throw new Error('RPC could not read block')
      const include = blockNumber === state.minedBlock && state.canonical && (!state.missingOnValidation || blocks.length === 1)
      const transaction = { ...(state.originalMined ? state.original : mined), blockNumber, blockHash,
        ...(blocks.length > 1 ? state.minedOverrides : {}) }
      return { hash: blockHash, number: blockNumber, transactions: include ? [transaction] : [] }
    },
    watchBlockNumber({ onBlockNumber }) {
      queueMicrotask(() => { void onBlockNumber(state.head) })
      return () => {}
    },
    waitForTransactionReceipt(options) {
      return waitForTransactionReceipt(this, {
        ...options, timeout: 100,
        onReplaced(event) { state.callbacks += 1; options.onReplaced(event) },
      })
    },
  }
  const { confirmEscrowReceipt } = loadSource('escrowReceipt', {
    './escrowClient': { escrowPublicClient: rpc }, './escrowConfig': { ESCROW_CHAIN_ID: 31337 },
  })
  return { ...fixture(confirmEscrowReceipt, async () => state.anchor), state, blocks, reads }
}

test('R10a: a failed read of block 20 must be retried after head advances to 21', async () => {
  const f = interruptedReplacement()
  f.state.blockFailures.add(20n)
  const result = f.start(scope, async () => hash)
  await nextTurn()
  assert.equal(f.states.at(-1).phase, 'unverified')
  assert.deepEqual(f.blocks, [20n])
  assert.ok(!f.reads.includes(actualHash), 'The candidate must not have been observed')
  f.state.head = 21n
  f.state.offline = false
  f.state.blockFailures.clear()
  f.retryReceipt()
  await nextTurn()
  assert.equal(f.isBusy(), false, `Missed block 20 after retry: [${f.blocks}]`)
  assert.equal(await result, actualHash)
  assert.deepEqual(f.confirmed, [scope])
  assert.deepEqual(f.blocks, [20n, 20n, 20n])
})

test('R10b: an initial replacement receipt with the wrong block hash must remain unverified', async () => {
  const f = interruptedReplacement()
  f.state.offline = false
  f.state.receiptOverrides = { blockHash: '0x' + '5'.repeat(64) }
  const result = f.start(scope, async () => hash)
  await nextTurn()
  assert.equal(f.state.callbacks, 1)
  assert.equal(f.states.at(-1)?.phase, 'unverified', `Unexpected successful refresh count: ${f.confirmed.length}`)
  assert.deepEqual(f.confirmed, [])
  f.state.receiptOverrides = {}
  f.retryReceipt()
  await nextTurn()
  assert.equal(await result, actualHash)
  assert.equal(f.isBusy(), false)
  assert.deepEqual(f.confirmed, [scope])
})

test('R10a: bounded retries keep the first unchecked block across consecutive RPC failures', async () => {
  const f = interruptedReplacement()
  let sends = 0
  f.state.anchor = 12n
  f.state.minedBlock = 23n
  f.state.blockFailures.add(20n)
  f.state.blockFailures.add(21n)
  const result = f.start(scope, async () => { sends += 1; return hash })
  await nextTurn()
  assert.deepEqual(f.blocks, [20n])
  f.state.head = 24n
  f.state.offline = false

  const retry = async (expected) => {
    const before = f.blocks.length
    f.retryReceipt()
    await nextTurn()
    assert.deepEqual(f.blocks.slice(before), expected)
  }
  await retry([12n, 13n, 14n, 15n, 16n, 17n, 18n, 19n])
  assert.equal(f.states.at(-1).phase, 'unverified')
  await retry([20n])
  f.state.blockFailures.delete(20n)
  await retry([20n, 21n])
  assert.equal(f.states.at(-1).phase, 'unverified')
  f.state.blockFailures.delete(21n)
  await retry([21n, 22n, 23n, 23n])
  assert.equal(await result, actualHash)
  assert.equal(sends, 1)
  assert.equal(f.isBusy(), false)
  assert.deepEqual(f.confirmed, [scope])
})

for (const [label, change, error] of [
  ['Cancel', { to: account, input: '0x', value: 0n }, /cancelled on-chain/],
  ['different operation', { input: '0x4567', value: 12n }, /different transaction replaced/],
]) {
  test(`R10a: finds an unobserved ${label} without calling success refresh`, async () => {
    const f = interruptedReplacement(change)
    f.state.blockFailures.add(20n)
    const result = f.start(scope, async () => hash)
    const rejection = assert.rejects(result, error)
    await nextTurn()
    assert.ok(!f.reads.includes(actualHash))
    f.state.head = 21n
    f.state.offline = false
    f.state.blockFailures.clear()
    f.retryReceipt()
    await nextTurn()
    assert.equal(f.isBusy(), false)
    await rejection
    assert.deepEqual(f.confirmed, [])
  })
}

test('R10a: later conflicting original metadata cannot change the captured intent', async () => {
  const f = interruptedReplacement({ input: '0x5678', value: 8n })
  f.state.blockFailures.add(20n)
  const result = f.start(scope, async () => hash)
  const rejection = assert.rejects(result, /different transaction replaced/)
  await nextTurn()
  assert.equal(f.states.at(-1).phase, 'unverified')
  Object.assign(f.state.original, { input: '0x5678', value: 8n })
  f.state.head = 21n
  f.state.offline = false
  f.state.blockFailures.clear()
  f.retryReceipt()
  await nextTurn()
  assert.equal(f.isBusy(), false)
  await rejection
  assert.deepEqual(f.confirmed, [])
})

test('R10a: the coordinator records an inclusive block anchor before sending', async () => {
  const initialHead = Promise.withResolvers()
  let sends = 0
  const f = fixture(async (requested, recovery) => {
    assert.equal(recovery.nextBlock, 20n)
    return { hash: requested, status: 'success' }
  }, () => initialHead.promise)
  const result = f.start(scope, async () => { sends += 1; return hash })
  assert.equal(sends, 0)
  assert.equal(f.isBusy(), true)
  initialHead.resolve(20n)
  assert.equal(await result, hash)
  assert.equal(sends, 1)

  const unavailable = fixture(async () => assert.fail('Should not check receipt'), async () => {
    throw new Error('Block number unavailable')
  })
  await assert.rejects(unavailable.start(scope, async () => assert.fail('Send with no anchor')), /Block number unavailable/)
  assert.equal(unavailable.isBusy(), false)
})

for (const [label, corruption] of [
  ['receipt block number', { receiptOverrides: { blockNumber: 21n } }],
  ['negative receipt block number', { receiptOverrides: { blockNumber: -1n } }],
  ['receipt transaction hash', { receiptOverrides: { transactionHash: '0x' + 'f'.repeat(64) } }],
  ['canonical block membership', { missingOnValidation: true }],
  ['canonical transaction block number', { minedOverrides: { blockNumber: 21n } }],
  ['canonical transaction intent', { minedOverrides: { input: '0x5678' } }],
  ['canonical RPC failure', { canonicalFailure: true }],
]) {
  test(`R10b: both initial wait and recovery reject inconsistent ${label}`, async () => {
    const f = interruptedReplacement()
    f.state.offline = false
    Object.assign(f.state, corruption)
    const result = f.start(scope, async () => hash)
    await nextTurn()
    assert.equal(f.states.at(-1).phase, 'unverified')
    assert.equal(f.state.callbacks, 1)
    f.state.head = 21n
    f.retryReceipt()
    await nextTurn()
    assert.equal(f.states.at(-1).phase, 'unverified')
    assert.deepEqual(f.confirmed, [])
    Object.assign(f.state, { receiptOverrides: {}, missingOnValidation: false, canonicalFailure: false, minedOverrides: {} })
    f.retryReceipt()
    await nextTurn()
    assert.equal(f.isBusy(), false)
    assert.equal(await result, actualHash)
    assert.deepEqual(f.confirmed, [scope])
  })
}

test('R10b: original revert cannot release the lock until its receipt matches the canonical block', async () => {
  const f = interruptedReplacement({}, 'reverted')
  Object.assign(f.state, { offline: false, originalMined: true, canonical: false })
  const result = f.start(scope, async () => hash)
  const rejection = assert.rejects(result, /reverted on-chain/)
  await nextTurn()
  assert.equal(f.states.at(-1).phase, 'unverified')
  f.state.canonical = true
  f.retryReceipt()
  await nextTurn()
  assert.equal(f.isBusy(), false)
  await rejection
  assert.deepEqual(f.confirmed, [])
})

test('R10: viem misses onReplaced in block 20 but retry at block 21 recovers the mined hash', async () => {
  const f = interruptedReplacement()
  let sends = 0
  const result = f.start(scope, async () => { sends += 1; return hash })
  await nextTurn()
  assert.equal(f.states.at(-1).phase, 'unverified')
  assert.equal(f.state.callbacks, 0)
  assert.deepEqual(f.blocks, [20n])
  assert.equal(f.reads.at(-1), actualHash)

  f.state.head = 21n
  f.state.offline = false
  f.retryReceipt()
  await nextTurn()
  assert.equal(f.isBusy(), false, `Replacement in block 20 was missed; blocks read: ${f.blocks.join(', ')}`)
  assert.equal(await result, actualHash)
  assert.deepEqual(f.blocks, [20n, 20n])
  assert.equal(f.state.callbacks, 0)
  assert.deepEqual(f.confirmed, [scope])
  assert.equal(sends, 1)
})

for (const [name, change, status, message, invalidations] of [
  ['Cancel', { to: account, input: '0x', value: 0n }, 'success', /cancelled on-chain/, 0],
  ['different calldata', { input: '0x5678' }, 'success', /different transaction replaced/, 1],
  ['different value', { value: 8n }, 'success', /different transaction replaced/, 1],
  ['reverted different calldata', { input: '0x5678' }, 'reverted', /different transaction replaced/, 0],
  ['reverted Speed Up', { maxFeePerGas: 20n }, 'reverted', /reverted on-chain/, 0],
]) {
  test(`R10: retry recovers ${name} without a successful escrow callback`, async () => {
    const f = interruptedReplacement(change, status)
    let sends = 0
    const result = f.start(scope, async () => { sends += 1; return hash })
    const rejected = assert.rejects(result, message)
    await nextTurn()
    assert.equal(f.states.at(-1).phase, 'unverified')
    assert.equal(f.invalidations(), 0)
    f.state.head = 21n
    f.state.offline = false
    f.retryReceipt()
    f.retryReceipt()
    await nextTurn()
    assert.equal(f.isBusy(), false)
    await rejected
    assert.deepEqual(f.confirmed, [])
    assert.deepEqual(f.blocks, [20n, 20n])
    assert.equal(f.state.callbacks, 0)
    f.retryReceipt()
    await nextTurn()
    assert.equal(f.invalidations(), invalidations)
    assert.equal(sends, 1)
  })
}

test('R10: several fee bumps and repeated recovery failures retain only the mined candidate without resending', async () => {
  const f = interruptedReplacement({ maxFeePerGas: 30n }, 'success', true)
  let sends = 0
  const result = f.start(scope, async () => { sends += 1; return hash })
  await nextTurn()
  f.state.head = 21n
  f.retryReceipt()
  f.retryReceipt()
  await nextTurn()
  assert.equal(f.states.at(-1).phase, 'unverified')
  assert.equal(f.start(scope, async () => assert.fail('retry must not send')), undefined)
  assert.deepEqual(f.blocks, [20n])

  f.state.offline = false
  f.state.canonical = false
  f.retryReceipt()
  await nextTurn()
  assert.equal(f.states.at(-1).phase, 'unverified')
  assert.deepEqual(f.confirmed, [])

  f.state.canonical = true
  f.state.head = 22n
  f.retryReceipt()
  await nextTurn()
  assert.equal(f.isBusy(), false)
  assert.equal(await result, actualHash)
  assert.equal(sends, 1)
  assert.deepEqual(f.confirmed, [scope])
  assert.deepEqual(f.blocks, [20n, 20n, 20n])
  assert.equal(f.reads.filter((requested) => requested === actualHash).length, 4)
})

test('lifecycle: before the first wallet await, a simultaneous call is already locked out', async () => {
  const signing = Promise.withResolvers()
  const receipt = Promise.withResolvers()
  const f = fixture(() => receipt.promise)
  const result = f.start(scope, () => {
    assert.equal(f.states.at(-1).phase, 'signing')
    assert.equal(f.start(scope, () => assert.fail('second send entered')), undefined)
    return signing.promise
  })
  signing.resolve(hash)
  await nextTurn()
  assert.deepEqual(f.states.at(-1), { phase: 'confirming', scope, hash })
  receipt.resolve({ hash: actualHash, status: 'success' })
  assert.equal(await result, actualHash)
  assert.deepEqual(f.confirmed, [scope])
  assert.deepEqual(f.terminal, [{
    operationId: 1, scope, status: 'success', hash: actualHash,
    message: 'Submit evidence transaction confirmed.',
  }])
  assert.equal(f.states.at(-1), null)
  assert.equal(f.invalidations(), 0)
})

test('lifecycle: user rejection releases the lock without polling for a receipt', async () => {
  const rejection = Object.assign(new Error('User rejected the transaction'), { code: 4001 })
  const f = fixture(async () => assert.fail('receipt check started before broadcast'))
  await assert.rejects(f.start(scope, async () => { throw rejection }), { code: 4001 })
  assert.equal(f.isBusy(), false)
  assert.equal(f.confirmed.length, 0)
  assert.equal(f.terminal.length, 1)
  assert.equal(f.terminal[0].status, 'failure')
  assert.equal(f.terminal[0].error, rejection)
})

for (const [outcome, invalidations] of [
  [{ status: 'reverted' }, 0],
  [{ status: 'cancelled' }, 0],
  [{ status: 'replaced', receiptStatus: 'success' }, 1],
  [{ status: 'replaced', receiptStatus: 'reverted' }, 0],
]) {
  const { status, receiptStatus } = outcome
  test(`lifecycle: ${status}${receiptStatus ? ` (${receiptStatus} receipt)` : ''} unlocks and skips the success callback`, async () => {
    const f = fixture(async () => ({ hash: actualHash, ...outcome }))
    await assert.rejects(f.start(scope, async () => hash), new RegExp(status))
    assert.equal(f.isBusy(), false)
    assert.equal(f.confirmed.length, 0)
    assert.equal(f.invalidations(), invalidations)
    assert.equal(f.terminal.length, 1)
    assert.equal(f.terminal[0].operationId, 1)
    assert.equal(f.terminal[0].scope, scope)
    assert.equal(f.terminal[0].status, 'failure')
    assert.equal(f.terminal[0].hash, actualHash)
  })
}

test('lifecycle: timeout and RPC failure keep the same hash; a manual check can resolve it without resending', async () => {
  const retry = Promise.withResolvers()
  const seen = []
  let sends = 0
  const f = fixture(async (pendingHash) => {
    seen.push(pendingHash)
    if (seen.length === 1) throw new Error('Receipt timeout')
    if (seen.length === 2) throw new Error('RPC disconnected')
    return retry.promise
  })
  const result = f.start(scope, async () => { sends += 1; return hash })
  await nextTurn()
  assert.deepEqual(f.states.at(-1), { scope, hash, phase: 'unverified' })
  assert.deepEqual(seen, [hash])
  f.retryReceipt()
  await nextTurn()
  assert.equal(f.states.at(-1).phase, 'unverified')
  f.retryReceipt()
  f.retryReceipt()
  assert.equal(f.start(scope, async () => assert.fail('duplicate send')), undefined)
  retry.resolve({ hash, status: 'success' })
  assert.equal(await result, hash)
  assert.equal(sends, 1)
  assert.deepEqual(seen, [hash, hash, hash])
  assert.equal(f.terminal.length, 1, 'Unverified retries published a duplicate terminal outcome')
  assert.equal(f.terminal[0].operationId, 1)
  assert.equal(f.terminal[0].hash, hash)
  assert.equal(await f.start(scope, async () => hash), hash)
  assert.equal(f.confirmed.length, 2)
  assert.deepEqual(f.terminal.map(({ operationId }) => operationId), [1, 2])
})

test('lifecycle: a failed receipt recovered by Check Receipt Again publishes one failure, not success', async () => {
  let attempts = 0
  const f = fixture(async () => {
    attempts += 1
    if (attempts === 1) throw new Error('RPC unavailable')
    return { hash: actualHash, status: 'replaced', receiptStatus: 'success' }
  })
  const result = f.start(scope, async () => hash)
  await nextTurn()
  assert.equal(f.terminal.length, 0, 'Unverified receipt emitted a premature outcome')
  f.retryReceipt()
  await assert.rejects(result, /different transaction replaced/)
  assert.equal(f.terminal.length, 1)
  assert.deepEqual(f.terminal[0], {
    operationId: 1,
    scope,
    status: 'failure',
    hash: actualHash,
    error: f.terminal[0].error,
  })
  assert.match(f.terminal[0].error.message, /different transaction replaced/)
  assert.equal(f.confirmed.length, 0)
  assert.equal(f.invalidations(), 1)
  assert.equal(f.isBusy(), false)
})

test('lifecycle: a throwing terminal observer cannot change success or prevent confirmation callbacks', async () => {
  const logged = []
  const originalError = console.error
  console.error = (message) => logged.push(message)
  try {
    const f = fixture(
      async () => ({ hash: actualHash, status: 'success' }),
      undefined,
      () => { throw new Error('toast host failed') },
    )
    assert.equal(await f.start(scope, async () => hash), actualHash)
    assert.deepEqual(f.confirmed, [scope])
    assert.equal(f.terminal.length, 1)
    assert.equal(f.terminal[0].status, 'success')
    assert.equal(f.isBusy(), false)
    assert.match(logged[0], /terminal outcome observer failed/)
  } finally {
    console.error = originalError
  }
})

test('lifecycle: a throwing terminal observer does not skip different-replacement invalidation', async () => {
  const logged = []
  const originalError = console.error
  console.error = (message) => logged.push(message)
  try {
    const f = fixture(
      async () => ({ hash: actualHash, status: 'replaced', receiptStatus: 'success' }),
      undefined,
      () => { throw new Error('toast host failed') },
    )
    await assert.rejects(f.start(scope, async () => hash), /different transaction replaced/)
    assert.equal(f.terminal.length, 1)
    assert.equal(f.terminal[0].status, 'failure')
    assert.equal(f.confirmed.length, 0)
    assert.equal(f.invalidations(), 1)
    assert.equal(f.isBusy(), false)
    assert.match(logged[0], /terminal outcome observer failed/)
  } finally {
    console.error = originalError
  }
})
