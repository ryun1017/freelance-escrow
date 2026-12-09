import { act, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { formatEther, TransactionReceiptNotFoundError } from 'viem'
import '../../src/index.css'
import App from '../../src/App'
import { setTransactionRpc } from './transaction-rpc'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const client = '0x' + '1'.repeat(40)
const freelancer = '0x' + '2'.repeat(40)
const arbiter = '0x' + '3'.repeat(40)
const local = '0x7a69'
const hash = '0x' + 'a'.repeat(64)
const finalHash = '0x' + 'b'.repeat(64)
const agreementStates = ['ACTIVE', 'DISPUTED', 'COMPLETED', 'CANCELLED']
const milestoneStates = ['PENDING', 'SUBMITTED', 'PAID', 'DISPUTED', 'REFUNDED']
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

function scenario(name, run, viewportWidth) { scenarios.push({ name, run, viewportWidth }) }

const operations = [
  ['create', client, 0, 'Create On-Chain Agreement', 'createAgreement'],
  ['evidence', freelancer, 0, 'Submit Evidence On-Chain', 'submitMilestoneEvidence'],
  ['approve', client, 1, 'Approve & Pay On-Chain', 'approveMilestone'],
  ['raise', client, 1, 'Raise Dispute On-Chain', 'raiseDispute'],
  ['resolve', arbiter, 3, 'Confirm Resolution On-Chain', 'resolveDispute'],
  ['cancel', client, 0, 'Confirm Cancellation On-Chain', 'cancelAndRefund'],
]

async function runScenario({ name, run, viewportWidth }) {
  let frame
  if (viewportWidth) {
    frame = document.createElement('iframe')
    frame.width = String(viewportWidth)
    frame.height = '1800'
    frame.style.border = '0'
    frame.style.colorScheme = 'dark'
    document.body.append(frame)
    frame.contentDocument.head.append(document.querySelector('[data-fixture-styles]').cloneNode(true))
  }
  const page = frame?.contentDocument ?? document
  const container = page.createElement('div')
  page.body.append(container)
  const root = createRoot(container)
  const state = { account: client, chain: local, agreementState: 0, milestone: 0, deposited: 2n * 10n ** 18n, released: 0n, refunded: 0n }
  const currentMilestoneStates = () => state.milestones ?? [state.milestone]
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
      if (state.dashboardError) throw state.dashboardError
      if (state.dashboardRead) return state.dashboardRead.promise
      if (state.dashboardAgreements) return state.dashboardAgreements
      const ids = state.createdAgreementId ? [1, 2, state.createdAgreementId] : [1, 2]
      return ids.map((id) => {
        const milestones = id === 1 ? currentMilestoneStates() : [0]
        return {
          id, title: id === 1 && state.dashboardTitle ? state.dashboardTitle : `Agreement ${id}`,
          client, freelancer, arbiter, status: id === 1 ? agreementStates[state.agreementState] : 'ACTIVE',
          depositedWei: state.deposited, releasedWei: id === 1 ? state.released : 0n, refundedWei: id === 1 ? state.refunded : 0n,
          totalMilestones: milestones.length, completedMilestones: milestones.filter((status) => status === 2 || status === 4).length,
        }
      })
    },
    async detail(id) {
      details.push(id)
      return {
        id, title: state.detailTitle ?? `Agreement ${id}`, client, freelancer, arbiter, status: agreementStates[state.agreementState],
        depositedWei: state.deposited, releasedWei: state.released, refundedWei: state.refunded,
        totalDepositedEth: formatEther(state.deposited), totalReleasedEth: formatEther(state.released),
        totalRefundedEth: formatEther(state.refunded),
        milestones: currentMilestoneStates().map((status, id) => ({
          id, title: state.milestoneTitle ?? `Milestone ${id + 1}`, amountEth: '1', evidenceCID: state.evidence?.[id] ?? '',
          disputeReason: state.disputeReasons?.[id] ?? '', status: milestoneStates[status],
        })),
      }
    },
    async timeline(id) { timelines.push(id); return id === 1 ? state.events ?? [] : [] },
    async readContract() {
      return [{ client, freelancer, arbiter, state: state.agreementState, totalDeposited: state.deposited,
        totalReleased: state.released, totalRefunded: state.refunded },
      currentMilestoneStates().map((status) => ({ state: status, amount: 10n ** 18n }))]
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
  const mount = (account, strict = false) => {
    state.account = account
    return update(() => root.render(strict ? <StrictMode><App /></StrictMode> : <App />))
  }
  const start = async (operation, strict = false) => {
    const [type, account, milestone] = operation
    state.milestone = milestone
    await mount(account, strict)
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
  const replacement = (reason, changes, { status = 'success', receiptBlockHash = blockHash } = {}) => update(() => {
    const current = receipts.at(-1)
    const original = sentIdentity()
    const replacement = { ...original, ...changes, hash: finalHash }
    state.canonicalTransactions = [replacement]
    const transactionReceipt = { transactionHash: finalHash, status, blockNumber: 20n, blockHash: receiptBlockHash }
    current.options.onReplaced({ reason, replacedTransaction: original,
      transaction: replacement, transactionReceipt })
    current.resolve(transactionReceipt)
  })

  try {
    await run({
      container, state, sends, simulations, receipts, details, timelines, update, mount, start, click, button, input, text,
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
    frame?.remove()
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

scenario('cancelled agreement: pending milestone is closed and read-only for all four roles', async (f) => {
  f.state.agreementState = 3
  f.state.milestones = [0, 0]
  f.state.refunded = 2n * 10n ** 18n
  f.state.events = [{ eventName: 'RefundClaimed', milestoneId: null, transactionHash: hash, logIndex: 0, timestamp: 1 }]
  await f.start(['view', client, 0])

  for (const [role, account] of [['CLIENT', client], ['FREELANCER', freelancer], ['ARBITER', arbiter], ['VISITOR', '0x' + '4'.repeat(40)]]) {
    await f.emit('accountsChanged', [account])
    check(f.text().includes(`Connected Wallet Role: ${role}`), `Wrong role for ${role}`)
    const milestones = f.container.querySelectorAll('article')
    check(milestones.length === 2, 'Cancelled milestones were hidden')
    for (const milestone of milestones) {
      check(milestone.querySelector('.milestone-status')?.textContent === 'Closed by agreement cancellation', `Missing closed status for ${role}`)
      check(!milestone.textContent.includes('PENDING') && !milestone.textContent.includes('REFUNDED'), 'Pending milestone was presented as pending or refunded')
      check(!milestone.querySelector('button, input, textarea'), `Milestone controls are visible to ${role}`)
      check(!/Submit Milestone Evidence|Upload to IPFS|Available Actions/.test(milestone.textContent), `Milestone action copy is visible to ${role}`)
    }
  }
  check(f.text().includes('This agreement was cancelled. Its escrow was refunded to the client, and milestone actions are no longer available.'),
    'Cancellation, refund and action availability are not explained')
  check([...f.container.querySelectorAll('.detail-payment dd')].map((value) => value.textContent).join('|') ===
    '2 ETH|0 ETH|2 ETH|0 ETH',
    'Agreement escrow amounts changed')
  check(!f.container.querySelector('.detail-progress') && f.text().includes('ETH Refunded') &&
    f.container.querySelector('.detail-event code')?.title === hash, 'Cancelled agreement progress or history changed')
  await f.click('Back to Dashboard')
  const card = f.container.querySelector('article')
  check(card.textContent.includes('Settlement StatusCancelled') && !card.querySelector('progress'), 'Cancelled card changed its settlement display')
  check(card.querySelector('.escrow-balance-track')?.getAttribute('aria-label') === 'Locked 0 ETH, Released 0 ETH, Refunded 2 ETH',
    'Dashboard cancelled escrow balances changed')
})

scenario('cancelled agreement: eligibility from non-pending milestone data cannot expose actions', async (f) => {
  f.state.agreementState = 3
  f.state.milestones = [1, 3]
  f.state.refunded = 2n * 10n ** 18n
  f.state.evidence = ['historical-evidence']
  await f.start(['view', client, 0])
  for (const account of [client, freelancer, arbiter]) {
    await f.emit('accountsChanged', [account])
    check(!f.container.querySelector('article button, article input, article textarea'), 'A cancelled milestone exposed write controls')
    check(f.text().includes('historical-evidence'), 'Existing evidence CID was hidden')
  }
})

scenario('disputed agreement: eligible milestone actions, dispute refund status and settled count are preserved', async (f) => {
  f.state.agreementState = 1
  f.state.milestones = [0, 1, 3, 4]
  f.state.deposited = 4n * 10n ** 18n
  f.state.refunded = 10n ** 18n
  await f.start(['view', freelancer, 0])
  const cards = () => [...f.container.querySelectorAll('article')]
  const controls = (index) => [...cards()[index].querySelectorAll('button')].map((button) => button.textContent)
  await f.update(() => {
    f.input('#evidence-cid-1-0', 'new-evidence')
    f.input('#evidence-cid-1-1', 'updated-evidence')
  })
  for (const index of [0, 1]) {
    check(controls(index).includes('Upload to IPFS') && !f.button('Submit Evidence On-Chain', index).disabled,
      'Freelancer lost evidence submission or update on a disputed agreement')
  }
  check(controls(1).includes('Raise Dispute On-Chain') && controls(2).length === 0, 'Freelancer dispute actions changed')
  await f.emit('accountsChanged', [client])
  check(controls(0).length === 0 && controls(1).includes('Approve & Pay On-Chain') &&
    controls(1).includes('Raise Dispute On-Chain') && controls(2).length === 0, 'Client milestone eligibility changed')
  await f.emit('accountsChanged', [arbiter])
  check(controls(1).length === 0 && controls(2).includes('Pay Freelancer') && controls(2).includes('Refund Client'),
    'Arbiter dispute resolution actions changed')
  check(cards()[3].querySelector('.milestone-status')?.textContent === 'REFUNDED' && controls(3).length === 0,
    'Dispute refund status or actions changed')
  await f.click('Back to Dashboard')
  const progress = cards()[0].querySelector('progress')
  check(progress?.value === 1 && progress.max === 4, 'Milestones Settled changed after a dispute refund')
  check(cards()[0].querySelector('.escrow-balance-track')?.getAttribute('aria-label') === 'Locked 3 ETH, Released 0 ETH, Refunded 1 ETH',
    'Dashboard dispute refund balances changed')
})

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

for (const [outcome, message, finish, dashboardRefreshes] of [
  ['cancelled', 'cancelled on-chain', (f) => f.replacement('cancelled', { to: client, input: '0x', value: 0n }), 0],
  ['successful different replacement', 'different transaction replaced', (f) => f.replacement('replaced', { input: '0x5678' }), 1],
  ['reverted different replacement', 'different transaction replaced',
    (f) => f.replacement('replaced', { input: '0x5678' }, { status: 'reverted' }), 0],
  ['reverted original', 'reverted on-chain', (f) => f.mined('reverted'), 0],
]) {
  scenario(`${outcome} shows a scoped error, unlocks and leaves Detail and Timeline untouched`, async (f) => {
    await f.start(operations[2])
    const before = f.dashboardReads()
    await f.click('Approve & Pay On-Chain')
    await f.broadcast()
    await finish(f)
    check(f.toast('error')?.includes(message) && !f.toast('success'), 'Incorrect terminal feedback')
    check(!f.pending() && f.details.length === 1 && f.timelines.length === 1, 'Original escrow action was treated as success')
    check(f.dashboardReads() === before + dashboardRefreshes, 'Wrong number of Dashboard-only refreshes')
  })
}

scenario('UI-24: mined different Create Agreement replacement updates the Dashboard and preserves the draft', async (f) => {
  await f.start(operations[0])
  const before = f.dashboardReads()
  await f.click('Create On-Chain Agreement')
  check(f.pending() && f.dashboardReads() === before, 'Dashboard refreshed while signing')
  await f.broadcast()
  check(f.pending().includes(hash) && f.dashboardReads() === before, 'Dashboard refreshed while confirming')
  f.state.createdAgreementId = 4
  await f.replacement('replaced', { input: '0x5678', value: 2n * 10n ** 18n })
  check(!f.pending() && f.toast('error')?.includes('different transaction replaced') && !f.toast('success'),
    'The original create did not retain its replacement error and unlock')
  for (const [placeholder, value] of [
    ['Website Development', 'Test escrow'], ['Milestone Title', 'Proof'], ['ETH Amount', '1'],
  ]) {
    check(f.container.querySelector(`[placeholder="${placeholder}"]`).value === value, `Draft field changed: ${placeholder}`)
  }
  const addresses = [...f.container.querySelectorAll('[placeholder="0x..."]')].map((field) => field.value)
  check(addresses.join() === [freelancer, arbiter].join(), 'Draft participant addresses changed')
  check(f.dashboardReads() === before + 1 && f.sends.length === 1, 'Dashboard did not refetch exactly once')
  await f.click('Dashboard')
  check([...f.container.querySelectorAll('article h3')].some((heading) => heading.textContent === 'Agreement 4'),
    'The replacement-created agreement was missing without a manual refresh')
})

scenario('UI-24: Check Receipt Again refreshes Dashboard only after a different replacement is verified', async (f) => {
  await f.start(operations[2])
  const before = f.dashboardReads()
  await f.click('Approve & Pay On-Chain')
  await f.broadcast()
  const wrongBlockHash = '0x' + 'd'.repeat(64)
  await f.replacement('replaced', { input: '0x5678' }, { receiptBlockHash: wrongBlockHash })
  check(f.pending().includes('Receipt unavailable') && !f.toast('error') && !f.toast('success') && f.dashboardReads() === before,
    'Invalid initial receipt produced a terminal outcome or refreshed data')

  const receiptHashes = []
  let receiptBlockHash = wrongBlockHash
  f.state.receiptRpc = {
    async getTransactionReceipt({ hash: requested }) {
      receiptHashes.push(requested)
      return { transactionHash: finalHash, blockNumber: 20n, blockHash: receiptBlockHash, status: 'success' }
    },
  }
  await f.click('Check Receipt Again')
  check(f.pending().includes('Receipt unavailable') && f.dashboardReads() === before, 'Invalid retry refreshed the Dashboard')
  receiptBlockHash = f.blockHash
  f.state.createdAgreementId = 4
  await f.update(() => {
    const retry = f.button('Check Receipt Again')
    retry.click()
    retry.click()
  })
  check(!f.pending() && f.toast('error')?.includes('different transaction replaced') && !f.toast('success'),
    'Verified retry changed the original transaction outcome')
  check(f.sends.length === 1 && f.receipts.length === 1 && receiptHashes.join() === [finalHash, finalHash].join(),
    'Retry resent the write or checked the receipt redundantly')
  check(f.dashboardReads() === before + 1 && f.details.length === 1 && f.timelines.length === 1,
    'Verified retry did not refresh only the Dashboard exactly once')
  await f.click('Back to Dashboard')
  check([...f.container.querySelectorAll('article h3')].some((heading) => heading.textContent === 'Agreement 4'),
    'The refreshed snapshot was missing after recovery')
})

scenario('UI-24: a failed Dashboard read leaves the replacement error and write lock settled', async (f) => {
  await f.start(operations[2])
  const before = f.dashboardReads()
  await f.click('Approve & Pay On-Chain')
  await f.broadcast()
  f.state.dashboardError = new Error('Dashboard RPC failed')
  await f.replacement('replaced', { input: '0x5678' })
  check(!f.pending() && f.toast('error')?.includes('different transaction replaced') && !f.toast('success'),
    'Dashboard failure changed the terminal replacement outcome or held the lock')
  check(f.dashboardReads() === before + 1 && f.details.length === 1 && f.timelines.length === 1,
    'Dashboard failure caused a duplicate read or a scoped refresh')
  await f.click('Approve & Pay On-Chain')
  check(f.sends.length === 2, 'A new explicit write was still locked')
  await f.update(() => f.sends[1].reject(Object.assign(new Error('User rejected'), { code: 4001 })))
  await f.click('Back to Dashboard')
  check(f.text().includes('Blockchain error: Dashboard RPC failed'), 'Dashboard read failure was not reported separately')
})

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

scenario('dashboard: scope uses every full participant address and combines with status without changing totals', async (f) => {
  const account = '0x' + 'ab'.repeat(20)
  const uppercase = '0x' + account.slice(2).toUpperCase()
  const lookalike = account.slice(0, 6) + 'cd'.repeat(16) + account.slice(-4)
  const visitor = '0x' + '9'.repeat(40)
  f.state.dashboardAgreements = [
    { status: 'ACTIVE', client: uppercase },
    { status: 'DISPUTED', freelancer: account },
    { status: 'CANCELLED', arbiter: uppercase, refundedWei: 10n ** 18n },
    { status: 'ACTIVE', freelancer: lookalike },
    { status: 'COMPLETED', client: lookalike, releasedWei: 10n ** 18n },
  ].map((overrides, index) => ({
    id: index + 1, title: `Scope agreement ${index + 1}`, client, freelancer, arbiter,
    depositedWei: 10n ** 18n, releasedWei: 0n, refundedWei: 0n,
    totalMilestones: 1, completedMilestones: index === 4 ? 1 : 0, ...overrides,
  }))
  await f.mount(account)
  const cards = () => [...f.container.querySelectorAll('.agreement-card h3')].map((heading) => heading.textContent)
  const count = () => f.container.querySelector('.agreement-count').textContent
  const totals = () => [...f.container.querySelectorAll('.stat-card h3')].map((heading) => heading.textContent).join('|')
  const platformTotals = '5|5 ETH|1 ETH|1 ETH|3 ETH'
  const checkCards = (...ids) => {
    const expected = ids.map((id) => `Scope agreement ${id}`)
    check(cards().join() === expected.join() && count() === `${ids.length} ${ids.length === 1 ? 'agreement' : 'agreements'}`,
      `Expected cards ${expected.join(', ')} and matching count, got ${cards().join(', ')}`)
    check(totals() === platformTotals, 'Agreement filters changed platform statistics')
  }

  check(f.button('All Agreements').getAttribute('aria-pressed') === 'true' &&
    f.button('All statuses').getAttribute('aria-pressed') === 'true', 'Wrong default scope or status')
  checkCards(1, 2, 3, 4, 5)
  await f.click('My Agreements')
  checkCards(1, 2, 3)
  await f.click('Active')
  checkCards(1)
  await f.click('Completed')
  checkCards()
  check(f.text().includes('No agreements match this status.'), 'Missing status-filter empty state')
  await f.click('All Agreements')
  checkCards(5)
  await f.click('All statuses')
  await f.click('My Agreements')
  await f.emit('accountsChanged', [lookalike])
  checkCards(4, 5)
  await f.emit('accountsChanged', [visitor])
  checkCards()
  check(f.text().includes('This wallet is not a participant in any agreement.'), 'Missing visitor empty state')
  await f.click('All Agreements')
  checkCards(1, 2, 3, 4, 5)
  check(f.dashboardReads() === 1, 'Client-side scope triggered a chain read')
})

scenario('dashboard: My Agreements rejects stale context and the hero shares the create network gate', async (f) => {
  await f.mount(client)
  const heroCreate = () => f.container.querySelector('.dashboard-create')
  await f.click('My Agreements')
  check(f.container.querySelectorAll('.agreement-card').length === 2 && !heroCreate().disabled,
    'Verified wallet cannot see its agreements or the create CTA')
  await f.emit('chainChanged', '0x1')
  check(f.text().includes('Switch MetaMask to Hardhat Local to view your agreements.') &&
    !f.container.querySelector('.agreement-card'), 'Wrong-network wallet kept its scoped cards')
  await f.update(() => heroCreate().click())
  check(heroCreate().disabled && f.container.querySelector('h1').textContent === 'Dashboard', 'Wrong network opened the create form')
  await f.click('All Agreements')
  check(f.container.querySelectorAll('.agreement-card').length === 2, 'Wrong network blocked public agreement cards')
  await f.click('My Agreements')
  await f.emit('accountsChanged', [])
  check(heroCreate().disabled && f.text().includes('Connect MetaMask to view your agreements.') &&
    !f.container.querySelector('.agreement-card'), 'Disconnected wallet kept its scoped cards or write access')
  await f.emit('chainChanged', local)
  await f.emit('accountsChanged', [client])
  check(!heroCreate().disabled && f.container.querySelectorAll('.agreement-card').length === 2, 'Valid wallet context was not restored')
  await f.update(() => heroCreate().click())
  check(f.container.querySelector('h1').textContent === 'Create Agreement' && f.container.querySelector('#create-project-title'),
    'Hero CTA did not open the real create form')
})

scenario('dashboard: loading, empty chain and RPC errors show distinct states without fallback data', async (f) => {
  const read = deferred()
  f.state.dashboardRead = read
  await f.mount(client)
  const refresh = () => f.button('Refresh Blockchain Data')
  check(refresh().disabled && f.text().includes('Loading agreements from smart contract...') &&
    !f.container.querySelector('.stat-card, .agreement-card'), 'Loading presented fabricated balances or agreements')
  await f.update(() => read.resolve([]))
  check(!refresh().disabled && f.text().includes('No agreements have been created on-chain yet.') &&
    f.container.querySelector('.agreement-count').textContent === '0 agreements' && !f.container.querySelector('.agreement-card'),
    'An empty chain showed fallback data or the wrong empty state')
  f.state.dashboardError = new Error('Dashboard unavailable')
  await f.click('Refresh Blockchain Data')
  check(f.container.querySelector('[role="alert"]').textContent.includes('Blockchain error: Dashboard unavailable') &&
    !f.container.querySelector('.stat-card, .agreement-card') && !refresh().disabled, 'RPC error was hidden or replaced with fallback data')
  delete f.state.dashboardError
  delete f.state.dashboardRead
  await f.click('Refresh Blockchain Data')
  check(f.container.querySelectorAll('.agreement-card').length === 2 && !f.text().includes('Blockchain error: Dashboard unavailable'),
    'Refresh did not recover the on-chain snapshot')
})

scenario('detail: milestones distinguish valid, legacy and missing evidence plus active and historical disputes', async (f) => {
  const cid = 'bafybeihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku'
  const legacy = 'demo-evidence'
  const invalid = `${cid}/../proof`
  f.state.agreementState = 1
  f.state.milestones = [0, 1, 2, 3, 4]
  f.state.evidence = ['', cid, legacy, invalid, '']
  f.state.disputeReasons = ['', '', 'Original scope was clarified.', 'Review requires a revised delivery.', 'The delivered scope was incomplete.']
  await f.start(['view', arbiter, 0])
  const cards = [...f.container.querySelectorAll('.milestone-card')]
  check(cards.map((card) => card.querySelector('.milestone-status').textContent).join('|') ===
    'PENDING|SUBMITTED|PAID|DISPUTED|REFUNDED', 'Rendered status badges do not match on-chain outcomes')
  const progress = f.container.querySelector('.detail-progress progress')
  check(progress?.value === 2 && progress.max === 5, 'Paid/refunded settlement count is incorrect')
  check(cards[0].textContent.includes('No evidence submitted yet.') &&
    cards[0].textContent.includes('Waiting for the freelancer to submit evidence.'), 'Pending milestone lost evidence/action guidance')
  const link = cards[1].querySelector('.detail-evidence a')
  check(link?.href === `https://gateway.pinata.cloud/ipfs/${cid}` && link.target === '_blank' &&
    link.rel === 'noopener noreferrer', 'Valid evidence lost its safe IPFS link')
  for (const [index, evidence] of [[2, legacy], [3, invalid]]) {
    const section = cards[index].querySelector('.detail-evidence')
    check(section.textContent.includes(evidence) && !section.querySelector('a') &&
      section.textContent.includes('No valid IPFS link is available.'), 'Legacy/invalid evidence was hidden or linked')
  }
  for (const index of [2, 4]) {
    check(cards[index].querySelector('.detail-dispute h5')?.textContent === 'Historical dispute reason' &&
      cards[index].textContent.includes(f.state.disputeReasons[index]) && !cards[index].querySelector('.detail-milestone-action'),
      'A resolved dispute retained active messaging or actions')
  }
  check(cards[3].querySelector('.detail-dispute h5')?.textContent === 'Active dispute' &&
    cards[3].textContent.includes(f.state.disputeReasons[3]) &&
    [...cards[3].querySelectorAll('button')].map((button) => button.textContent).join('|') === 'Pay Freelancer|Refund Client',
    'Active dispute lost its reason or arbiter actions')
})

function luminance(color) {
  const channels = color.match(/\d+(?:\.\d+)?/g).slice(0, 3).map((channel) => {
    const value = Number(channel) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
}

for (const width of [1440, 1024, 768, 390]) {
  scenario(`shell: ${width}px stays responsive and light with dark OS preference`, async (f) => {
    const page = f.container.ownerDocument
    const view = page.defaultView
    const get = (selector) => {
      const element = f.container.querySelector(selector)
      check(element, `Missing shell element: ${selector}`)
      return element
    }
    const style = (element, pseudo) => view.getComputedStyle(element, pseudo)
    const checkContrast = (selector, surface, pseudo) => {
      const levels = [luminance(style(get(selector), pseudo).color), luminance(style(get(surface)).backgroundColor)]
      const ratio = (Math.max(...levels) + 0.05) / (Math.min(...levels) + 0.05)
      check(ratio >= 4.5, `${selector} contrast is ${ratio.toFixed(2)}:1`)
    }
    const checkFit = (screen) => {
      check(page.documentElement.scrollWidth <= page.documentElement.clientWidth, `${screen} overflows at ${width}px`)
    }

    f.state.evidence = ['bafybeihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku']
    f.state.dashboardTitle = 'Long project title ' + 'escrow'.repeat(15)
    f.state.detailTitle = 'Agreement with a long project title ' + 'escrow'.repeat(12)
    f.state.milestoneTitle = 'Milestone with a long title ' + 'deliverable'.repeat(8)
    f.state.milestones = [1, 3]
    f.state.disputeReasons = ['', 'Delivery requires ' + 'clarification'.repeat(26)]
    f.state.events = [{ eventName: 'DisputeRaised', milestoneId: 1, transactionHash: hash, blockNumber: 4n, logIndex: 0, timestamp: 1 }]
    await f.start(operations[2])
    check(view.innerWidth === width, `Fixture viewport was ${view.innerWidth}px instead of ${width}px`)
    check(view.matchMedia('(prefers-color-scheme: dark)').matches, 'Fixture did not emulate a dark color scheme')
    check(style(page.documentElement).colorScheme === 'light' &&
      style(page.documentElement).backgroundColor === 'rgb(248, 250, 252)', 'Dark preference changed the design theme')
    check(get('h1').textContent === 'Agreement #1' && get('.milestone-card').textContent.includes(f.state.evidence[0]),
      'Detail title or evidence is missing')
    check(get('nav [aria-current="location"]').textContent === 'Dashboard', 'Detail lost its current navigation section')
    checkContrast('.milestone-card h4', '.milestone-card')
    checkContrast('.milestone-card a', '.milestone-card')
    checkContrast('textarea', 'textarea', '::placeholder')
    const milestoneList = get('.detail-work').getBoundingClientRect()
    const participants = get('.detail-participants').getBoundingClientRect()
    check(width === 1440 ? participants.left >= milestoneList.right : participants.top >= milestoneList.bottom,
      'Participants did not move between desktop and narrow layouts')
    check(get('.detail-event code').title === hash && get('.detail-dispute').textContent.includes(f.state.disputeReasons[1]),
      'Long dispute reason or transaction hash was lost')
    const reason = get('textarea')
    reason.focus()
    check(reason.matches(':focus-visible') && style(reason).outlineStyle === 'solid', 'Text field lacks a visible focus ring')
    checkFit('Agreement Detail')

    await f.click('Approve & Pay On-Chain')
    await f.broadcast()
    check(get('.transaction-banner code').textContent === hash, 'Pending hash is missing')
    checkContrast('.transaction-banner p', '.transaction-banner')
    checkFit('Transaction banner')
    await f.mined('reverted')
    checkContrast('.escrow-toast p', '.escrow-toast')
    checkFit('Error notification')

    await f.click('Back to Dashboard')
    const nav = get('nav[aria-label="Main navigation"]')
    const menu = f.button('Menu')
    const sidebar = get('.app-sidebar').getBoundingClientRect()
    const main = get('main').getBoundingClientRect()
    check(width > 900 ? sidebar.width >= 220 && sidebar.width <= 240 && main.left >= sidebar.right
      : main.top >= sidebar.bottom, 'Shell columns did not respond to the viewport')
    check(nav.querySelector('[aria-current="page"]').textContent === 'Dashboard', 'Dashboard active state is missing')
    checkContrast('.stat-card p', '.stat-card')
    checkContrast('.wallet-network .status-badge', '.wallet-network .status-badge')
    const columns = style(get('.agreement-grid')).gridTemplateColumns.split(' ').length
    check(columns === (width === 1440 ? 3 : width === 390 ? 1 : 2), 'Dashboard grid used the wrong column count')
    const actions = [...f.container.querySelectorAll('.view-details-button')].map((button) => button.getBoundingClientRect())
    if (columns > 1) check(actions[0].top === actions[1].top, 'Actions in a card row did not align')
    checkFit('Dashboard')

    if (width === 390) {
      check(style(nav).display === 'none' && menu.getAttribute('aria-expanded') === 'false', 'Mobile menu started open')
      await f.click('Menu')
      check(style(nav).display !== 'none' && menu.getAttribute('aria-expanded') === 'true', 'Mobile menu did not expose navigation')
    } else {
      check(style(nav).display !== 'none' && style(menu).display === 'none', 'Persistent navigation is unavailable')
    }

    await f.click('Create Agreement')
    check(get('h1').textContent === 'Create Agreement', 'Create page did not open')
    check(nav.querySelector('[aria-current="page"]').textContent === 'Create Agreement', 'Create active state is missing')
    if (width === 390) check(page.activeElement === menu && style(nav).display === 'none', 'Mobile menu did not close and restore focus')
    const project = get('#create-project-title')
    check(project.labels[0]?.textContent === 'Project Title', 'Create field label is not associated')
    checkContrast('.create-agreement .field-hint', '.create-agreement')
    checkContrast('#create-project-title', '#create-project-title', '::placeholder')
    checkContrast('.create-form-actions .button-primary', '.create-form-actions .button-primary')
    checkFit('Create Agreement')
  }, width)
}

async function run() {
  const results = []
  for (const item of scenarios) results.push(await runScenario(item))
  const bytes = new TextEncoder().encode(JSON.stringify(results))
  document.getElementById('browser-test-results').textContent = btoa(String.fromCharCode(...bytes))
}

void run()
