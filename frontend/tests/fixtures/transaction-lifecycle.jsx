import { act, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { formatEther, TransactionReceiptNotFoundError } from 'viem'
import '../../src/index.css'
import App from '../../src/App'
import { shouldClearConfirmedCreateAgreementDraft } from '../../src/utils/createAgreementDraftIdentity'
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

function scenario(name, run, viewportWidth, viewportHeight) {
  scenarios.push({ name, run, viewportWidth, viewportHeight })
}

const operations = [
  ['create', client, 0, 'Create On-Chain Agreement', 'createAgreement'],
  ['evidence', freelancer, 0, 'Submit Evidence On-Chain', 'submitMilestoneEvidence'],
  ['approve', client, 1, 'Approve & Pay On-Chain', 'approveMilestone'],
  ['raise', client, 1, 'Raise Dispute On-Chain', 'raiseDispute'],
  ['resolve', arbiter, 3, 'Confirm Resolution On-Chain', 'resolveDispute'],
  ['cancel', client, 0, 'Confirm Cancellation On-Chain', 'cancelAndRefund'],
]
const operationNames = {
  create: 'Create agreement',
  evidence: 'Submit evidence',
  approve: 'Approve milestone',
  raise: 'Raise dispute',
  resolve: 'Resolve dispute',
  cancel: 'Cancel and refund',
}
const successMessages = {
  create: 'Agreement created successfully on Hardhat Local! Transaction confirmed.',
  evidence: 'Evidence submitted successfully! Transaction confirmed.',
  approve: 'Milestone approved and payment confirmed!',
  raise: 'Dispute raised successfully! Transaction confirmed.',
  resolve: 'Dispute resolved! Payment released to Freelancer.',
  cancel: 'Agreement cancelled successfully! Escrow refunded to Client.',
}

async function runScenario({ name, run, viewportWidth, viewportHeight }) {
  let frame
  if (viewportWidth) {
    frame = document.createElement('iframe')
    frame.width = String(viewportWidth)
    frame.height = String(viewportHeight ?? 1800)
    frame.style.border = '0'
    frame.style.colorScheme = 'dark'
    document.body.append(frame)
    frame.contentDocument.head.append(document.querySelector('[data-fixture-styles]').cloneNode(true))
  }
  const page = frame?.contentDocument ?? document
  const container = page.createElement('div')
  page.body.append(container)
  const root = createRoot(container)
  const state = {
    account: client, chain: local, agreementState: 0, milestone: 0,
    deposited: 2n * 10n ** 18n, released: 0n, refunded: 0n,
    confirmResult: true, confirmMessages: [],
  }
  const originalConfirm = window.confirm
  window.confirm = (message) => {
    state.confirmMessages.push(message)
    return state.confirmResult
  }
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
          id, title: state.milestoneTitle ?? `Milestone ${id + 1}`,
          amountEth: state.milestoneAmounts?.[id] ?? '1', evidenceCID: state.evidence?.[id] ?? '',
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
      toast: (type) => container.querySelector(`.global-transaction-toast-host .escrow-toast-${type}`)?.textContent,
      transactionToastCount: (type) =>
        container.querySelectorAll(`.global-transaction-toast-host .escrow-toast-${type}`).length,
      pending: () => container.querySelector('[aria-label="Pending escrow transaction"]')?.textContent,
      pendingHash: () => container.querySelector('.transaction-banner-hash .detail-copy-line code')?.title,
    })
    return { name, pass: true }
  } catch (error) {
    return { name, pass: false, error: `${error}\n${text().slice(-1100)}` }
  } finally {
    await update(() => root.unmount())
    delete window.ethereum
    window.confirm = originalConfirm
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
    const formStatus = f.container.querySelector('.create-action-message, .action-status')
    check(f.pending().includes('Preparing / signing') &&
      f.pending().includes('Your wallet may ask you to approve it.') &&
      f.container.querySelector('.transaction-banner-wallet .detail-copy-line code')?.title === account &&
      formStatus?.textContent.includes('Preparing transaction') &&
      f.receipts.length === 0,
    'The form did not reflect the coordinator preparation/signing phase')
    const dashboardBefore = f.dashboardReads()
    await f.broadcast()
    check(f.pending().includes('Confirming ·') &&
      f.pending().includes('Transaction submitted. Waiting for on-chain confirmation.') &&
      f.pendingHash() === hash &&
      formStatus?.textContent.includes('Transaction submitted') &&
      f.receipts.length === 1,
    'The form or banner did not follow the confirming phase and original hash')
    await f.update(() => f.receipts.at(-1).reject(new Error('Receipt timeout')))
    check(f.pending().includes('Receipt unverified') &&
      f.pending().includes('final outcome is not yet verified') &&
      formStatus?.textContent.includes('final outcome is not yet verified') &&
      f.transactionToastCount('success') === 0 && f.transactionToastCount('error') === 0 &&
      f.button('Check Receipt Again'),
    'The form or banner did not follow the unverified receipt phase')
    f.state.receiptRpc = {
      async getTransactionReceipt({ hash: requested }) {
        return { transactionHash: requested, status: 'success', blockNumber: 20n, blockHash: f.blockHash }
      },
    }
    await f.click('Check Receipt Again')
    check(!f.pending() && f.toast('success') && f.sends.length === 1,
      'Verified receipt recovery did not settle without resending the operation')
    check(f.transactionToastCount('success') === 1 &&
      f.toast('success').includes(operationNames[name]) &&
      f.toast('success').includes(successMessages[name]) &&
      f.toast('success').includes('Original network: Hardhat Local (31337)'),
    'Terminal outcome was not delivered once with its original transaction context')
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

scenario('evidence: IPFS upload and on-chain submission remain separate with manual CID validation', async (f) => {
  const validCid = 'bafybeihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku'
  await f.start(operations[1])
  const panel = f.container.querySelector('.evidence-action-panel')
  const fileInput = panel.querySelector('input[type="file"]')
  const cidInput = panel.querySelector('#evidence-cid-1-0')
  check(panel.querySelectorAll('.action-step').length === 2 &&
    panel.querySelectorAll('.action-step-heading h5')[0].textContent === 'Upload to IPFS' &&
    panel.querySelectorAll('.action-step-heading h5')[1].textContent === 'Submit Evidence On-Chain',
    'Evidence upload and on-chain submission do not have separate steps')
  check(fileInput.labels[0]?.textContent === 'Select Evidence File' &&
    fileInput.accept === '.txt,.pdf,.png,.jpg,.jpeg,.json,.zip' &&
    fileInput.getAttribute('aria-describedby') === 'evidence-file-1-0-help' &&
    panel.textContent.includes('Max 10 MiB') &&
    panel.textContent.includes('does not submit evidence to the Smart Contract'),
    'Evidence file restrictions or upload/submission guidance changed')
  check(cidInput.labels[0]?.textContent === 'Evidence CID',
    'Evidence CID input is no longer labelled')
  check(f.sends.length === 0, 'Opening evidence actions submitted a transaction')

  await f.update(() => f.input('#evidence-cid-1-0', 'x'.repeat(129)))
  check(cidInput.getAttribute('aria-invalid') === 'true' &&
    panel.querySelector('#evidence-cid-1-0-error').textContent.includes('128 UTF-8 bytes') &&
    f.button('Submit Evidence On-Chain').disabled,
    'Overlong manual CID did not receive validation feedback')
  await f.update(() => f.input('#evidence-cid-1-0', validCid))
  check(!f.button('Submit Evidence On-Chain').disabled &&
    panel.querySelector('.evidence-gateway-link a')?.href === `https://gateway.pinata.cloud/ipfs/${validCid}`,
    'A valid manually entered CID did not produce its safe evidence link')

  await f.update(() => {
    const transfer = new DataTransfer()
    transfer.items.add(new File(['fixture'], 'proof.txt', { type: 'text/plain' }))
    fileInput.files = transfer.files
    fileInput.dispatchEvent(new Event('change', { bubbles: true }))
  })
  check(panel.textContent.includes('Selected file: proof.txt') &&
    panel.querySelector('#evidence-cid-1-0').value === '' &&
    f.button('Upload to IPFS').disabled === false,
    'File selection did not display its information or clear the previous CID')
  const requests = []
  const signature = `0x${'1'.repeat(130)}`
  const originalRequest = window.ethereum.request.bind(window.ethereum)
  window.ethereum.request = async (request) => {
    if (request.method === 'personal_sign') return signature
    return originalRequest(request)
  }
  globalThis.fetch = async (url, init) => {
    if (init?.body instanceof FormData) {
      requests.push({ url, init })
      return new Response(JSON.stringify({ data: { cid: validCid } }), {
        status: 200, headers: { 'Content-Type': 'application/json' },
      })
    }

    const body = JSON.parse(init.body)
    requests.push({ url, init, body })
    const response = url.endsWith('/challenge')
      ? { nonce: 'fixture-nonce', message: 'Fixture evidence upload challenge' }
      : { url: 'https://uploads.pinata.cloud/fixture-signed-url' }
    return new Response(JSON.stringify(response), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    })
  }
  const uploadSucceeded = () =>
    cidInput.value === validCid &&
    panel.textContent.includes('File uploaded to IPFS successfully! CID is ready.')
  const uploadCompletion = new Promise((resolve, reject) => {
    const observer = new MutationObserver(() => {
      if (uploadSucceeded()) {
        observer.disconnect()
        clearTimeout(timeout)
        resolve()
      }
    })
    const timeout = setTimeout(() => {
      observer.disconnect()
      reject(new Error('Timed out waiting for the uploaded Evidence CID.'))
    }, 5000)
    observer.observe(panel, { childList: true, subtree: true, characterData: true })
    if (uploadSucceeded()) {
      observer.disconnect()
      clearTimeout(timeout)
      resolve()
    }
  })
  await f.click('Upload to IPFS')
  await uploadCompletion
  await act(async () => {})
  check(requests.length === 3 &&
    requests[0].url.endsWith('/challenge') &&
    requests[1].url.endsWith('/signed-url') &&
    requests[0].body.agreementId === 1 &&
    requests[0].body.milestoneId === 0 &&
    requests[1].body.agreementId === requests[0].body.agreementId &&
    requests[1].body.milestoneId === requests[0].body.milestoneId &&
    requests[1].body.nonce === 'fixture-nonce' &&
    requests[1].body.signature === signature,
  'Challenge and signed-URL requests did not preserve the same milestone context')
  check(panel.querySelector('#evidence-cid-1-0').value === validCid &&
    f.sends.length === 0,
  'A successful IPFS upload did not populate the CID separately from on-chain submission')
})

