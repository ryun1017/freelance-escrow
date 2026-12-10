import { act, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../../src/index.css'
import App from '../../src/App'
import AgreementDetail from '../../src/pages/AgreementDetail'
import { EscrowTransactionsContext } from '../../src/hooks/useEscrowTransaction'
import { setMockRpc } from './escrow-io'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.fetch = () => { throw new Error('Network requests must use fixture mocks') }

const localChain = '0x7a69'
const freelancer = `0x${'1'.repeat(40)}`
const client = `0x${'2'.repeat(40)}`
const arbiter = `0x${'3'.repeat(40)}`
const results = []
const scenarios = []

function check(condition, message) {
  if (!condition) throw new Error(message)
}

function deferred() {
  let resolve
  let reject
  const promise = new Promise((accept, decline) => { resolve = accept; reject = decline })
  return { promise, resolve, reject }
}

class MockProvider {
  accounts = [freelancer]
  chain = localChain
  calls = []
  listeners = new Map()
  pending = new Map()
  maxListeners = 0

  hold(method) {
    const response = deferred()
    const queue = this.pending.get(method) ?? []
    queue.push(response)
    this.pending.set(method, queue)
    return response
  }

  async request({ method }) {
    this.calls.push(method)
    const response = this.pending.get(method)?.shift()
    if (response) return response.promise
    if (method === 'eth_accounts' || method === 'eth_requestAccounts') return this.accounts
    if (method === 'eth_chainId') return this.chain
    throw new Error(`Unexpected provider method ${method}`)
  }

  on(event, callback) {
    const listeners = this.listeners.get(event) ?? new Set()
    listeners.add(callback)
    this.listeners.set(event, listeners)
    this.maxListeners = Math.max(this.maxListeners, listeners.size)
  }

  removeListener(event, callback) {
    this.listeners.get(event)?.delete(callback)
  }

  emit(event, value) {
    if (event === 'accountsChanged') this.accounts = value
    if (event === 'chainChanged') this.chain = value
    if (event === 'connect') this.chain = value.chainId
    for (const listener of this.listeners.get(event) ?? []) listener(value)
  }
}

function agreement(title, id = 1, status = 'PENDING') {
  return {
    id, title, client, freelancer, arbiter, status: 'ACTIVE',
    depositedWei: 2n * 10n ** 18n, releasedWei: status === 'PAID' ? 10n ** 18n : 0n, refundedWei: 0n,
    totalDepositedEth: '2', totalReleasedEth: status === 'PAID' ? '1' : '0', totalRefundedEth: '0',
    milestones: [{
      id: 0, title: 'Proof of work', status, amountEth: '1', disputeReason: '',
      evidenceCID: status === 'PENDING' ? '' : 'demo-evidence-after-confirmation',
    }],
  }
}

function dashboardAgreement(releasedWei) {
  return {
    id: 1, title: 'Dashboard Agreement', client, freelancer, arbiter, depositedWei: 2n * 10n ** 18n,
    releasedWei, refundedWei: 0n, totalMilestones: 1, completedMilestones: 0, status: 'ACTIVE',
  }
}

function scenario(name, run) {
  scenarios.push({ name, run })
}

async function runScenario({ name, run }) {
  const container = document.createElement('div')
  document.body.append(container)
  let root = createRoot(container)
  const provider = new MockProvider()
  window.ethereum = provider
  const reads = []
  const rpc = {
    detail(id) {
      const read = { id, ...deferred() }
      reads.push(read)
      return read.promise
    },
    dashboard: async () => [],
    timeline: async () => [],
  }
  setMockRpc(rpc)

  const update = (fn) => act(async () => { fn() })
  const render = (element) => update(() => root.render(element))
  const unmount = async () => {
    if (root) await update(() => root.unmount())
    root = null
  }
  const text = () => container.textContent
  const button = (label) => {
    const element = [...container.querySelectorAll('button')].find((item) => item.textContent === label)
    check(element, `Missing button: ${label}`)
    return element
  }
  const click = (label) => update(() => button(label).click())
  const detail = (overrides = {}) => render(
    <EscrowTransactionsContext value={{
      account: freelancer, chainId: 31337, pending: null, isBusy: () => false,
      start: () => {}, retryReceipt: () => {},
    }}>
      <AgreementDetail
        agreementId={1} connectedAccount={freelancer} connectedChainId={31337} refreshVersion={0}
        onBack={() => {}} {...overrides}
      />
    </EscrowTransactionsContext>,
  )
  const expectWallet = (account, chainName, enabled) => {
    const wallet = container.querySelector('[role="group"][aria-label="Wallet Information"]')
    const address = wallet?.querySelector('.wallet-address code')
    check(address?.title === account && address.textContent === `${account.slice(0, 6)}…${account.slice(-4)}`,
      `Wallet did not show expected account ${account}`)
    check(wallet.textContent.includes(chainName), `Wallet did not show expected network ${chainName}`)
    check(button('Create Agreement').disabled === !enabled, 'Security Mode did not match wallet context')
  }
  const expectDisconnected = () => {
    const wallet = container.querySelector('[role="group"][aria-label="Wallet Information"]')
    check(wallet?.textContent.includes('Wallet disconnected') && !wallet.querySelector('.wallet-address, .wallet-network-name'),
      'A disconnected wallet displayed account or network data')
    check(text().includes('Wallet not connected') && !text().includes('Switch MetaMask to Hardhat Local'),
      'A disconnected wallet was given wrong-network instructions')
    check(button('Create Agreement').disabled, 'Disconnected wallet allowed writes')
  }
  const expectChecking = () => {
    const wallet = container.querySelector('[role="group"][aria-label="Wallet Information"]')
    check(wallet?.textContent.includes('Verifying wallet') && !wallet.querySelector('.wallet-address, .wallet-network-name'),
      'An unverified wallet displayed stale account or network data')
    check(text().includes('Verifying wallet connection and network') && button('Create Agreement').disabled,
      'Wallet verification did not keep writes gated')
  }

  try {
    await run({
      container, provider, reads, rpc, update, render, unmount, text, click, button, detail,
      expectWallet, expectDisconnected, expectChecking,
      app: (strict = false) => render(strict ? <StrictMode><App /></StrictMode> : <App />),
      resolve: (read, data) => update(() => read.resolve(data)),
      reject: (read, message) => update(() => read.reject(new Error(message))),
    })
    check(!provider.calls.some((method) => /sign/i.test(method)), 'A wallet refresh asked for a signature')
    results.push({ name, pass: true })
  } catch (error) {
    results.push({ name, pass: false, error: String(error) })
  } finally {
    await unmount()
    delete window.ethereum
    container.remove()
  }
}

scenario('agreement: request A finishes after B and cannot overwrite it', async ({ detail, reads, resolve, text }) => {
  await detail()
  await detail({ refreshVersion: 1 })
  await resolve(reads[1], agreement('Newest agreement'))
  await resolve(reads[0], agreement('Stale agreement'))
  check(text().includes('Newest agreement') && !text().includes('Stale agreement'), 'Stale data replaced B')
})

scenario('agreement: an old rejection cannot hide a newer success or show an error', async ({ detail, reads, resolve, reject, text }) => {
  await detail()
  await detail({ refreshVersion: 1 })
  await resolve(reads[1], agreement('Newest agreement'))
  await reject(reads[0], 'Obsolete RPC error')
  check(text().includes('Newest agreement') && !text().includes('Obsolete RPC error'), 'Stale failure affected B')
})

scenario('agreement: an old completion cannot clear the new request loading state', async ({ detail, reads, resolve, text }) => {
  await detail()
  await detail({ refreshVersion: 1 })
  await resolve(reads[0], agreement('Stale agreement'))
  check(text().includes('Loading Agreement from blockchain'), 'Obsolete request cleared the loading state')
  check(!text().includes('Stale agreement'), 'Old result appeared while B was loading')
  await resolve(reads[1], agreement('Newest agreement'))
  check(!text().includes('Loading Agreement from blockchain'), 'Current result did not clear loading')
})

for (const [name, context, newId] of [
  ['Agreement ID', { agreementId: 2 }, 2],
  ['account', { connectedAccount: client }, 1],
  ['network', { connectedChainId: 1 }, 1],
]) {
  scenario(`agreement: switching ${name} invalidates pending data`, async ({ detail, reads, resolve, text }) => {
    await detail()
    await detail(context)
    check(reads.length === 2 && reads[1].id === newId, 'The new context did not start its own read')
    await resolve(reads[0], agreement('Old context'))
    check(!text().includes('Old context'), 'Old context updated the view')
    await resolve(reads[1], agreement('New context', newId))
    check(text().includes('New context'), 'The new context never rendered')
    if (name === 'account') check(text().includes('Connected Wallet Role: CLIENT'), 'Role stayed stale')
    if (name === 'network') check(text().includes('Wallet Status: WRONG NETWORK'), 'Wrong network retained a role')
  })
}

scenario('agreement: pending and failed refresh never expose stale payment actions', async ({
  detail, reads, resolve, reject, text, container,
}) => {
  const approveButton = () => [...container.querySelectorAll('button')]
    .find((button) => button.textContent === 'Approve & Pay On-Chain')
  const approveEnabled = () => {
    const button = approveButton()
    return Boolean(button && !button.disabled && !button.closest('[inert]'))
  }

  await detail({ connectedAccount: client })
  await resolve(reads[0], agreement('Previously verified agreement', 1, 'SUBMITTED'))
  check(approveEnabled(), 'Verified submitted milestone must allow client approval')

  await detail({ connectedAccount: client, refreshVersion: 1 })
  check(approveButton() && !approveEnabled() && text().includes('read-only mode'),
    'Pending refresh removed the payment form or exposed the previous payment action')

  await reject(reads[1], 'RPC temporarily unavailable')
  check(text().includes('Blockchain error: RPC temporarily unavailable') &&
    text().includes('read-only mode') && approveButton() && !approveEnabled(),
  'Failed refresh removed the payment form or left its action available')

  await detail({ connectedAccount: client, refreshVersion: 2 })
  check(approveButton() && !approveEnabled(),
    'Retry removed the payment form or re-enabled payment before blockchain verification')
  await resolve(reads[2], agreement('Freshly verified agreement', 1, 'SUBMITTED'))
  check(approveEnabled() && !text().includes('read-only mode'),
    'Verified retry did not restore permitted payment action')
})

scenario('agreement: empty RPC Error message keeps stale actions locked until a verified refresh', async ({
  detail, reads, resolve, reject, text, container,
}) => {
  const approveButton = () => [...container.querySelectorAll('button')]
    .find((button) => button.textContent === 'Approve & Pay On-Chain')
  const canApprove = () => {
    const button = approveButton()
    return Boolean(button && !button.disabled && !button.closest('[inert]'))
  }

  await detail({ connectedAccount: client })
  await resolve(reads[0], agreement('Verified agreement', 1, 'SUBMITTED'))
  check(canApprove(), 'A verified submitted milestone should allow client approval')

  await detail({ connectedAccount: client, refreshVersion: 1 })
  check(approveButton() && !canApprove(), 'Pending refresh enabled a stale payment action')

  // The mock helper rejects with new Error(''), which has an empty message.
  await reject(reads[1], '')
  check(approveButton() && !canApprove() &&
    text().includes('Blockchain error: Failed to load Agreement Detail.') &&
    text().includes('read-only mode'),
  'An empty Error.message re-enabled a stale payment action or hid the read failure')

  await detail({ connectedAccount: client, refreshVersion: 2 })
  check(approveButton() && !canApprove(), 'Pending retry enabled a stale payment action')
  await resolve(reads[2], agreement('Reverified agreement', 1, 'SUBMITTED'))
  check(canApprove() && !text().includes('read-only mode') && !text().includes('Blockchain error:'),
    'A successful retry failed to restore verified payment actions')
})

scenario('agreement: completion after unmount cannot mount a timeline or render old data', async ({ detail, reads, resolve, unmount, rpc, text }) => {
  let timelineReads = 0
  rpc.timeline = async () => { timelineReads += 1; return [] }
  await detail()
  await unmount()
  await resolve(reads[0], agreement('Unmounted context'))
  check(timelineReads === 0 && text() === '', 'Completion after cleanup changed the view')
})

scenario('agreement: confirmed transaction refreshes Detail, Dashboard, Balance Bar and Timeline', async ({
  app, click, reads, resolve, rpc, text, container,
}) => {
  let dashboardReads = 0
  const timelines = []
  rpc.dashboard = async () => [dashboardAgreement(dashboardReads++ > 0 ? 10n ** 18n : 0n)]
  rpc.timeline = (id) => {
    const read = { id, ...deferred() }
    timelines.push(read)
    return read.promise
  }
  await app()
  await click('View Details')
  await resolve(reads[0], agreement('Agreement before confirmation'))
  await click('Confirm evidence (mock)')
  check(dashboardReads === 2 && reads.length === 2, 'Confirmation did not start both agreement reads')
  check(timelines.length === 2 && timelines[1].id === 1, 'Confirmation did not refresh the timeline')
  await resolve(timelines[1], [{
    eventName: 'MilestoneSubmitted', milestoneId: 0, transactionHash: 'timeline-after-confirmation',
    logIndex: 0, timestamp: 1,
  }])
  await resolve(timelines[0], [])
  await resolve(reads[1], agreement('Agreement after confirmation', 1, 'PAID'))
  check(text().includes('Agreement after confirmation') && text().includes('demo-evidence-after-confirmation'), 'Detail did not update')
  check(container.querySelector('.detail-event code')?.title === 'timeline-after-confirmation', 'New timeline was overwritten or hidden')
  await click('Back to Dashboard')
  const bar = container.querySelector('.escrow-balance-track')
  check(bar?.getAttribute('aria-label') === 'Locked 1 ETH, Released 1 ETH, Refunded 0 ETH', 'Refreshed wei did not reach Balance Bar')
})

scenario('wallet: overlapping refreshes publish only the latest snapshot', async ({ app, provider, update, resolve, expectWallet }) => {
  await app()
  const first = provider.hold('eth_chainId')
  const second = provider.hold('eth_chainId')
  await update(() => provider.emit('accountsChanged', [client]))
  await update(() => provider.emit('accountsChanged', [arbiter]))
  await resolve(second, localChain)
  await resolve(first, '0x1')
  expectWallet(arbiter, 'Anvil / Hardhat Local', true)
})

scenario('wallet: pending verification does not claim a disconnected or connected state', async ({
  app, provider, resolve, expectChecking, expectWallet,
}) => {
  const accounts = provider.hold('eth_accounts')
  await app()
  expectChecking()
  await resolve(accounts, [client])
  expectWallet(client, 'Anvil / Hardhat Local', true)
})

scenario('wallet: failed verification is distinct from disconnect and wrong network', async ({
  app, provider, update, expectChecking, container, button,
}) => {
  const chain = provider.hold('eth_chainId')
  await app()
  expectChecking()
  await update(() => chain.reject(new Error('Network read failed')))
  const wallet = container.querySelector('[role="group"][aria-label="Wallet Information"]')
  check(wallet.textContent.includes('Wallet unverified') &&
    !wallet.querySelector('.wallet-address, .wallet-network-name') &&
    container.textContent.includes('Wallet status could not be verified') &&
    !container.textContent.includes('Switch MetaMask to Hardhat Local') &&
    button('Create Agreement').disabled,
  'A failed wallet read was misrepresented as disconnected, connected or on a wrong network')
})

scenario('wallet: accountsChanged supersedes a pending eth_accounts result', async ({ app, provider, update, resolve, expectWallet }) => {
  const old = provider.hold('eth_accounts')
  await app()
  await update(() => provider.emit('accountsChanged', [client]))
  await resolve(old, [freelancer])
  expectWallet(client, 'Anvil / Hardhat Local', true)
})

scenario('wallet: chainChanged supersedes a pending chain read and blocks writes', async ({ app, provider, update, resolve, expectWallet }) => {
  const old = provider.hold('eth_chainId')
  await app()
  await update(() => provider.emit('chainChanged', '0x1'))
  await resolve(old, localChain)
  expectWallet(freelancer, 'Ethereum Mainnet', false)
})

scenario('wallet: disconnect invalidates a pending refresh', async ({ app, provider, update, resolve, expectDisconnected }) => {
  const old = provider.hold('eth_chainId')
  await app()
  await update(() => provider.emit('disconnect', { code: 4900 }))
  await resolve(old, localChain)
  await update(() => provider.emit('chainChanged', localChain))
  expectDisconnected()
})

scenario('wallet: an empty account event clears state and invalidates older reads', async ({ app, provider, update, resolve, expectDisconnected }) => {
  await app()
  const old = provider.hold('eth_chainId')
  await update(() => provider.emit('accountsChanged', [client]))
  await update(() => provider.emit('accountsChanged', []))
  await resolve(old, localChain)
  expectDisconnected()
})

scenario('wallet: account and chain changes between awaits never publish a mixed snapshot', async ({
  app, provider, update, resolve, expectChecking, expectWallet,
}) => {
  const staleChain = provider.hold('eth_chainId')
  await app()
  const staleAccounts = provider.hold('eth_accounts')
  await update(() => provider.emit('chainChanged', '0x1'))
  const newChain = provider.hold('eth_chainId')
  await update(() => provider.emit('accountsChanged', [client]))
  await resolve(staleChain, localChain)
  await resolve(staleAccounts, [freelancer])
  expectChecking()
  await resolve(newChain, '0x1')
  expectWallet(client, 'Ethereum Mainnet', false)
})

scenario('wallet: wrong network blocks detail actions; returning restores the detail', async ({
  app, provider, update, expectWallet, rpc, click, reads, resolve, text,
}) => {
  rpc.dashboard = async () => [dashboardAgreement(0n)]
  await app()
  await click('View Details')
  await update(() => provider.emit('chainChanged', '0x1'))
  expectWallet(freelancer, 'Ethereum Mainnet', false)
  check(text().includes('Connected wallet is on the wrong network'), 'Wrong network kept detail actions enabled')
  await update(() => provider.emit('chainChanged', localChain))
  expectWallet(freelancer, 'Anvil / Hardhat Local', true)
  await resolve(reads[1], agreement('Restored local detail'))
  await resolve(reads[0], agreement('Stale local detail'))
  check(text().includes('Restored local detail'), 'Returning to local chain did not reload detail')
})

for (const [label, chain, network, allowed] of [
  ['local chain', '0x7a69', 'Anvil / Hardhat Local', true],
  ['wrong chain', '0x1', 'Ethereum Mainnet', false],
  ['partially parseable chain', '0x7a69oops', 'Unknown network', false],
  ['empty chain', '', 'Unknown network', false],
  ['malformed hex chain', '7a69', 'Unknown network', false],
  ['leading zero', '0x07a69', 'Unknown network', false],
  ['unsafe integer', '0x20000000000000', 'Unknown network', false],
]) {
  scenario(`R12: provider RPC ${label} has the correct write gate`, async ({ app, provider, container, expectWallet }) => {
    provider.chain = chain
    await app()
    expectWallet(freelancer, network, allowed)
    if (!allowed && network === 'Unknown network') {
      check(container.querySelector('.wallet-network .status-badge').textContent === 'Network unverified' &&
        container.textContent.includes('Wallet network could not be verified') &&
        !container.textContent.includes('Switch MetaMask to Hardhat Local'),
      'An unknown network was presented as a verified wrong network')
    }
  })
}

scenario('R12: malformed chainChanged closes the write gate until a valid event arrives', async ({
  app, provider, update, expectWallet, container,
}) => {
  await app()
  expectWallet(freelancer, 'Anvil / Hardhat Local', true)
  await update(() => provider.emit('chainChanged', '0x7a69oops'))
  expectWallet(freelancer, 'Unknown network', false)
  check(!container.textContent.includes('Switch MetaMask to Hardhat Local'),
    'An unknown chain was presented as a known wrong network')
  await update(() => provider.emit('chainChanged', localChain))
  expectWallet(freelancer, 'Anvil / Hardhat Local', true)
})

scenario('wallet: a provider connect refreshes silently after disconnect', async ({ app, provider, update, expectWallet }) => {
  await app()
  await update(() => provider.emit('disconnect', { code: 4900 }))
  provider.accounts = [arbiter]
  await update(() => provider.emit('connect', { chainId: localChain }))
  expectWallet(arbiter, 'Anvil / Hardhat Local', true)
  check(!provider.calls.includes('eth_requestAccounts'), 'Passive reconnect opened a wallet prompt')
})

scenario('wallet: a pending user connection cannot reconnect after a disconnect', async ({
  app, provider, click, update, resolve, expectDisconnected,
}) => {
  provider.accounts = []
  await app()
  const pending = provider.hold('eth_requestAccounts')
  await click('Connect MetaMask')
  await update(() => provider.emit('disconnect', { code: 4900 }))
  await resolve(pending, [freelancer])
  expectDisconnected()
})

scenario('wallet: a user-initiated reconnect can restore a disconnected provider', async ({ app, provider, update, click, expectWallet }) => {
  await app()
  await update(() => provider.emit('disconnect', { code: 4900 }))
  provider.accounts = [client]
  await click('Connect MetaMask')
  expectWallet(client, 'Anvil / Hardhat Local', true)
  check(provider.calls.filter((method) => method === 'eth_requestAccounts').length === 1, 'Reconnect was not user initiated exactly once')
})

scenario('wallet: unmount removes listeners and stops pending reads', async ({ app, provider, unmount, resolve }) => {
  const old = provider.hold('eth_accounts')
  await app()
  await unmount()
  await resolve(old, [freelancer])
  check([...provider.listeners.values()].every((listeners) => listeners.size === 0), 'Provider listeners leaked')
  check(provider.calls.join() === 'eth_accounts', 'An unmounted read continued or prompted')
})

scenario('wallet: React StrictMode never duplicates listeners or publishes the first setup result', async ({
  app, provider, unmount, resolve, expectWallet,
}) => {
  const old = provider.hold('eth_accounts')
  provider.accounts = [client]
  await app(true)
  await resolve(old, [freelancer])
  expectWallet(client, 'Anvil / Hardhat Local', true)
  check(provider.listeners.size === 4 && provider.maxListeners === 1, 'StrictMode duplicated or omitted listeners')
  check(!provider.calls.includes('eth_requestAccounts'), 'StrictMode opened a wallet prompt')
  await unmount()
  check([...provider.listeners.values()].every((listeners) => listeners.size === 0), 'Final cleanup leaked listeners')
})

scenario('shell: wallet copy uses the full account and provides success or manual fallback', async ({
  app, container, provider, update, text,
}) => {
  const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
  let copied
  let unavailable = false
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { async writeText(account) {
      if (unavailable) throw new Error('Clipboard unavailable in the fixture')
      copied = account
    } },
  })
  try {
    await app()
    const copy = () => container.querySelector('button[aria-label="Copy wallet address"]')
    await update(() => copy().click())
    check(copied === freelancer && text().includes('Address copied'), 'Copy used a shortened address or omitted feedback')
    await update(() => provider.emit('accountsChanged', [client]))
    check(!text().includes('Address copied'), 'Copy feedback leaked into a different account')
    unavailable = true
    await update(() => copy().click())
    check(text().includes(`Copy manually: ${client}`), 'An unavailable clipboard left no way to copy the full address')
  } finally {
    if (original) Object.defineProperty(navigator, 'clipboard', original)
    else delete navigator.clipboard
  }
})

