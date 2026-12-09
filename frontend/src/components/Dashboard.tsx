import { useState } from 'react'
import { formatEther } from 'viem'
import type { Agreement, AgreementStatus } from '../data/mockAgreements'
import AgreementCard from './AgreementCard'
import DashboardIcon from './DashboardIcon'
import './Dashboard.css'

export type DashboardData =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; agreements: Agreement[] }

type DashboardWallet =
  | { status: 'checking' | 'disconnected' | 'unknown-network' | 'unverified' | 'wrong-network' }
  | { status: 'ready'; address: string }

type Scope = 'all' | 'mine'
type StatusFilter = 'ALL' | AgreementStatus
const scopes: { value: Scope; label: string }[] = [
  { value: 'all', label: 'All Agreements' },
  { value: 'mine', label: 'My Agreements' },
]
const statuses: { value: StatusFilter; label: string }[] = [
  { value: 'ALL', label: 'All statuses' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'DISPUTED', label: 'Disputed' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'CANCELLED', label: 'Cancelled' },
]

interface DashboardProps {
  data: DashboardData
  wallet: DashboardWallet
  onCreate: () => void
  onRefresh: () => void
  onViewDetails: (agreementId: number) => void
}

function PlatformStats({ agreements }: { agreements: Agreement[] }) {
  let deposited = 0n
  let released = 0n
  let refunded = 0n
  for (const agreement of agreements) {
    deposited += agreement.depositedWei
    released += agreement.releasedWei
    refunded += agreement.refundedWei
  }

  const stats = [
    { icon: 'contracts', label: 'Total Contracts', value: agreements.length },
    { icon: 'deposited', label: 'Total Deposited', value: `${formatEther(deposited)} ETH` },
    { icon: 'released', label: 'Total Released', value: `${formatEther(released)} ETH` },
    { icon: 'refunded', label: 'Total Refunded', value: `${formatEther(refunded)} ETH` },
    { icon: 'locked', label: 'Total Locked', value: `${formatEther(deposited - released - refunded)} ETH` },
  ] as const

  return (
    <div className="stats-grid">
      {stats.map(({ icon, label, value }) => (
        <div key={icon} className={`card stat-card stat-${icon}`}>
          <span className="stat-icon"><DashboardIcon name={icon} /></span>
          <p>{label}</p>
          <h3>{value}</h3>
        </div>
      ))}
    </div>
  )
}

