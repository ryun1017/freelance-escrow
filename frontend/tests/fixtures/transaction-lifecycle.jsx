import { act, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { TransactionReceiptNotFoundError } from 'viem'
import App from '../../src/App'
import { setTransactionRpc } from './transaction-rpc'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const client = '0x' + '1'.repeat(40)
const freelancer = '0x' + '2'.repeat(40)
const arbiter = '0x' + '3'.repeat(40)
const local = '0x7a69'
const hash = '0x' + 'a'.repeat(64)
const finalHash = '0x' + 'b'.repeat(64)
const scenarios = []

function check(condition, message) {
  if (!condition) throw new Error(message)
}

function deferred() {
  let resolve
  let reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

function scenario(name, run) { scenarios.push({ name, run }) }

const operations = [
  ['create', client, 0, 'Create On-Chain Agreement', 'createAgreement'],
  ['evidence', freelancer, 0, 'Submit Evidence On-Chain', 'submitMilestoneEvidence'],
  ['approve', client, 1, 'Approve & Pay On-Chain', 'approveMilestone'],
  ['raise', client, 1, 'Raise Dispute On-Chain', 'raiseDispute'],
  ['resolve', arbiter, 3, 'Confirm Resolution On-Chain', 'resolveDispute'],
  ['cancel', client, 0, 'Confirm Cancellation On-Chain', 'cancelAndRefund'],
]

async function runScenario({ name, run }) {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const state = { account: client, chain: local, milestone: 0, released: 0n }
  const listeners = new Map()
  const sends = []
  const simulations = []
  const receipts = []
  const details = []
  const timelines = []
  let dashboardReads = 0
  const blockHash = '0x' + 'c'.repeat(64)
  const sentIdentity = () => {
    const { from, to, data: input, value = '0x0' } = sends.at(-1).transaction
    return { from, to, input, value: BigInt(value), nonce: 3, hash }
  }

  window.ethereum = {
    async request({ method, params }) {
      if (method === 'eth_accounts') return [state.account]
      if (method === 'eth_chainId') return state.chain
      if (method === 'eth_sendTransaction') {
        const prompt = { transaction: params[0], ...deferred() }
        sends.push(prompt)
        return prompt.promise
      }
      throw new Error(`Unexpected provider method: ${method}`)
    },
    on(event, callback) { listeners.set(event, callback) },
    removeListener(event, callback) {
      if (listeners.get(event) === callback) listeners.delete(event)
    },
  }
  globalThis.fetch = () => { throw new Error('External fetch was not mocked') }

  setTransactionRpc({
    async dashboard() {
      dashboardReads += 1
      return [1, 2].map((id) => ({
        id, title: `Agreement ${id}`, freelancer, status: 'ACTIVE',
        depositedWei: 2n * 10n ** 18n, releasedWei: id === 1 ? state.released : 0n, refundedWei: 0n,
        totalMilestones: 1, completedMilestones: 0,
      }))
    },
    async detail(id) {
      details.push(id)
      return {
        id, title: `Agreement ${id}`, client, freelancer, arbiter, status: 'ACTIVE',
        totalDepositedEth: '2', totalReleasedEth: '0', totalRefundedEth: '0',
        milestones: [{ id: 0, title: 'Milestone 1', amountEth: '1', evidenceCID: '', disputeReason: '',
          status: ['PENDING', 'SUBMITTED', 'PAID', 'DISPUTED'][state.milestone] }],
      }
    },
    async timeline(id) { timelines.push(id); return [] },
    async readContract() {
      return [{ client, freelancer, arbiter, state: 0, totalDeposited: 2n * 10n ** 18n,
        totalReleased: 0n, totalRefunded: 0n }, [{ state: state.milestone, amount: 10n ** 18n }]]
    },
    async simulateContract(request) {
      simulations.push(request)
      if (state.simulation) await state.simulation.promise
      return { request }
    },
    getBlockNumber: async () => state.head ?? 20n,
    getTransaction: (options) => state.receiptRpc?.getTransaction?.(options) ?? sentIdentity(),
    getBlock: ({ blockNumber, ...options }) => state.receiptRpc?.getBlock?.({ blockNumber, ...options }) ?? ({
      hash: blockHash, number: blockNumber,
      transactions: (state.canonicalTransactions ?? [sentIdentity()]).map((tx) => ({ ...tx, blockNumber, blockHash })),
    }),
    async getTransactionReceipt(options) {
      if (state.receiptRpc?.getTransactionReceipt) return state.receiptRpc.getTransactionReceipt(options)
      throw new TransactionReceiptNotFoundError(options)
    },
    waitForTransactionReceipt(options, client) {
      const receipt = { options, client, ...deferred() }
      receipts.push(receipt)
      return receipt.promise
    },
  })

  const update = (fn) => act(async () => { fn() })
  const text = () => container.textContent
  const buttons = (label) => [...container.querySelectorAll('button')].filter((item) => item.textContent === label)
  const button = (label, index = 0) => {
    const match = buttons(label)[index]
    check(match, `Missing button: ${label} [${index}]`)
    return match
  }
  const click = (label, index) => update(() => button(label, index).click())
  const input = (selector, value, index = 0) => {
    const element = container.querySelectorAll(selector)[index]
    check(element, `Missing input: ${selector}`)
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value').set.call(element, value)
    element.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const start = async (operation, strict = false) => {
    const [type, account, milestone] = operation
    state.account = account
    state.milestone = milestone
    await update(() => root.render(strict ? <StrictMode><App /></StrictMode> : <App />))
    if (type === 'create') {
      await click('Create Agreement')
      await update(() => {
        input('[placeholder="Website Development"]', 'Test escrow')
        input('[placeholder="0x..."]', freelancer)
        input('[placeholder="0x..."]', arbiter, 1)
        input('[placeholder="Milestone Title"]', 'Proof')
        input('[placeholder="ETH Amount"]', '1')
      })
      return
    }
    await click('View Details')
    if (type === 'evidence') await update(() => input('#evidence-cid-1-0', 'demo-cid'))
    if (type === 'raise') await update(() => input('#dispute-reason-1-0', 'Evidence needs review'))
    if (type === 'resolve') await click('Pay Freelancer')
    if (type === 'cancel') await click('Cancel Agreement')
  }
  const broadcast = () => update(() => sends.at(-1).resolve(hash))
  const mined = (status = 'success') => update(() => receipts.at(-1).resolve({ transactionHash: hash, status, blockNumber: 20n, blockHash }))
  const emit = (event, value) => update(() => {
    if (event === 'accountsChanged') [state.account] = value
    if (event === 'chainChanged') state.chain = value
    listeners.get(event)?.(value)
  })
  const replacement = (reason, changes) => update(() => {
    const current = receipts.at(-1)
    const original = sentIdentity()
    const replacement = { ...original, ...changes, hash: finalHash }
    state.canonicalTransactions = [replacement]
    const transactionReceipt = { transactionHash: finalHash, status: 'success', blockNumber: 20n, blockHash }
    current.options.onReplaced({ reason, replacedTransaction: original,
      transaction: replacement, transactionReceipt })
    current.resolve(transactionReceipt)
  })

  try {
    await run({
      container, state, sends, simulations, receipts, details, timelines, update, start, click, button, input, text,
      broadcast, mined, emit, replacement, sentIdentity, blockHash, dashboardReads: () => dashboardReads,
      toast: (type) => container.querySelector(`.escrow-toast-${type}`)?.textContent,
      pending: () => container.querySelector('[aria-label="Pending escrow transaction"]')?.textContent,
    })
    return { name, pass: true }
  } catch (error) {
    return { name, pass: false, error: `${error}\n${text().slice(-1100)}` }
  } finally {
    await update(() => root.unmount())
    delete window.ethereum
    container.remove()
  }
}

for (const operation of operations) {
  const [name, account, , label, functionName] = operation
  scenario(`${name}: real form serializes double-click and follows wallet broadcast through receipt`, async (f) => {
    await f.start(operation, name === 'create')
    await f.update(() => {
      const submit = f.button(label)
      submit.click()
      submit.click()
    })
    check(f.sends.length === 1 && f.simulations.length === 1, 'Expected exactly one simulation and send')
    check(f.simulations[0].functionName === functionName && f.sends[0].transaction.from === account, 'Wrong operation or account')
    check(f.pending().includes('MetaMask') && f.receipts.length === 0, 'The wallet prompt did not hold the lock')
    const dashboardBefore = f.dashboardReads()
    await f.broadcast()
    check(f.pending().includes(hash) && f.receipts.length === 1, 'The broadcast hash was not retained')
    await f.mined()
    check(!f.pending() && f.toast('success'), 'Confirmation did not release the lock and notify the form')
    check(f.dashboardReads() === dashboardBefore + 1, 'Confirmation did not invalidate Dashboard')
  })
}

scenario('different writes started in the same tick share one synchronous lock', async (f) => {
  await f.start(operations[2])
  await f.update(() => f.input('#dispute-reason-1-0', 'Reason for dispute'))
  await f.update(() => {
    f.button('Approve & Pay On-Chain').click()
    f.button('Raise Dispute On-Chain').click()
  })
  check(f.sends.length === 1 && f.simulations[0].functionName === 'approveMilestone', 'An overlapping operation was sent')
  check(f.button('Raise Dispute On-Chain').disabled, 'Other write controls remained enabled')
})

scenario('navigation remounts a locked form; confirmation refreshes data without notifying an unrelated agreement', async (f) => {
  await f.start(operations[2])
  await f.click('Approve & Pay On-Chain')
  await f.broadcast()
  await f.click('Back to Dashboard')
  await f.click('View Details')
  check(f.button('Processing Payment...').disabled, 'The remounted form lost the lock')
  await f.click('Back to Dashboard')
  await f.click('View Details', 1)
  check(f.button('Approve & Pay On-Chain').disabled, 'The second agreement could send while pending')
  const otherReads = f.details.filter((id) => id === 2).length
  f.state.released = 10n ** 18n
  await f.mined()
  check(!f.toast('success') && f.details.filter((id) => id === 2).length === otherReads, 'Old form notified or refreshed the wrong detail')
  await f.click('Back to Dashboard')
  check(f.container.querySelector('.escrow-balance-track').getAttribute('aria-label').includes('Released 1 ETH'), 'Balance Bar did not refresh')
  await f.click('View Details')
  check(f.details.at(-1) === 1 && f.timelines.at(-1) === 1 && !f.button('Approve & Pay On-Chain').disabled, 'Return did not read the correct Agreement or clear pending')
})

scenario('account, network and disconnect/reconnect changes cannot resurrect or duplicate a pending write', async (f) => {
  await f.start(operations[1])
  await f.click('Submit Evidence On-Chain')
  await f.broadcast()
  await f.emit('accountsChanged', [client])
  check(f.pending().includes(hash) && f.button('Cancel Agreement').disabled, 'Account switch lost the lock')
  await f.emit('chainChanged', '0x1')
  check(f.text().includes('Agreement transactions are disabled') && f.pending().includes(hash), 'Wrong network lost the lock or enabled writes')
  await f.emit('disconnect', { code: 4900 })
  check(f.pending().includes(hash), 'Disconnect cleared pending')
  f.state.chain = local
  await f.emit('connect', { chainId: local })
  check(f.button('Cancel Agreement').disabled, 'Reconnect allowed a duplicate write')
  await f.mined()
  check(f.sends.length === 1 && !f.toast('success') && !f.pending(), 'Old context received transaction feedback or resent')
})

scenario('MetaMask rejection shows a scoped error and frees the write lock', async (f) => {
  await f.start(operations[2])
  await f.click('Approve & Pay On-Chain')
  await f.update(() => f.sends[0].reject(Object.assign(new Error('User rejected'), { code: 4001 })))
  check(f.toast('error').includes('cancelled in MetaMask') && f.receipts.length === 0 && !f.pending(), 'Rejection was not handled before broadcast')
  await f.click('Approve & Pay On-Chain')
  check(f.sends.length === 2, 'A new explicit write did not work after rejection')
})

scenario('receipt timeout shows uncertainty; manual retry checks the same hash and accepts a verified Speed Up', async (f) => {
  await f.start(operations[2])
  await f.click('Approve & Pay On-Chain')
  await f.broadcast()
  await f.update(() => f.receipts[0].reject(new Error('Receipt timeout')))
  check(f.pending().includes('Receipt unavailable') && !f.toast('error') && !f.toast('success'), 'Timeout was reported as a terminal result')
  const receiptHashes = []
  f.state.canonicalTransactions = [{ ...f.sentIdentity(), hash: finalHash, gasPrice: 9n }]
  f.state.receiptRpc = {
    async getTransactionReceipt({ hash: requested }) {
      receiptHashes.push(requested)
      if (requested === hash) throw new TransactionReceiptNotFoundError({ hash })
      return { transactionHash: finalHash, blockNumber: 20n, blockHash: f.blockHash, status: 'success' }
    },
  }
  await f.click('Check Receipt Again')
  check(f.sends.length === 1 && f.receipts.length === 1 && receiptHashes.join() === [hash, finalHash].join(), 'Retry resent or did not check the original and replacement hashes')
  check(f.toast('success') && f.text().includes(finalHash) && !f.pending(), 'Speed Up did not report the mined hash')
})

scenario('R10: recovered replacement refreshes the initiating Agreement and shows the mined hash', async (f) => {
  await f.start(operations[2])
  await f.click('Approve & Pay On-Chain')
  await f.broadcast()
  const { from, to, data: input, value = '0x0' } = f.sends[0].transaction
  const original = { from, to, input, value: BigInt(value), nonce: 3, hash }
  const mined = { ...original, hash: finalHash }
  const blockHash = '0x' + 'c'.repeat(64)
  const calls = []
  f.state.receiptRpc = {
    getTransaction: async () => original,
    async getBlock({ blockNumber }) {
      calls.push(blockNumber)
      return { hash: blockHash, number: blockNumber,
        transactions: blockNumber === 20n ? [{ ...mined, blockNumber, blockHash }] : [] }
    },
    async getTransactionReceipt({ hash: requested }) {
      check(requested === finalHash, 'Recovery did not read the observed replacement hash')
      return { transactionHash: finalHash, blockHash, blockNumber: 20n, status: 'success' }
    },
  }
  const initial = f.receipts[0]
  await act(async () => {
    await initial.client.getTransaction({ hash })
    await initial.client.getBlock({ blockNumber: 20n, includeTransactions: true })
    initial.reject(new Error('RPC failed before onReplaced'))
  })
  check(f.pending().includes('Receipt unavailable'), 'Missing unresolved transaction state')
  await f.click('Check Receipt Again')
  check(f.sends.length === 1 && f.receipts.length === 1 && calls.join() === '20,20', 'Recovery resent or relied on a new polling attempt')
  check(!f.pending() && f.toast('success') && f.text().includes(finalHash), 'Recovery did not settle in the initiating form')
  check(f.dashboardReads() === 2 && f.details.join() === '1,1' && f.timelines.join() === '1,1', 'Recovery did not refresh the correct Agreement')
})

scenario('R10b: an inconsistent canonical receipt keeps the form locked and silent until retry', async (f) => {
  await f.start(operations[2])
  await f.click('Approve & Pay On-Chain')
  await f.broadcast()
  const before = f.dashboardReads()
  const initial = f.receipts[0]
  const original = f.sentIdentity()
  const mined = { ...original, hash: finalHash }
  f.state.canonicalTransactions = [mined]
  const wrongReceipt = { transactionHash: finalHash, blockNumber: 20n, blockHash: '0x' + 'd'.repeat(64), status: 'success' }
  await f.update(() => {
    initial.options.onReplaced({ reason: 'repriced', replacedTransaction: original, transaction: mined, transactionReceipt: wrongReceipt })
    initial.resolve(wrongReceipt)
  })
  check(f.pending().includes('Receipt unavailable') && f.button('Processing Payment...').disabled, 'Receipt disagreement released the lock')
  check(!f.toast('success') && !f.toast('error') && f.dashboardReads() === before, 'Unverified receipt changed UI outcome')
  f.state.receiptRpc = { getTransactionReceipt: async () => ({ ...wrongReceipt, blockHash: f.blockHash }) }
  await f.click('Check Receipt Again')
  check(!f.pending() && f.toast('success') && f.text().includes(finalHash), 'Consistent retry did not settle')
  check(f.sends.length === 1 && f.dashboardReads() === before + 1, 'Retry sent again or refreshed more than once')
})

for (const [outcome, message, finish] of [
  ['cancelled', 'cancelled on-chain', (f) => f.replacement('cancelled', { to: client, input: '0x', value: 0n })],
  ['replaced', 'different transaction replaced', (f) => f.replacement('replaced', { input: '0x5678' })],
  ['reverted', 'reverted on-chain', (f) => f.mined('reverted')],
]) {
  scenario(`${outcome} shows a scoped error, releases pending and never triggers a success refresh`, async (f) => {
    await f.start(operations[2])
    const before = f.dashboardReads()
    await f.click('Approve & Pay On-Chain')
    await f.broadcast()
    await finish(f)
    check(f.toast('error')?.includes(message) && !f.toast('success'), 'Incorrect terminal feedback')
    check(!f.pending() && f.dashboardReads() === before && f.details.length === 1 && f.timelines.length === 1, 'Original escrow action was treated as success')
  })
}

scenario('pending upload excludes evidence submission and cancellation preserves the AbortController guard', async (f) => {
  await f.start(operations[1])
  let signal
  globalThis.fetch = (url, init) => {
    check(url.endsWith('/challenge'), 'Only the mocked challenge request was expected')
    signal = init.signal
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))
  }
  await f.update(() => {
    const input = f.container.querySelector('#evidence-file-1-0')
    const transfer = new DataTransfer()
    transfer.items.add(new File(['fixture'], 'evidence.txt', { type: 'text/plain' }))
    input.files = transfer.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await f.click('Upload to IPFS')
  check(signal && f.button('Submit Evidence On-Chain').disabled && f.sends.length === 0, 'Upload guard did not block escrow submit')
  await f.click('Cancel Upload')
  check(signal.aborted && f.text().includes('Upload cancelled.'), 'Cancel did not abort the upload request')
  await f.update(() => f.input('#evidence-cid-1-0', 'demo-after-cancel'))
  await f.click('Submit Evidence On-Chain')
  check(f.sends.length === 1, 'Manual evidence submission did not recover after upload cancellation')
})

scenario('account change during simulation prevents sending the old wallet request', async (f) => {
  await f.start(operations[2])
  f.state.simulation = deferred()
  await f.click('Approve & Pay On-Chain')
  check(f.pending() && f.sends.length === 0, 'Preflight did not hold pending')
  await f.emit('accountsChanged', [freelancer])
  await f.update(() => f.state.simulation.resolve())
  check(f.sends.length === 0 && !f.pending() && !f.toast('error'), 'Old simulation sent or notified after an account switch')
})

async function run() {
  const results = []
  for (const item of scenarios) results.push(await runScenario(item))
  const bytes = new TextEncoder().encode(JSON.stringify(results))
  document.getElementById('browser-test-results').textContent = btoa(String.fromCharCode(...bytes))
}

void run()