scenario('detail: precise escrow, copy and You marker follow the verified participant context', async ({
  detail, reads, resolve, container, update, text,
}) => {
  const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
  let copied
  let unavailable = false
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
    async writeText(address) {
      if (unavailable) throw new Error('Clipboard unavailable in fixture')
      copied = address
    },
  } })
  const depositedWei = 9007199254740993123456789012345678n
  const data = { ...agreement('Escrow precision', 1, 'PAID'), status: 'COMPLETED', depositedWei,
    releasedWei: depositedWei - 2n, refundedWei: 1n }
  const markedRole = () => container.querySelector('.detail-participant dt:has(.status-badge)')?.textContent.trim()
  const copy = (role) => update(() => container.querySelector(`button[aria-label="Copy ${role} address"]`).click())
  try {
    await detail()
    await resolve(reads[0], data)
    const values = [...container.querySelectorAll('.detail-payment dd')].map((value) => value.textContent)
    check(values.join('|') === '9007199254740993.123456789012345678 ETH|9007199254740993.123456789012345676 ETH|0.000000000000000001 ETH|0.000000000000000001 ETH',
      'Payment Overview changed exact wei values')
    check(container.querySelector('.detail-balance .escrow-balance-track').getAttribute('aria-label').includes('Locked 0.000000000000000001 ETH'),
      'Balance Bar and Payment Overview disagree')
    check(markedRole() === 'Freelancer You', 'Initial participant marker is incorrect')
    await copy('Arbiter')
    check(copied === arbiter && text().includes('Copied to clipboard'), 'Copy did not use the full participant address')
    unavailable = true
    await copy('Client')
    check(text().includes(`Copy manually: ${client}`), 'Copy fallback did not expose the full address')
    await detail({ connectedAccount: client })
    check(!container.querySelector('.detail-participants'), 'Account switch displayed stale participant details')
    await resolve(reads[1], data)
    check(markedRole() === 'Client You' && !text().includes('Copied to clipboard'), 'Participant marker or feedback was stale')
    await detail({ connectedAccount: client, connectedChainId: 1 })
    await resolve(reads[2], data)
    check(!markedRole() && text().includes('Wallet Status: WRONG NETWORK') && text().includes('Connected wallet is on the wrong network'),
      'Wrong network kept a participant role')
    await detail({ connectedAccount: null })
    await resolve(reads[3], data)
    check(!markedRole() && text().includes('Wallet Status: NOT CONNECTED') &&
      text().includes('Wallet not connected. Connect MetaMask to identify your role.'),
    'Disconnected context kept a participant role')
    const visitor = `0x${'4'.repeat(40)}`
    await detail({ connectedAccount: visitor, connectedChainId: 31337 })
    await resolve(reads[4], data)
    check(text().includes('Connected Wallet Role: VISITOR') &&
      text().includes('Connected wallet is not a participant in this agreement.'),
    'A verified non-participant was not identified as a visitor')
  } finally {
    if (original) Object.defineProperty(navigator, 'clipboard', original)
    else delete navigator.clipboard
  }
})