function AgreementDirectory({ agreements, wallet, scope, onScopeChange, status, onStatusChange, onViewDetails }: {
  agreements: Agreement[]
  wallet: DashboardWallet
  scope: Scope
  onScopeChange: (scope: Scope) => void
  status: StatusFilter
  onStatusChange: (status: StatusFilter) => void
  onViewDetails: DashboardProps['onViewDetails']
}) {
  const mine = scope === 'mine'
  const account = wallet.status === 'ready' ? wallet.address.toLowerCase() : null
  const scoped = !mine ? agreements : account === null ? [] : agreements.filter((agreement) =>
    [agreement.client, agreement.freelancer, agreement.arbiter].some((address) => address.toLowerCase() === account),
  )
  const visible = status === 'ALL' ? scoped : scoped.filter((item) => item.status === status)

  const walletMessage = !mine ? null
    : wallet.status === 'checking' ? 'Verifying wallet connection and network before showing My Agreements.'
      : wallet.status === 'disconnected' ? 'Wallet not connected. Connect MetaMask to view your agreements.'
        : wallet.status === 'unknown-network'
          ? 'Wallet network could not be verified. Reconnect MetaMask and verify Hardhat Local (31337).'
          : wallet.status === 'unverified'
            ? 'Wallet status could not be verified. Reconnect MetaMask to view your agreements.'
            : wallet.status === 'wrong-network'
              ? 'Connected wallet is on the wrong network. Switch MetaMask to Hardhat Local (31337) to view your agreements.'
              : null
  const emptyMessage = scoped.length === 0
    ? mine ? 'This wallet is not a participant in any agreement.' : 'No agreements have been created on-chain yet.'
    : 'No agreements match this status.'

  return (
    <section className="agreement-directory" aria-labelledby="agreements-heading">
      <div className="directory-controls">
        <header className="directory-header">
          <h2 id="agreements-heading">Agreements</h2>
          <p role="status" className="agreement-count">
            {walletMessage ? 'My Agreements unavailable' : `${visible.length} ${visible.length === 1 ? 'agreement' : 'agreements'}`}
          </p>
        </header>
        <div className="directory-filters">
          <div className="scope-filter" role="group" aria-label="Agreement scope">
            {scopes.map(({ value, label }) => (
              <button type="button" key={value} aria-pressed={scope === value} onClick={() => onScopeChange(value)}>
                {label}
              </button>
            ))}
          </div>
          <div className="status-filter" role="group" aria-label="Agreement status">
            {statuses.map(({ value, label }) => (
              <button type="button" key={value} aria-pressed={status === value} onClick={() => onStatusChange(value)}>
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>
      {visible.length === 0 ? (
        <div className={`panel directory-state ${walletMessage ? 'directory-state-warning' : ''}`} role="status">
          <span className="stat-icon"><DashboardIcon name={walletMessage ? 'locked' : 'contracts'} /></span>
          <p><strong>{walletMessage ? 'Check your wallet' : 'No agreements to show'}</strong></p>
          <p>{walletMessage ?? emptyMessage}</p>
        </div>
      ) : (
        <div className="agreement-grid">
          {visible.map((agreement) => <AgreementCard key={agreement.id} agreement={agreement} onViewDetails={onViewDetails} />)}
        </div>
      )}
    </section>
  )
}

export default function Dashboard({ data, wallet, onCreate, onRefresh, onViewDetails }: DashboardProps) {
  const [scope, setScope] = useState<Scope>('all')
  const [status, setStatus] = useState<StatusFilter>('ALL')

  return (
    <div className="dashboard">
      <section className="dashboard-hero" aria-labelledby="dashboard-heading">
        <div className="dashboard-hero-content">
          <h2 id="dashboard-heading">Manage your escrow agreements</h2>
          <p>Track on-chain agreements, milestone progress, and where escrow payments stand.</p>
          <button type="button" className="button button-primary dashboard-create"
            disabled={wallet.status !== 'ready'} onClick={onCreate}>
            <DashboardIcon name="plus" />Create Agreement
          </button>
        </div>
        <div className="dashboard-hero-art" aria-hidden="true">
          <span><DashboardIcon name="locked" /></span>
        </div>
      </section>

      <section className="platform-overview" aria-labelledby="platform-heading">
        <div className="platform-header">
          <div>
            <h2 id="platform-heading">Platform Overview</h2>
            <p>Source: Hardhat Local · All on-chain agreements</p>
          </div>
          <button type="button" className="button button-outline dashboard-refresh"
            disabled={data.status === 'loading'} onClick={onRefresh}>
            <DashboardIcon name="refresh" />Refresh Blockchain Data
          </button>
        </div>
        {data.status === 'loading' && (
          <div className="panel dashboard-read-state" role="status">
            <strong>Loading agreements from smart contract...</strong>
            <p>Reading agreement and escrow balances from Hardhat Local.</p>
          </div>
        )}
        {data.status === 'error' && (
          <div className="notice notice-error dashboard-read-state" role="alert">
            <strong>Blockchain error: {data.message}</strong>
            <p>Use Refresh Blockchain Data to try again.</p>
          </div>
        )}
        {data.status === 'ready' && <PlatformStats agreements={data.agreements} />}
      </section>

      {data.status === 'ready' && (
        <AgreementDirectory agreements={data.agreements} wallet={wallet} scope={scope} onScopeChange={setScope}
          status={status} onStatusChange={setStatus} onViewDetails={onViewDetails} />
      )}
    </div>
  )
}