scenario('approval: presents the exact milestone amount and Freelancer recipient', async (f) => {
  f.state.milestoneAmounts = ['0.000000000000000001']
  await f.start(operations[2])
  const panel = f.container.querySelector('.approval-action-panel')
  check(panel.textContent.includes('0.000000000000000001 ETH') &&
    panel.textContent.includes('Payment recipientFreelancer') &&
    panel.querySelector('.button-success')?.textContent === 'Approve & Pay On-Chain',
    'Approval omitted the exact amount, recipient role or success action styling')
  check(f.sends.length === 0 && !f.button('Approve & Pay On-Chain').disabled,
    'Approval presentation changed the existing eligible action')
})

scenario('dispute: preserves the 500 UTF-8 byte limit with visible field feedback', async (f) => {
  await f.start(operations[2])
  const panel = f.container.querySelector('.dispute-action-panel')
  const reason = panel.querySelector('textarea')
  check(reason.labels[0]?.textContent === 'Dispute Reason' &&
    panel.querySelector('.button-warning')?.textContent === 'Raise Dispute On-Chain' &&
    f.button('Raise Dispute On-Chain').disabled,
    'Dispute action lacks its associated label, warning style or initial disabled state')

  await f.update(() => f.input('#dispute-reason-1-0', 'é'.repeat(251)))
  check(reason.getAttribute('aria-invalid') === 'true' &&
    panel.querySelector('#dispute-reason-1-0-count').textContent === '502 / 500 UTF-8 bytes' &&
    panel.querySelector('#dispute-reason-1-0-error').textContent.includes('500 UTF-8 bytes') &&
    f.button('Raise Dispute On-Chain').disabled,
    'Dispute reason exceeded its UTF-8 byte limit without feedback')

  await f.update(() => f.input('#dispute-reason-1-0', 'é'.repeat(250)))
  check(reason.getAttribute('aria-invalid') === 'false' &&
    panel.querySelector('#dispute-reason-1-0-count').textContent === '500 / 500 UTF-8 bytes' &&
    !f.button('Raise Dispute On-Chain').disabled &&
    f.sends.length === 0,
    'A valid 500-byte reason was rejected or submitted before explicit action')
})