scenario('detail: timeline preserves event order and ko-KR date, with loading, retry and full hash copy', async ({
  detail, reads, resolve, reject, container, rpc, click, update, text,
}) => {
  const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
  let copied
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { async writeText(value) { copied = value } } })
  const timelineReads = []
  rpc.timeline = () => {
    const read = deferred()
    timelineReads.push(read)
    return read.promise
  }
  const firstHash = '0x' + 'a'.repeat(64)
  const timestamp = 1765000000
  try {
    await detail()
    check(text().includes('Loading Agreement from blockchain'), 'Missing agreement loading state')
    await resolve(reads[0], agreement('Timeline test'))
    check(text().includes('Loading blockchain events...') && container.querySelector('.detail-timeline-header button').disabled,
      'Timeline loading state or refresh guard missing')
    await reject(timelineReads[0], 'Timeline RPC unavailable')
    check(text().includes('Failed to load timeline: Timeline RPC unavailable'), 'Timeline read error was hidden')
    await click('Refresh Timeline')
    await resolve(timelineReads[1], [])
    check(text().includes('No blockchain events found for this agreement.'), 'Missing timeline empty state')
    await click('Refresh Timeline')
    await resolve(timelineReads[2], [
      { eventName: 'EscrowCreated', milestoneId: null, transactionHash: firstHash, blockNumber: 12n, logIndex: 1, timestamp },
      { eventName: 'Deposited', milestoneId: null, transactionHash: firstHash, blockNumber: 12n, logIndex: 2, timestamp },
      { eventName: 'DisputeRaised', milestoneId: 1, transactionHash: '0x' + 'b'.repeat(64), blockNumber: 13n, logIndex: 0, timestamp: timestamp + 2 },
    ])
    const events = [...container.querySelectorAll('.detail-event')]
    check(events.map((event) => event.querySelector('h4').textContent).join('|') === 'Agreement Created|ETH Deposited|Dispute Raised',
      'Timeline changed block and log order')
    check(events[0].querySelector('time').textContent === new Date(timestamp * 1000).toLocaleString('ko-KR') &&
      events[2].textContent.includes('Milestone #2'), 'Timeline lost ko-KR or milestone context')
    const displayed = events[0].querySelector('code')
    check(displayed.title === firstHash && displayed.textContent.length < firstHash.length, 'Timeline did not shorten the displayed hash')
    await update(() => events[0].querySelector('button[aria-label="Copy transaction hash"]').click())
    check(copied === firstHash && events[0].textContent.includes('Copied to clipboard') && !events[0].querySelector('a'),
      'Timeline did not copy the full hash or introduced an explorer link')
  } finally {
    if (original) Object.defineProperty(navigator, 'clipboard', original)
    else delete navigator.clipboard
  }
})

scenario('detail: empty and failed agreement reads have separate states', async ({ detail, reads, resolve, reject, text }) => {
  await detail()
  await reject(reads[0], 'Cannot read agreement')
  check(text().includes('Blockchain error: Cannot read agreement') && !text().includes('Agreement not found.'), 'Read failure was replaced by an empty state')
  await detail({ agreementId: 2 })
  await resolve(reads[1], null)
  check(text().includes('Agreement not found.') && !text().includes('Cannot read agreement'), 'Empty result retained a previous error')
})

async function run() {
  for (const item of scenarios) await runScenario(item)
  const bytes = new TextEncoder().encode(JSON.stringify(results))
  document.getElementById('browser-test-results').textContent = btoa(String.fromCharCode(...bytes))
}

void run()
