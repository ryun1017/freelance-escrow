import { useRef, useState, type ReactNode } from 'react'
import '../App.css'
import { ESCROW_CHAIN_ID } from '../contracts/escrowConfig'
import type { WalletStatus } from '../hooks/useWallet'

export type AppPage = 'dashboard' | 'create' | 'detail'
type NavigationPage = Exclude<AppPage, 'detail'>

interface WalletPresentation {
  account: string | null
  chainId: number | null
  status: WalletStatus
  networkName: string
  isCorrectNetwork: boolean
  writeDisabledMessage: string | null
  loading: boolean
  onConnect: () => void
}

interface AppShellProps {
  page: AppPage
  agreementId: number | null
  wallet: WalletPresentation
  onNavigate: (page: NavigationPage) => void
  feedback: ReactNode
  notifications: ReactNode
  children: ReactNode
}

function WalletAddress({ account }: { account: string }) {
  const [copyStatus, setCopyStatus] = useState<'copied' | 'unavailable' | null>(null)
  const shortAddress = `${account.slice(0, 6)}…${account.slice(-4)}`

  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(account)
      setCopyStatus('copied')
    } catch {
      setCopyStatus('unavailable')
    }
  }

  return (
    <div className="wallet-address">
      <span className="wallet-address-control">
        <code title={account}>{shortAddress}</code>
        <button
          type="button"
          className="button button-ghost wallet-copy"
          aria-label="Copy wallet address"
          title="Copy wallet address"
          onClick={copyAddress}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="8" y="8" width="12" height="12" rx="2" />
            <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
          </svg>
        </button>
      </span>
      <span role="status" className="wallet-copy-feedback">
        {copyStatus === 'copied' && 'Address copied'}
        {copyStatus === 'unavailable' && <>Copy manually: <code>{account}</code></>}
      </span>
    </div>
  )
}

function AppShell({ page, agreementId, wallet, onNavigate, feedback, notifications, children }: AppShellProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuToggle = useRef<HTMLButtonElement>(null)
  const title = page === 'create' ? 'Create Agreement'
    : page === 'detail' ? `Agreement #${agreementId}`
      : 'Dashboard'
  const walletStatus = wallet.status === 'checking' ? 'Verifying wallet'
    : wallet.status === 'disconnected' ? 'Wallet disconnected'
      : wallet.status === 'unverified' ? 'Wallet unverified'
        : wallet.status === 'unknown-network' ? 'Network unverified'
          : wallet.isCorrectNetwork ? 'Wallet connected'
            : 'Wrong network'
  const walletStatusTone = wallet.status === 'connected'
    ? wallet.isCorrectNetwork ? 'status-success' : 'status-warning'
    : wallet.status === 'disconnected' ? '' : 'status-warning'

  function navigate(nextPage: NavigationPage) {
    onNavigate(nextPage)
    setMenuOpen(false)
    if (menuOpen) menuToggle.current?.focus()
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <aside className="app-sidebar">
        <div className="sidebar-header">
          <div className="app-brand">
            <span className="app-brand-mark">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 3 3.5 7.5 12 12l8.5-4.5L12 3ZM3.5 12l8.5 4.5 8.5-4.5M3.5 16.5 12 21l8.5-4.5" />
              </svg>
            </span>
            <span>FreelanceEscrow</span>
          </div>
          <button
            ref={menuToggle}
            type="button"
            className="button button-outline navigation-toggle"
            aria-expanded={menuOpen}
            aria-controls="main-navigation"
            onClick={() => setMenuOpen((open) => !open)}
          >
            Menu
          </button>
        </div>

        <nav id="main-navigation" aria-label="Main navigation" data-open={menuOpen}>
          <button
            type="button"
            className="sidebar-link"
            aria-current={page === 'dashboard' ? 'page' : page === 'detail' ? 'location' : undefined}
            onClick={() => navigate('dashboard')}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="3" y="3" width="7" height="7" rx="1" />
              <rect x="14" y="3" width="7" height="7" rx="1" />
              <rect x="3" y="14" width="7" height="7" rx="1" />
              <rect x="14" y="14" width="7" height="7" rx="1" />
            </svg>
            Dashboard
          </button>
          <button
            type="button"
            className="sidebar-link"
            aria-current={page === 'create' ? 'page' : undefined}
            disabled={!wallet.isCorrectNetwork}
            title={!wallet.isCorrectNetwork ? wallet.writeDisabledMessage ?? undefined : undefined}
            onClick={() => navigate('create')}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="4" y="4" width="16" height="16" rx="3" />
              <path d="M8 12h8m-4-4v8" />
            </svg>
            Create Agreement
          </button>
        </nav>

        <div className="sidebar-network">
          <span className="network-indicator" aria-hidden="true" />
          <div>
            <strong>Hardhat Local</strong>
            <p>Chain ID {ESCROW_CHAIN_ID} · Test funds only</p>
          </div>
        </div>
      </aside>

      <div className="app-workspace">
        <header className="app-topbar">
          <h1>{title}</h1>
          <div className="wallet-summary" role="group" aria-label="Wallet Information">
            <div className="wallet-network">
              <span className={`status-badge ${walletStatusTone}`}>
                {walletStatus}
              </span>
              {wallet.account && (
                <span className="wallet-network-name">
                  {wallet.networkName}{wallet.chainId !== null && ` · ${wallet.chainId}`}
                </span>
              )}
            </div>
            {wallet.account && wallet.status !== 'checking' && wallet.status !== 'unverified' &&
              <WalletAddress key={wallet.account} account={wallet.account} />}
            <button
              type="button"
              className={`button ${wallet.account ? 'button-outline' : 'button-primary'}`}
              onClick={wallet.onConnect}
              disabled={wallet.loading}
            >
              {wallet.loading ? 'Connecting...' : wallet.account ? 'Reconnect Wallet' : 'Connect MetaMask'}
            </button>
          </div>
        </header>
        <main id="main-content" className="app-main" tabIndex={-1} aria-label={title}>
          {feedback}
          {children}
        </main>
        {notifications}
      </div>
    </div>
  )
}

export default AppShell