scenario('resolution: Pay Freelancer releases and Refund Client returns the exact disputed amount', async (f) => {
  f.state.milestones = [3]
  f.state.milestoneAmounts = ['0.000000000000000007']
  await f.mount(arbiter)
  await f.click('View Details')
  const panel = f.container.querySelector('.resolution-action-panel')
  const options = panel.querySelectorAll('.resolution-option')
  check(options.length === 2 &&
    options[0].textContent.includes('Pay Freelancer') &&
    options[0].textContent.includes('Release the disputed milestone funds to the Freelancer.') &&
    options[1].textContent.includes('Refund Client') &&
    options[1].textContent.includes('Return the disputed milestone funds to the Client.') &&
    [...panel.querySelectorAll('.action-amount-card strong')].every((amount) =>
      amount.textContent === '0.000000000000000007 ETH'),
    'Resolution choices do not clearly distinguish recipients or exact amounts')

  for (const [choice, releasesToFreelancer] of [['Pay Freelancer', true], ['Refund Client', false]]) {
    await f.click(choice)
    check(panel.textContent.includes(`Selected Resolution: ${choice}`) &&
      panel.textContent.includes(releasesToFreelancer
        ? 'The disputed payment will be released to the Freelancer.'
        : 'The disputed payment will be returned to the Client.'),
      `${choice} selection showed the wrong recipient consequence`)
    await f.click('Confirm Resolution On-Chain')
    check(f.simulations.at(-1)?.functionName === 'resolveDispute' &&
      f.simulations.at(-1)?.args[2] === releasesToFreelancer,
      `${choice} mapped to the wrong Smart Contract boolean`)
    await act(async () => {
      f.sends.at(-1).reject(new Error('Mock resolution rejection'))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    check(!f.pending(), `${choice} mock transaction did not release the shared lock`)
    if (choice === 'Pay Freelancer') await f.click('Cancel')
  }
})

scenario('cancellation: shows verified refundable escrow and remains limited to eligible agreements', async (f) => {
  f.state.deposited = 1250000000000000001n
  f.state.milestones = [0, 0]
  await f.mount(client)
  await f.click('View Details')
  const panel = f.container.querySelector('.cancellation-action-panel')
  check(panel && panel.textContent.includes('Refundable escrow1.250000000000000001 ETH') &&
    panel.textContent.includes('Once confirmed, cancellation is irreversible.') &&
    f.button('Cancel Agreement').classList.contains('button-danger-outline'),
    'Cancellation omitted its verified refund amount, irreversible consequence or destructive styling')
  await f.click('Cancel Agreement')
  check(panel.querySelector('.notice-warning')?.textContent.includes('irreversibly cancel') &&
    f.button('Confirm Cancellation On-Chain').classList.contains('button-danger') &&
    f.button('Keep Agreement'),
    'Existing cancellation confirmation was not preserved or clearly styled')
  await f.click('Keep Agreement')
  check(!panel.querySelector('.cancellation-confirmation'), 'Keep Agreement did not dismiss the existing confirmation')

  await f.click('Back to Dashboard')
  f.state.milestones = [0, 1]
  await f.click('View Details')
  check(!f.container.querySelector('.cancellation-action-panel'),
    'Cancellation became available when a milestone was not PENDING')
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
  check(f.pending().includes('Approve milestone') &&
    f.pending().includes('Agreement #1') && f.pending().includes('Milestone #1'),
  'Global transaction context disappeared or changed during navigation')
  await f.click('View Details')
  check(f.button('Processing Payment...').disabled, 'The remounted form lost the lock')
  await f.click('Back to Dashboard')
  await f.click('View Details', 1)
  check(f.button('Approve & Pay On-Chain').disabled, 'The second agreement could send while pending')
  const otherReads = f.details.filter((id) => id === 2).length
  f.state.released = 10n ** 18n
  await f.mined()
  check(f.toast('success')?.includes('Approve milestone') &&
    f.toast('success').includes('Agreement #1') &&
    f.transactionToastCount('success') === 1 &&
    f.details.filter((id) => id === 2).length === otherReads,
  'Old form outcome was lost or refreshed the wrong detail')
  await f.update(() => f.container.querySelector('.global-transaction-toast-host [aria-label="Close notification"]').click())
  check(!f.toast('success'), 'Manual dismissal did not remove the transaction notification')
  await f.click('Back to Dashboard')
  check(f.container.querySelector('.escrow-balance-track').getAttribute('aria-label').includes('Released 1 ETH'), 'Balance Bar did not refresh')
  await f.click('View Details')
  check(f.details.at(-1) === 1 && f.timelines.at(-1) === 1 &&
    !f.button('Approve & Pay On-Chain').disabled && !f.toast('success'),
  'Return replayed a dismissed notification or failed to read the correct Agreement')
})

scenario('account, network and disconnect/reconnect changes cannot resurrect or duplicate a pending write', async (f) => {
  await f.start(operations[1])
  await f.click('Submit Evidence On-Chain')
  await f.broadcast()
  await f.emit('accountsChanged', [client])
  check(f.pendingHash() === hash && f.pending().includes('Submit evidence') &&
    f.pending().includes('Agreement #1') && f.pending().includes('Milestone #1') &&
    f.pending().includes('Original network: Hardhat Local (31337)') &&
    f.container.querySelector('.transaction-banner-wallet .detail-copy-line code')?.title === freelancer &&
    f.button('Cancel Agreement').disabled, 'Account switch lost the lock or changed transaction metadata')
  await f.emit('chainChanged', '0x1')
  check(f.text().includes('Connected wallet is on the wrong network') && f.pendingHash() === hash,
    'Wrong network lost the lock or changed transaction metadata')
  await f.emit('disconnect', { code: 4900 })
  check(f.pendingHash() === hash && f.pending().includes('Submit evidence'),
    'Disconnect cleared pending or changed the original operation')
  f.state.chain = local
  await f.emit('connect', { chainId: local })
  check(f.button('Cancel Agreement').disabled, 'Reconnect allowed a duplicate write')
  await f.mined()
  check(f.sends.length === 1 && f.toast('success')?.includes('Submit evidence') &&
    f.toast('success').includes('Transaction wallet') &&
    f.container.querySelector('.global-transaction-toast-host .escrow-toast-copy-value .detail-copy-line code')?.title === freelancer &&
    f.toast('success').includes('Original network: Hardhat Local (31337)') && !f.pending(),
  'Original wallet-context outcome was lost or the transaction was resent')
})

scenario('MetaMask rejection shows a scoped error and frees the write lock', async (f) => {
  await f.start(operations[2])
  await f.click('Approve & Pay On-Chain')
  await f.update(() => f.sends[0].reject(Object.assign(new Error('User rejected'), { code: 4001 })))
  check(f.toast('error').includes('cancelled in MetaMask') && f.receipts.length === 0 && !f.pending(), 'Rejection was not handled before broadcast')
  await f.click('Approve & Pay On-Chain')
  check(f.sends.length === 2, 'A new explicit write did not work after rejection')
})

scenario('consecutive transaction outcomes keep independent notifications and dismissals', async (f) => {
  await f.start(operations[2])
  await f.click('Approve & Pay On-Chain')
  await f.update(() => f.sends[0].reject(Object.assign(new Error('User rejected'), { code: 4001 })))
  check(f.transactionToastCount('error') === 1 &&
    f.toast('error').includes('cancelled in MetaMask'),
  'First rejected operation did not retain its terminal notification')

  await f.click('Approve & Pay On-Chain')
  await f.update(() => f.sends[1].reject(new Error('Connection refused')))
  check(f.transactionToastCount('error') === 2 &&
    f.toast('error').includes('cancelled in MetaMask'),
  'Second outcome replaced the first persistent error notification')

  const closeButtons = () => [...f.container.querySelectorAll(
    '.global-transaction-toast-host .escrow-toast-error [aria-label="Close notification"]',
  )]
  await f.update(() => closeButtons()[0].click())
  check(f.transactionToastCount('error') === 1 &&
    f.toast('error').includes('local blockchain'),
  'Dismissing one outcome removed or changed another notification')
  await f.update(() => closeButtons()[0].click())
  check(f.transactionToastCount('error') === 0, 'The remaining outcome could not be dismissed')
})

scenario('receipt timeout shows uncertainty; manual retry checks the same hash and accepts a verified Speed Up', async (f) => {
  await f.start(operations[2])
  await f.click('Approve & Pay On-Chain')
  await f.broadcast()
  await f.update(() => f.receipts[0].reject(new Error('Receipt timeout')))
  check(f.pending().includes('Receipt unverified') &&
    f.pending().includes('final outcome is not yet verified') &&
    f.container.querySelector('.transaction-banner-unverified') &&
    f.button('Check Receipt Again') &&
    !f.toast('error') && !f.toast('success'),
  'Timeout was reported as a terminal result')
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
  check(f.toast('success') && f.text().includes(finalHash) && !f.pending() &&
    f.transactionToastCount('success') === 1 &&
    f.container.querySelector('.global-transaction-toast-host .escrow-toast-copy-value:last-child .detail-copy-line code')?.title === finalHash,
  'Speed Up did not deliver exactly one success notification with the mined hash')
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
  check(f.pending().includes('Receipt unverified'), 'Missing unresolved transaction state')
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
  check(f.pending().includes('Receipt unverified') && f.button('Processing Payment...').disabled,
    'Receipt disagreement released the lock')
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
  check(f.pendingHash() === hash && f.dashboardReads() === before, 'Dashboard refreshed while confirming')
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
  await f.click('Create Agreement')
  check(f.container.querySelector('#create-project-title').value === 'Test escrow' &&
    f.container.querySelector('#create-milestone-title-1').value === 'Proof',
    'Replacement navigation lost the in-memory Create Agreement draft')
})

scenario('create: validation reports byte, address, participant and ETH errors without previewing', async (f) => {
  await f.mount(client)
  await f.click('Create Agreement')
  await f.click('Preview Agreement')
  check(f.container.querySelector('#create-project-title').getAttribute('aria-invalid') === 'true' &&
    f.text().includes('Please enter a project title.'), 'Missing project title did not receive field feedback')

  await f.update(() => {
    f.input('#create-project-title', 'é'.repeat(61))
    f.input('#create-freelancer', freelancer)
    f.input('#create-arbiter', arbiter)
    f.input('#create-milestone-title-1', 'Delivery')
    f.input('#create-milestone-amount-1', '1')
  })
  await f.click('Preview Agreement')
  check(f.text().includes('Project title must be 120 bytes or less.') &&
    f.container.querySelector('#create-project-title').getAttribute('aria-invalid') === 'true',
    'Project title byte limit was not enforced')

  await f.update(() => f.input('#create-project-title', 'Valid title'))
  await f.update(() => f.input('#create-freelancer', 'not-an-address'))
  await f.click('Preview Agreement')
  check(f.container.querySelector('#create-freelancer').getAttribute('aria-invalid') === 'true' &&
    f.text().includes('Please enter valid Ethereum wallet addresses.'),
    'Invalid participant address did not receive field feedback')

  await f.update(() => f.input('#create-freelancer', '0x0000000000000000000000000000000000000000'))
  await f.click('Preview Agreement')
  check(f.text().includes('Zero wallet addresses are not allowed.') &&
    f.container.querySelector('#create-freelancer').getAttribute('aria-invalid') === 'true',
    'Zero participant address was accepted')

  await f.update(() => f.input('#create-freelancer', client))
  await f.click('Preview Agreement')
  check(f.text().includes('Client, Freelancer and Arbiter must have different wallet addresses.') &&
    f.container.querySelector('#create-client-error').textContent.includes('must have different'),
    'Duplicate participant constraint was not reported')

  await f.update(() => {
    f.input('#create-freelancer', freelancer)
    f.input('#create-project-title', 'Valid title')
    f.input('#create-milestone-title-1', 'é'.repeat(51))
  })
  await f.click('Preview Agreement')
  check(f.text().includes('Milestone title must be 100 bytes or less.') &&
    f.container.querySelector('#create-milestone-title-1').getAttribute('aria-invalid') === 'true',
    'Milestone title byte limit was not enforced')

  await f.update(() => {
    f.input('#create-milestone-title-1', 'Delivery')
    f.input('#create-milestone-amount-1', '1.0000000000000000001')
  })
  await f.click('Preview Agreement')
  check(f.container.querySelector('#create-milestone-amount-1').getAttribute('aria-invalid') === 'true' &&
    f.text().includes('Please enter valid milestones and positive ETH amounts.') &&
    !f.container.querySelector('.create-preview'),
    'Invalid ETH precision showed a valid preview')
  check(f.sends.length === 0 && f.simulations.length === 0, 'Validation or Preview reached transaction preflight')
})

scenario('create: Escrow Summary is exact, updates live and Preview does not submit', async (f) => {
  await f.mount(client)
  await f.click('Create Agreement')
  await f.update(() => {
    f.input('#create-project-title', 'One-wei escrow')
    f.input('#create-freelancer', freelancer)
    f.input('#create-arbiter', arbiter)
    f.input('#create-milestone-title-1', 'First delivery')
    f.input('#create-milestone-amount-1', '0.000000000000000001')
  })
  check(f.container.querySelector('.create-total strong').textContent === '0.000000000000000001 ETH',
    'Escrow Summary rounded a one-wei amount')

  await f.click('Add milestone')
  await f.update(() => {
    f.input('#create-milestone-title-2', 'Final delivery')
    f.input('#create-milestone-amount-2', '0.1')
  })
  check(f.container.querySelector('.create-total strong').textContent === '0.100000000000000001 ETH' &&
    f.container.querySelectorAll('.create-breakdown li').length === 2,
    'Escrow Summary did not recalculate exact amounts and milestone count')

  const projectBefore = f.container.querySelector('#create-project-title').value
  await f.click('Preview Agreement')
  check(f.container.querySelector('.create-preview')?.textContent.includes('One-wei escrow') &&
    f.container.querySelector('.create-preview').textContent.includes('0.100000000000000001 ETH') &&
    f.container.querySelector('#create-project-title').value === projectBefore,
    'Preview changed or omitted agreement data')
  check(f.sends.length === 0 && f.simulations.length === 0,
    'Preview submitted or simulated an on-chain transaction')

  await f.update(() => f.input('#create-milestone-amount-2', 'invalid'))
  check(f.container.querySelector('.create-total strong').textContent === '—' &&
    f.container.querySelector('.create-summary .field-hint').textContent.includes('Complete every milestone amount'),
    'Invalid amount displayed a misleading escrow total')
  await f.click('Preview Agreement')
  check(f.container.querySelector('#create-milestone-amount-2').getAttribute('aria-invalid') === 'true' &&
    f.sends.length === 0 && f.simulations.length === 0,
    'Invalid summary amount bypassed validation')
})

scenario('create: milestone add and remove preserve the one-to-twenty limit', async (f) => {
  await f.mount(client)
  await f.click('Create Agreement')
  await f.update(() => f.container.querySelector('[aria-label="Remove Milestone 1"]').click())
  check(f.container.querySelectorAll('.create-milestone').length === 1 &&
    f.text().includes('At least one milestone is required.'),
    'The final milestone was removed')
  await f.click('Add milestone')
  check(f.container.querySelectorAll('.create-milestone').length === 2, 'Add milestone did not append a row')
  await f.update(() => f.container.querySelector('[aria-label="Remove Milestone 2"]').click())
  check(f.container.querySelectorAll('.create-milestone').length === 1, 'Remove milestone did not remove the selected row')

  for (let index = 0; index < 19; index += 1) await f.click('Add milestone')
  check(f.container.querySelectorAll('.create-milestone').length === 20 &&
    f.button('Add milestone').disabled &&
    f.container.querySelector('.create-milestone-count').textContent === '20 / 20',
    'Milestone count exceeded or did not expose the maximum')
  await f.update(() => f.container.querySelector('[aria-label="Remove Milestone 1"]').click())
  check(f.container.querySelectorAll('.create-milestone').length === 19 &&
    !f.button('Add milestone').disabled,
    'Removing a milestone did not restore one available slot')
})

scenario('create: Sidebar warns only for a draft and retains it when staying or returning', async (f) => {
  await f.mount(client)
  await f.click('Create Agreement')
  await f.click('Dashboard')
  check(f.state.confirmMessages.length === 0, 'An unchanged form triggered a navigation warning')

  await f.click('Create Agreement')
  await f.update(() => f.input('#create-project-title', 'Keep this draft'))
  f.state.confirmResult = false
  await f.click('Dashboard')
  check(f.container.querySelector('h1').textContent === 'Create Agreement' &&
    f.container.querySelector('#create-project-title').value === 'Keep this draft' &&
    f.state.confirmMessages.length === 1,
    'Choosing to stay did not keep the draft on Create Agreement')
  check(f.state.confirmMessages[0].includes('unsent agreement draft') &&
    f.state.confirmMessages[0].includes('continue in the background'),
    'Navigation warning did not distinguish an in-flight transaction')

  f.state.confirmResult = true
  await f.click('Dashboard')
  check(f.container.querySelector('h1').textContent === 'Dashboard', 'Confirming navigation did not leave the form')
  await f.click('Create Agreement')
  check(f.container.querySelector('#create-project-title').value === 'Keep this draft' &&
    f.state.confirmMessages.length === 2,
    'Confirmed navigation did not retain the in-memory draft or incorrectly warned on return')
})

scenario('create: rejection retains the draft and confirmed success clears it without a false warning', async (f) => {
  await f.mount(client)
  await f.click('Create Agreement')
  await f.update(() => {
    f.input('#create-project-title', 'Retryable agreement')
    f.input('#create-freelancer', freelancer)
    f.input('#create-arbiter', arbiter)
    f.input('#create-milestone-title-1', 'Proof')
    f.input('#create-milestone-amount-1', '1')
  })

  await f.click('Create On-Chain Agreement')
  check(f.pending() && f.container.querySelector('.create-form-actions .button-primary').disabled,
    'Create did not acquire the transaction lock')
  await act(async () => {
    f.sends[0].reject(Object.assign(new Error('User rejected'), { code: 4001 }))
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
  const createButton = f.container.querySelector('.create-form-actions .button-primary')
  check(f.toast('error') && f.container.querySelector('#create-project-title').value === 'Retryable agreement' &&
    f.container.querySelector('#create-milestone-amount-1').value === '1' &&
    !createButton.disabled && !f.pending() && createButton.textContent === 'Create On-Chain Agreement',
    `Wallet rejection lost the draft or failed to release the transaction lock: pending=${f.pending()}, button=${createButton.textContent}`)

  await f.click('Dashboard')
  check(f.state.confirmMessages.length === 1, 'An unsent draft was not protected after rejection')
  await f.click('Create Agreement')
  check(f.container.querySelector('#create-project-title').value === 'Retryable agreement',
    'Returning after rejection lost the draft')

  await f.click('Create On-Chain Agreement')
  await f.broadcast()
  await f.mined('success')
  check(f.toast('success') && f.container.querySelector('#create-project-title').value === '' &&
    f.container.querySelector('#create-milestone-amount-1').value === '',
    'Confirmed creation left submitted values marked as a draft')
  await f.click('Dashboard')
  check(f.state.confirmMessages.length === 1, 'Confirmed form data incorrectly triggered a draft warning')
  await f.click('Create Agreement')
  check(f.container.querySelector('#create-project-title').value === '' &&
    f.container.querySelector('#create-milestone-title-1').value === '',
    'A successfully submitted agreement was restored as an unsent draft')
})

scenario('create: confirmation after an account change preserves the draft and refreshes Dashboard', async (f) => {
  await f.start(operations[0])
  const before = f.dashboardReads()
  await f.click('Create On-Chain Agreement')
  await f.broadcast()
  await f.emit('accountsChanged', [freelancer])
  await f.mined('success')
  check(f.dashboardReads() === before + 1, 'Confirmed creation did not refresh Dashboard after an account change')

  await f.click('Dashboard')
  check(f.state.confirmMessages.length === 1, 'Old-account confirmation cleared the current draft')
  await f.click('Create Agreement')
  check(f.container.querySelector('#create-project-title').value === 'Test escrow' &&
    f.container.querySelector('#create-milestone-title-1').value === 'Proof',
    'Old-account confirmation discarded the preserved draft')
})

scenario('create: confirmation after a chain change preserves the draft and refreshes Dashboard', async (f) => {
  await f.start(operations[0])
  const before = f.dashboardReads()
  await f.click('Create On-Chain Agreement')
  await f.broadcast()
  await f.emit('chainChanged', '0x1')
  await f.mined('success')
  check(f.dashboardReads() === before + 1, 'Confirmed creation did not refresh Dashboard after a chain change')

  await f.update(() => { f.state.chain = local })
  await f.emit('chainChanged', local)
  check(f.container.querySelector('#create-project-title').value === 'Test escrow' &&
    f.container.querySelector('#create-milestone-title-1').value === 'Proof',
    'Old-chain confirmation discarded the preserved draft')
})

scenario('create draft identity rejects newer revisions and different wallet contexts', async () => {
  const submission = { revision: 4, account: client, chainId: 31337 }
  const scope = { operation: 'Create agreement', account: client, chainId: 31337 }
  const wallet = { account: client, chainId: 31337 }
  check(shouldClearConfirmedCreateAgreementDraft(submission, submission, wallet, scope),
    'An unchanged draft from its originating wallet was not eligible for cleanup')
  check(!shouldClearConfirmedCreateAgreementDraft(
    submission, { ...submission, revision: 5 }, wallet, scope,
  ), 'A newer draft revision was eligible for cleanup')
  check(!shouldClearConfirmedCreateAgreementDraft(
    submission, { ...submission, revision: 5, account: freelancer }, { account: freelancer, chainId: 31337 }, scope,
  ), 'A newer draft from another account was eligible for cleanup')
  check(!shouldClearConfirmedCreateAgreementDraft(
    submission, submission, { account: freelancer, chainId: 31337 }, scope,
  ), 'An account change did not invalidate draft cleanup')
  check(!shouldClearConfirmedCreateAgreementDraft(
    submission, submission, { account: client, chainId: 1 }, scope,
  ), 'A chain change did not invalidate draft cleanup')
  check(!shouldClearConfirmedCreateAgreementDraft(
    submission, { ...submission, chainId: 1 }, { account: client, chainId: 1 }, scope,
  ), 'A draft from another chain was eligible for cleanup')
  check(!shouldClearConfirmedCreateAgreementDraft(
    submission, submission, wallet, { ...scope, operation: 'Approve milestone' },
  ), 'A non-create operation was eligible for draft cleanup')
})

scenario('create: navigation and return during a pending transaction retain identity and clear after confirmation', async (f) => {
  await f.start(operations[0])
  const before = f.dashboardReads()
  await f.click('Create On-Chain Agreement')
  await f.broadcast()
  await f.click('Dashboard')
  check(f.state.confirmMessages.length === 1 && f.pending(), 'Navigation did not preserve the pending draft')
  await f.click('Create Agreement')
  check(f.container.querySelector('#create-project-title').value === 'Test escrow' &&
    f.container.querySelector('#create-milestone-title-1').value === 'Proof',
    'Returning during a pending transaction lost its draft')

  await f.mined('success')
  check(f.dashboardReads() === before + 1 &&
    f.container.querySelector('#create-project-title').value === '' &&
    f.container.querySelector('#create-milestone-title-1').value === '',
  'Confirmation after navigation did not refresh Dashboard and clear the corresponding draft')
})

scenario('create: Check Receipt Again clears only the unchanged draft after a verified Speed Up', async (f) => {
  await f.start(operations[0])
  const before = f.dashboardReads()
  await f.click('Create On-Chain Agreement')
  await f.broadcast()
  await f.update(() => f.receipts[0].reject(new Error('Receipt timeout')))
  check(f.pending()?.includes('Receipt unverified') && f.dashboardReads() === before,
    'Unverified Create Agreement receipt cleared the draft or refreshed Dashboard')

  const original = f.sentIdentity()
  f.state.canonicalTransactions = [{ ...original, hash: finalHash, gasPrice: 9n }]
  f.state.receiptRpc = {
    async getTransactionReceipt({ hash: requested }) {
      if (requested === hash) throw new TransactionReceiptNotFoundError({ hash: requested })
      return {
        transactionHash: finalHash,
        blockNumber: 20n,
        blockHash: f.blockHash,
        status: 'success',
      }
    },
  }
  await f.click('Check Receipt Again')
  check(!f.pending() && f.toast('success') && f.text().includes(finalHash) && f.sends.length === 1,
  'Receipt recovery did not recognize the verified Speed Up')
  check(f.dashboardReads() === before + 1 &&
    f.container.querySelector('#create-project-title').value === '' &&
    f.container.querySelector('#create-milestone-title-1').value === '',
  'Verified recovery did not refresh Dashboard and clear only the submitted draft')
})

scenario('transaction feedback belongs only to the matching operation and milestone scope', async (f) => {
  f.state.milestones = [1, 1]
  await f.start(operations[2])
  const approvalPanels = [...f.container.querySelectorAll('.approval-action-panel')]
  check(approvalPanels.length === 2, 'Expected two independently scoped approval forms')
  await f.click('Approve & Pay On-Chain', 1)

  const phaseMessage = 'Preparing transaction. Your wallet may ask you to approve it.'
  check(approvalPanels[1].querySelector('.action-status')?.textContent === phaseMessage,
    'The initiating milestone did not claim its transaction phase')
  check(!approvalPanels[0].textContent.includes(phaseMessage) &&
    !f.container.querySelector('.dispute-action-panel').textContent.includes(phaseMessage),
  'An unrelated milestone or operation claimed the active transaction')
})

scenario('receipt recovery stays available after disconnect and does not resend', async (f) => {
  await f.start(operations[2])
  await f.click('Approve & Pay On-Chain')
  await f.broadcast()
  await f.update(() => f.receipts[0].reject(new Error('Receipt timeout')))
  await f.emit('disconnect', { code: 4900 })

  check(f.pending().includes('Receipt unverified') &&
    !f.button('Check Receipt Again').disabled &&
    f.pendingHash() === hash &&
    f.text().includes('Wallet not connected') &&
    !f.text().includes('Switch MetaMask to Hardhat Local'),
  'Disconnect hid or disabled receipt recovery')
  f.state.receiptRpc = {
    async getTransactionReceipt() {
      return { transactionHash: hash, blockNumber: 20n, blockHash: f.blockHash, status: 'success' }
    },
  }
  await f.click('Check Receipt Again')
  check(f.sends.length === 1 && !f.pending(),
    'Receipt recovery required a wallet connection or resent the transaction')
})

for (const [outcome, finish, shouldRemainPending] of [
  ['reverted', (f) => f.mined('reverted'), false],
  ['cancelled on-chain', (f) => f.replacement('cancelled', { to: client, input: '0x', value: 0n }), false],
  ['unverified receipt', (f) => f.update(() => f.receipts[0].reject(new Error('Receipt timeout'))), true],
]) {
  scenario(`create: ${outcome} preserves the draft`, async (f) => {
    await f.start(operations[0])
    const before = f.dashboardReads()
    await f.click('Create On-Chain Agreement')
    await f.broadcast()
    await finish(f)
    check(Boolean(f.pending()) === shouldRemainPending && f.dashboardReads() === before,
      `${outcome} changed transaction state or refreshed Dashboard unexpectedly`)
    await f.click('Dashboard')
    check(f.state.confirmMessages.length === 1, `${outcome} cleared the unsent draft`)
    await f.click('Create Agreement')
    check(f.container.querySelector('#create-project-title').value === 'Test escrow' &&
      f.container.querySelector('#create-milestone-title-1').value === 'Proof',
    `${outcome} discarded the draft`)
  })
}

scenario('UI-24: Check Receipt Again refreshes Dashboard only after a different replacement is verified', async (f) => {
  await f.start(operations[2])
  const before = f.dashboardReads()
  await f.click('Approve & Pay On-Chain')
  await f.broadcast()
  const wrongBlockHash = '0x' + 'd'.repeat(64)
  await f.replacement('replaced', { input: '0x5678' }, { receiptBlockHash: wrongBlockHash })
  check(f.pending().includes('Receipt unverified') && !f.toast('error') && !f.toast('success') && f.dashboardReads() === before,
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
  check(f.pending().includes('Receipt unverified') && f.dashboardReads() === before, 'Invalid retry refreshed the Dashboard')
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
  check(f.sends.length === 0 && !f.pending() &&
    f.toast('error')?.includes('account has changed'),
  'Old simulation sent a transaction or lost its global wallet-context failure')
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
  check(f.text().includes('Connected wallet is on the wrong network. Switch MetaMask to Hardhat Local (31337) to view your agreements.') &&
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
    checkContrast('.button-success', '.button-success')
    checkContrast('.button-warning', '.button-warning')
    const milestoneList = get('.detail-work').getBoundingClientRect()
    const participants = get('.detail-participants').getBoundingClientRect()
    check(width === 1440 ? participants.left >= milestoneList.right : participants.top >= milestoneList.bottom,
      'Participants did not move between desktop and narrow layouts')
    check(get('.detail-event code').title === hash && get('.detail-dispute').textContent.includes(f.state.disputeReasons[1]),
      'Long dispute reason or transaction hash was lost')
    const actionPanels = [...f.container.querySelectorAll('.detail-milestone-action > .action-panel')]
    check(actionPanels.some((panel) => panel.classList.contains('approval-action-panel')) &&
      actionPanels.some((panel) => panel.classList.contains('dispute-action-panel')),
      'Eligible milestone action panels are missing')
    for (const panel of actionPanels) {
      const bounds = panel.getBoundingClientRect()
      check(bounds.left >= milestoneList.left && bounds.right <= milestoneList.right,
        `Action panel escaped the milestone column at ${width}px`)
      for (const button of panel.querySelectorAll('button')) {
        const buttonBounds = button.getBoundingClientRect()
        check(buttonBounds.left >= bounds.left && buttonBounds.right <= bounds.right,
          `Action button escaped its panel at ${width}px`)
      }
    }
    const reason = get('textarea')
    reason.focus()
    check(reason.matches(':focus-visible') && style(reason).outlineStyle === 'solid', 'Text field lacks a visible focus ring')
    const approvalButton = f.button('Approve & Pay On-Chain')
    approvalButton.focus()
    check(approvalButton.matches(':focus-visible') && style(approvalButton).outlineStyle === 'solid',
      'Approval action lacks a visible keyboard focus ring')
    checkFit('Agreement Detail')

    await f.click('Approve & Pay On-Chain')
    await f.broadcast()
    const transactionHash = get('.transaction-banner-hash code')
    check(transactionHash.title === hash && transactionHash.textContent !== hash, 'Pending hash was not shortened with its full value retained')
    checkContrast('.transaction-banner p', '.transaction-banner')
    const bannerStyle = style(get('.transaction-banner'))
    check(bannerStyle.borderTopWidth === '1px' &&
      bannerStyle.borderTopColor === 'rgb(30, 64, 175)',
    `Transaction banner border was ${bannerStyle.borderTopWidth} ${bannerStyle.borderTopColor}`)
    checkFit('Transaction banner')
    await f.mined('reverted')
    checkContrast('.escrow-toast p', '.escrow-toast')
    check(style(get('.escrow-toast')).borderTopWidth === '1px' &&
      style(get('.escrow-toast')).borderTopColor === 'rgb(203, 213, 225)',
    'Toast lost its visible shared border')
    const toastHost = get('.global-transaction-toast-host')
    if (width <= 600) {
      const mainBounds = get('.app-main').getBoundingClientRect()
      const hostBounds = toastHost.getBoundingClientRect()
      check(style(toastHost).position === 'static' &&
        toastHost.parentElement.classList.contains('app-workspace') &&
        mainBounds.bottom <= hostBounds.top + 0.5,
      'Mobile Toast region is not reserved below the scrollable application content')
    } else {
      check(style(toastHost).position === 'fixed' &&
        style(toastHost).top === '24px' && style(toastHost).right === '24px' &&
        toastHost.getBoundingClientRect().width === 360,
      'Desktop Toast placement or width changed')
    }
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
    check(get('#create-milestone-title-1').labels[0]?.textContent === 'Milestone Title' &&
      get('#create-milestone-amount-1').labels[0]?.textContent === 'Payment Amount',
      'Milestone inputs do not have associated labels')
    const layoutColumns = style(get('.create-layout')).gridTemplateColumns.split(' ').length
    check(layoutColumns === (width > 900 ? 2 : 1), 'Create form did not adapt its two-column layout')
    check(width > 900 ? get('.create-summary').getBoundingClientRect().left >= get('.create-form-main').getBoundingClientRect().right
      : get('.create-summary').getBoundingClientRect().top >= get('.create-form-main').getBoundingClientRect().bottom,
      'Escrow Summary is not available in the expected responsive order')
    check(style(get('.create-milestone-list')).rowGap === '12px' &&
      style(get('.create-summary')).rowGap === '20px',
    'Create milestone-list or summary gap has an invalid computed value')
    const createContainerWidth = get('.create-agreement').getBoundingClientRect().width
    check(style(get('.create-summary')).padding === (createContainerWidth <= 500 ? '20px' : '24px'),
      'Escrow Summary padding is invalid for its responsive container width')
    checkContrast('.create-agreement .field-hint', '.create-agreement')
    checkContrast('#create-project-title', '#create-project-title', '::placeholder')
    checkContrast('.create-form-actions .button-primary', '.create-form-actions .button-primary')
    project.focus()
    check(project.matches(':focus-visible') && style(project).outlineStyle === 'solid',
      'Create Agreement fields lack a visible focus ring')
    await f.update(() => {
      f.input('#create-project-title', 'Long project title '.repeat(5))
      f.input('#create-freelancer', freelancer)
      f.input('#create-arbiter', arbiter)
    })
    checkFit('Create Agreement')
  }, width)
}

for (const width of [1440, 1024, 768, 390]) {
  scenario(`visual borders and business panel spacing remain consistent at ${width}px`, async (f) => {
    const page = f.container.ownerDocument
    const view = page.defaultView
    const style = (element) => view.getComputedStyle(element)
    const expectedActionPadding = width <= 520 ? '16px' : '20px'
    const expectedNestedPadding = width <= 520 ? '12px' : '16px'
    const expectBorder = (element, borderWidth, borderColor, label) => {
      check(element, `Missing ${label}`)
      const css = style(element)
      check(css.borderTopWidth === borderWidth && css.borderTopColor === borderColor,
        `${label} border is ${css.borderTopWidth} ${css.borderTopColor}`)
    }
    const expectControlBoundary = (element, label) => {
      check(element, `Missing ${label}`)
      const css = style(element)
      const values = [luminance(css.borderTopColor), luminance(css.backgroundColor)]
      const ratio = (Math.max(...values) + 0.05) / (Math.min(...values) + 0.05)
      check(css.borderTopColor === 'rgb(100, 116, 139)' && ratio >= 3,
        `${label} boundary contrast is ${ratio.toFixed(2)}:1`)
    }
    const expectContained = (panel, selector) => {
      const outer = panel.getBoundingClientRect()
      for (const element of panel.querySelectorAll(selector)) {
        const inner = element.getBoundingClientRect()
        check(inner.left >= outer.left - 0.5 && inner.right <= outer.right + 0.5,
          `${selector} escaped its action panel at ${width}px`)
      }
    }
    const expectActionPanel = (panel, borderColor = 'rgb(148, 163, 184)') => {
      check(panel, 'Expected business action panel is missing')
      const css = style(panel)
      check(css.padding === expectedActionPadding &&
        css.borderTopWidth === '1px' &&
        css.borderTopColor === borderColor,
      `Action panel spacing/border was ${css.padding}, ${css.borderTopWidth} ${css.borderTopColor}`)
      expectContained(panel, 'input, textarea, button, .action-step, .evidence-file-selection, .resolution-option, .resolution-confirmation, .action-amount-card, .action-recipient')
      check(page.documentElement.scrollWidth <= page.documentElement.clientWidth,
        `Action panel caused horizontal overflow at ${width}px`)
    }
    const openDetail = async (account, agreementState, milestones) => {
      if (f.container.querySelector('.agreement-detail-page')) await f.click('Back to Dashboard')
      f.state.agreementState = agreementState
      f.state.milestones = milestones
      await f.emit('accountsChanged', [account])
      await f.click('View Details')
    }

    check(style(page.documentElement).getPropertyValue('--border-width-standard').trim() === '1.5px' &&
      style(page.documentElement).getPropertyValue('--border-width-control').trim() === '1.5px' &&
      style(page.documentElement).getPropertyValue('--color-border').trim() === '#cbd5e1' &&
      style(page.documentElement).getPropertyValue('--color-border-strong').trim() === '#94a3b8' &&
      style(page.documentElement).getPropertyValue('--color-control-border').trim() === '#64748b',
    'Shared spacing or border tokens are missing or have unexpected values')

    await f.mount(client)
    expectBorder(f.container.querySelector('.dashboard-hero'), '1px', 'rgb(165, 180, 252)', 'Dashboard hero')
    expectBorder(f.container.querySelector('.agreement-card'), '1px', 'rgb(203, 213, 225)', 'Dashboard agreement card')
    expectBorder(f.container.querySelector('.stat-card'), '1px', 'rgb(203, 213, 225)', 'Dashboard statistic card')
    const walletControl = f.container.querySelector('.wallet-address-control')
    expectBorder(walletControl, '1px', 'rgb(100, 116, 139)', 'Wallet address control')
    expectControlBoundary(walletControl, 'Wallet address control')
    expectControlBoundary(f.container.querySelector('.dashboard-refresh'), 'Dashboard outline button')

    const appSidebar = f.container.querySelector('.app-sidebar')
    const topbar = f.container.querySelector('.app-topbar')
    const dividerWidth = width > 900 ? style(appSidebar).borderInlineEndWidth : style(appSidebar).borderBottomWidth
    check(dividerWidth === '1px' && style(topbar).borderBottomWidth === '1px' &&
      style(topbar).borderBottomColor === 'rgb(203, 213, 225)',
    'App shell dividers lost the stronger shared border color')

    await openDetail(client, 0, [0])
    expectBorder(f.container.querySelector('.detail-hero'), '1px', 'rgb(165, 180, 252)', 'Agreement Detail hero')
    for (const selector of ['.milestone-card', '.detail-payment', '.detail-balance', '.detail-participants', '.detail-timeline']) {
      expectBorder(f.container.querySelector(selector), '1px', 'rgb(203, 213, 225)', selector)
    }
    expectBorder(f.container.querySelector('.detail-payment-locked'), '1px', 'rgb(165, 180, 252)', 'Locked payment card')
    const cancellationPanel = f.container.querySelector('.cancellation-action-panel')
    expectActionPanel(cancellationPanel, 'rgb(153, 27, 27)')
    check(style(cancellationPanel).padding === expectedActionPadding,
      'Cancellation panel spacing differs from the shared action panels')
    expectBorder(cancellationPanel.querySelector('.action-amount-card'), '1px', 'rgb(146, 64, 14)', 'Cancellation amount card')

    await openDetail(freelancer, 0, [0])
    const evidencePanel = f.container.querySelector('.evidence-action-panel')
    expectActionPanel(evidencePanel)
    check(evidencePanel.querySelectorAll('.action-step').length === 2 &&
      [...evidencePanel.querySelectorAll('.action-step')].every((step) => style(step).padding === expectedNestedPadding),
    'Evidence steps lost their responsive internal padding')
    expectBorder(evidencePanel.querySelector('.evidence-file-selection'), '1px', 'rgb(100, 116, 139)', 'Evidence file selection')
    for (const input of evidencePanel.querySelectorAll('input')) {
      check(style(input).borderTopWidth === '1px' &&
        style(input).borderTopColor === 'rgb(100, 116, 139)',
      'Evidence input lost its high-contrast control border')
      expectControlBoundary(input, 'Evidence input')
    }

    await openDetail(client, 0, [1])
    const approvalPanel = f.container.querySelector('.approval-action-panel')
    const disputePanel = f.container.querySelector('.dispute-action-panel')
    expectActionPanel(approvalPanel)
    expectActionPanel(disputePanel)
    check(style(approvalPanel.querySelector('.action-amount-card')).padding === '12px',
      'Approval amount card has unexpected internal padding')
    const reason = disputePanel.querySelector('textarea')
    check(reason && style(reason).borderTopWidth === '1px' &&
      style(reason).borderTopColor === 'rgb(100, 116, 139)',
    'Dispute textarea lost its high-contrast control border')
    expectControlBoundary(reason, 'Dispute textarea')

    await openDetail(arbiter, 1, [3])
    const resolutionPanel = f.container.querySelector('.resolution-action-panel')
    expectActionPanel(resolutionPanel)
    const options = [...resolutionPanel.querySelectorAll('.resolution-option')]
    check(options.length === 2 &&
      options.every((option) => style(option).padding === expectedNestedPadding) &&
      style(options[0]).borderTopWidth === '1px' &&
      style(options[0]).borderTopColor === 'rgb(22, 101, 52)' &&
      style(options[1]).borderTopWidth === '1px' &&
      style(options[1]).borderTopColor === 'rgb(146, 64, 14)',
    'Resolution decision cards lost responsive padding or semantic borders')
    await f.click('Pay Freelancer')
    const confirmation = resolutionPanel.querySelector('.resolution-confirmation')
    check(confirmation && style(confirmation).padding === expectedNestedPadding &&
      style(confirmation).borderTopWidth === '1px' &&
      style(confirmation).borderTopColor === 'rgb(22, 101, 52)',
    'Resolution confirmation lost its responsive spacing or success border')
    await f.click('Cancel')

    await f.click('Back to Dashboard')
    f.state.agreementState = 0
    f.state.milestones = [0]
    await f.emit('accountsChanged', [client])
    await f.click('Create Agreement')
    expectBorder(f.container.querySelector('.create-section'), '1px', 'rgb(203, 213, 225)', 'Create Agreement section')
    expectBorder(f.container.querySelector('.create-summary'), '1px', 'rgb(165, 180, 252)', 'Escrow Summary')
    expectBorder(f.container.querySelector('.create-milestone'), '1px', 'rgb(203, 213, 225)', 'Create milestone card')
    const projectTitle = f.container.querySelector('#create-project-title')
    check(style(projectTitle).borderTopWidth === '1px' &&
      style(projectTitle).borderTopColor === 'rgb(100, 116, 139)',
    'Create Agreement input lost its high-contrast control border')
    expectControlBoundary(projectTitle, 'Create Agreement input')
    await f.update(() => {
      f.input('#create-project-title', 'Border check')
      f.input('#create-freelancer', freelancer)
      f.input('#create-arbiter', arbiter)
      f.input('#create-milestone-title-1', 'Delivery')
      f.input('#create-milestone-amount-1', '1')
    })
    await f.click('Preview Agreement')
    expectBorder(f.container.querySelector('.create-preview'), '1px', 'rgb(203, 213, 225)', 'Agreement Preview')
    check(page.documentElement.scrollWidth <= page.documentElement.clientWidth &&
      f.sends.length === 0 && f.simulations.length === 0,
    `Create Agreement preview overflowed or attempted a transaction at ${width}px`)
  }, width)
}

async function checkMobileToastStack(f) {
  const page = f.container.ownerDocument
  const view = page.defaultView
  const failTransaction = async (operation, label) => {
    await f.start(operation)
    await f.click(label)
    await f.broadcast()
    await f.mined('reverted')
  }
  await failTransaction(operations[0], 'Create On-Chain Agreement')
  await f.click('Dashboard')
  await failTransaction(operations[3], 'Raise Dispute On-Chain')
  await f.click('Dashboard')
  await failTransaction(operations[5], 'Confirm Cancellation On-Chain')

  const host = f.container.querySelector('.global-transaction-toast-host')
  const workspace = f.container.querySelector('.app-workspace')
  const main = f.container.querySelector('.app-main')
  const toasts = [...host.querySelectorAll('.escrow-toast')]
  check(view.innerWidth === 390, `Expected a 390px viewport, received ${view.innerWidth}px`)
  check(toasts.length === 3, 'Persistent error notifications were discarded or replaced')
  check(toasts.every((toast) =>
    toast.querySelector('.escrow-toast-transaction-operation') &&
    toast.textContent.includes('Transaction wallet') &&
    toast.querySelector('.escrow-toast-close') &&
    (!toast.textContent.includes('Transaction hash') ||
      toast.querySelector('.escrow-toast-copy-value:last-child .detail-copy-line code')?.title === hash),
  ), 'A stacked notification lost its message, transaction context, hash, or close button')

  const hostBounds = host.getBoundingClientRect()
  const mainBounds = main.getBoundingClientRect()
  const workspaceBounds = workspace.getBoundingClientRect()
  check(hostBounds.height <= view.innerHeight * 0.32 + 1 &&
    hostBounds.bottom <= workspaceBounds.bottom + 0.5 &&
    mainBounds.bottom <= hostBounds.top + 0.5,
  'Toast region exceeded its bound or overlapped the scrollable application content')
  check(host.scrollHeight > host.clientHeight, 'Stacked notifications did not expose a scrollable region')
  check(page.documentElement.scrollWidth <= page.documentElement.clientWidth &&
    host.scrollWidth <= host.clientWidth,
  'Mobile Toast stack caused horizontal overflow')
  check(toasts.map((toast) => toast.querySelector('.escrow-toast-transaction-operation').textContent.split(' · ')[0])
    .join('|') === 'Create agreement|Raise dispute|Cancel and refund' &&
    view.getComputedStyle(toasts[2]).order === '-1',
  'Newest mobile notification was not visually promoted without changing notification order')

  const firstToast = toasts[0]
  const firstClose = firstToast.querySelector('.escrow-toast-close')
  const scrollBeforeToastAccess = main.scrollTop
  firstClose.scrollIntoView({ block: 'nearest' })
  const firstCloseBounds = firstClose.getBoundingClientRect()
  const firstCloseHit = page.elementFromPoint(
    firstCloseBounds.left + firstCloseBounds.width / 2,
    firstCloseBounds.top + firstCloseBounds.height / 2,
  )
  check(firstCloseBounds.top >= host.getBoundingClientRect().top - 0.5 &&
    firstCloseBounds.bottom <= host.getBoundingClientRect().bottom + 0.5 &&
    firstCloseHit === firstClose,
  'A notification close control was not reachable by scrolling the bounded Toast region')
  check(main.scrollTop === scrollBeforeToastAccess, 'Accessing a stacked Toast moved the application page')

  for (const toast of toasts.slice(1)) {
    const close = toast.querySelector('.escrow-toast-close')
    close.scrollIntoView({ block: 'nearest' })
    const rect = close.getBoundingClientRect()
    const hit = page.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
    check(rect.top >= host.getBoundingClientRect().top - 0.5 &&
      rect.bottom <= host.getBoundingClientRect().bottom + 0.5 &&
      hit === close,
    'A later notification close control was inaccessible in the scrollable Toast region')
  }

  host.scrollTop = 0
  await f.click('Dashboard')
  const button = f.button('Create Agreement', 1)
  button.scrollIntoView({ block: 'center' })
  const buttonBounds = button.getBoundingClientRect()
  const hit = page.elementFromPoint(
    buttonBounds.left + buttonBounds.width / 2,
    buttonBounds.top + buttonBounds.height / 2,
  )
  check(main.scrollTop > 0 && buttonBounds.top >= main.getBoundingClientRect().top &&
    buttonBounds.bottom <= main.getBoundingClientRect().bottom &&
    hit === button,
  'The primary action was not visible and hit-testable without dismissing notifications')

  const hostTopBeforeScroll = host.getBoundingClientRect().top
  main.scrollTop = main.scrollHeight
  check(main.scrollTop > 0 && host.getBoundingClientRect().top === hostTopBeforeScroll,
    'Toast region was not discoverable while the application page was scrolled')

  button.scrollIntoView({ block: 'center' })
  const actionBounds = button.getBoundingClientRect()
  const actionHit = page.elementFromPoint(
    actionBounds.left + actionBounds.width / 2,
    actionBounds.top + actionBounds.height / 2,
  )
  check(actionHit === button, 'The primary action could not be hit-tested while notifications remained')
  await f.update(() => actionHit.click())
  await f.update(() => {
    f.input('#create-project-title', 'Toast stacking check')
    f.input('#create-freelancer', freelancer)
    f.input('#create-arbiter', arbiter)
    f.input('#create-milestone-title-1', 'Delivery')
    f.input('#create-milestone-amount-1', '1')
  })
  await f.click('Create On-Chain Agreement')
  await f.broadcast()
  await f.mined('reverted')
  // Form interaction can legitimately return the content scroll to the top.
  // Restore the scrolled-page condition before checking Toast discoverability.
  main.scrollTop = main.scrollHeight
  const newestToast = host.querySelector('.escrow-toast:last-child')
  const newestBounds = newestToast.getBoundingClientRect()
  const newestClose = newestToast.querySelector('.escrow-toast-close')
  const newestCloseBounds = newestClose.getBoundingClientRect()
  const newestCloseHit = page.elementFromPoint(
    newestCloseBounds.left + newestCloseBounds.width / 2,
    newestCloseBounds.top + newestCloseBounds.height / 2,
  )
  check(host.querySelectorAll('.escrow-toast').length === 4 &&
    main.scrollTop > 0 &&
    newestBounds.top >= host.getBoundingClientRect().top - 0.5 &&
    newestBounds.top < host.getBoundingClientRect().bottom &&
    newestCloseBounds.bottom <= host.getBoundingClientRect().bottom + 0.5 &&
    newestCloseHit === newestClose,
  `A new notification was not discoverable while the page was scrolled down (count=${host.querySelectorAll('.escrow-toast').length}, top=${newestBounds.top}, host=${host.getBoundingClientRect().top}-${host.getBoundingClientRect().bottom}, scroll=${host.scrollTop}/${host.scrollHeight}/${host.clientHeight}, main=${main.scrollTop})`)

  const hostNode = host
  const dismissedToast = toasts[0]
  await f.update(() => dismissedToast.querySelector('.escrow-toast-close').click())
  check(!dismissedToast.isConnected && host.querySelectorAll('.escrow-toast').length === 3,
    'Manual dismissal did not remove only its own notification')
  await f.click('Dashboard')
  check(hostNode.isConnected && hostNode.querySelectorAll('.escrow-toast').length === 3 &&
    !dismissedToast.isConnected,
  'Navigation remounted notifications or replayed a dismissed Toast')
}

for (const height of [640, 480]) {
  scenario(`mobile Toast stack leaves controls reachable at 390x${height}`, checkMobileToastStack, 390, height)
}

scenario('mobile transaction Toast navigation does not reset its timer', async (f) => {
  const timers = new Map()
  const nativeSetTimeout = window.setTimeout
  const nativeClearTimeout = window.clearTimeout
  let nextTimerId = 0
  window.setTimeout = (callback, delay) => {
    const id = ++nextTimerId
    timers.set(id, { callback, delay })
    return id
  }
  window.clearTimeout = (id) => timers.delete(id)

  try {
    await f.start(operations[2])
    await f.click('Approve & Pay On-Chain')
    await f.broadcast()
    await f.mined('success')
    const host = f.container.querySelector('.global-transaction-toast-host')
    const toast = host.querySelector('.escrow-toast-success')
    check(timers.size === 1 && [...timers.values()][0].delay === 5000,
      'Success notification did not retain its five-second timer')
    await f.click('Back to Dashboard')
    check(host.isConnected && host.querySelector('.escrow-toast-success') === toast &&
      timers.size === 1 && nextTimerId === 1,
    'Navigation remounted the Toast or reset its success timer')

    await f.click('Menu')
    await f.click('Create Agreement')
    await f.click('Dashboard')
    check(host.isConnected && host.querySelector('.escrow-toast-success') === toast &&
      timers.size === 1 && nextTimerId === 1,
    'Further navigation remounted the Toast or reset its success timer')
  } finally {
    window.setTimeout = nativeSetTimeout
    window.clearTimeout = nativeClearTimeout
  }
}, 390, 640)

async function run() {
  const results = []
  for (const item of scenarios) results.push(await runScenario(item))
  const bytes = new TextEncoder().encode(JSON.stringify(results))
  document.getElementById('browser-test-results').textContent = btoa(String.fromCharCode(...bytes))
}

void run()
