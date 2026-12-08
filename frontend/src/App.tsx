
import { useCallback, useEffect, useState } from 'react'
import './App.css'
import Dashboard from './components/Dashboard'
import CreateAgreement from './pages/CreateAgreement'
import AgreementDetail from './pages/AgreementDetail'
import type { Agreement } from './data/mockAgreements'
import { fetchDashboardAgreements } from './contracts/escrowAdapter'
import { ESCROW_CHAIN_ID } from './contracts/escrowConfig'
import { useWallet } from './hooks/useWallet'
import { EscrowTransactionsContext, useAppTransactions } from './hooks/useEscrowTransaction'
import type { TransactionScope } from './contracts/escrowTransactions'

function App() {
  const { account, chainId, loading, error, connectWallet } = useWallet()
  const isWalletConnected = account !== null

  const isCorrectNetwork =
    isWalletConnected && chainId === ESCROW_CHAIN_ID

  const securityWarning = !isWalletConnected
    ? 'Security Mode: Connect MetaMask to use escrow transactions.'
    : !isCorrectNetwork
      ? 'Security Warning: Wrong network detected. Switch MetaMask to Hardhat Local (31337).'
      : null

  const [page, setPage] = useState<
    'dashboard' | 'create' | 'detail'
  >('dashboard')

  const [selectedAgreementId, setSelectedAgreementId] =
    useState<number | null>(null)

  // On-chain Dashboard data
  const [agreements, setAgreements] = useState<Agreement[] | null>(null)
  const [agreementsLoading, setAgreementsLoading] = useState(true)
  const [agreementsError, setAgreementsError] = useState('')
  const [refreshCount, setRefreshCount] = useState(0)
  const [detailVersions, setDetailVersions] = useState<Record<number, number>>({})

  const invalidateDashboard = useCallback(() => {
    setRefreshCount((count) => count + 1)
  }, [])

  const notifyChainUpdated = useCallback(({ agreementId }: TransactionScope) => {
    invalidateDashboard()
    if (agreementId !== undefined) {
      setDetailVersions((versions) => ({ ...versions, [agreementId]: (versions[agreementId] ?? 0) + 1 }))
    }
  }, [invalidateDashboard])
  const transactions = useAppTransactions(notifyChainUpdated, invalidateDashboard)
  const { pending } = transactions

  // Read real agreements from Hardhat
  useEffect(() => {
    let active = true

    async function loadAgreements() {
      setAgreementsLoading(true)
      setAgreementsError('')

      try {
        const data = await fetchDashboardAgreements()

        if (active) {
          setAgreements(data)
        }
      } catch (err) {
        if (active) {
          setAgreements(null)
          setAgreementsError(
            err instanceof Error
              ? err.message
              : 'Failed to load blockchain agreements.'
          )
        }
      } finally {
        if (active) {
          setAgreementsLoading(false)
        }
      }
    }

    void loadAgreements()

    return () => {
      active = false
    }
  }, [refreshCount])

  const networkName =
    chainId === 31337 ? 'Anvil / Hardhat Local'
      : chainId === 11155111 ? 'Sepolia Testnet'
        : chainId === 1 ? 'Ethereum Mainnet'
          : chainId === null ? 'Not connected'
            : `Unknown Network (${chainId})`

  return (
    <main style={{ padding: '40px', maxWidth: '700px', margin: 'auto' }}>
      <h1>FreelanceEscrow DApp</h1>
      <p>Decentralized Freelance Payment Platform</p>
      {securityWarning && (
        <div
          role="alert"
          style={{
            marginTop: 20,
            padding: 16,
            border: '1px solid #f59e0b',
            borderRadius: 10,
            backgroundColor: '#fffbeb',
            color: '#92400e',
            fontWeight: 600,
            textAlign: 'left',
          }}
        >
          {securityWarning}
        </div>
      )}

      <button onClick={connectWallet} disabled={loading}>
        {loading
          ? 'Connecting...'
          : account
            ? 'Reconnect Wallet'
            : 'Connect MetaMask'}
      </button>

      {account && (
        <section style={{ marginTop: '30px', textAlign: 'left' }}>
          <h2>Wallet Information</h2>
          <p><strong>Address:</strong> {account}</p>
          <p><strong>Network:</strong> {networkName}</p>
          <p><strong>Chain ID:</strong> {chainId}</p>
        </section>
      )}

      {error && (
        <p role="alert" style={{ color: 'red' }}>
          {error}
        </p>
      )}

      {pending && (
        <section aria-label="Pending escrow transaction">
          <p role="status">
            {pending.scope.operation}
            {pending.scope.agreementId !== undefined && ` · Agreement #${pending.scope.agreementId}`}
            {' — '}
            {pending.phase === 'signing'
              ? 'Preparing transaction or awaiting MetaMask confirmation.'
              : pending.phase === 'confirming'
                ? 'Waiting for an on-chain receipt.'
                : 'Receipt unavailable. Check MetaMask activity or retry the receipt check.'}
          </p>
          {pending.phase !== 'signing' && <p style={{ overflowWrap: 'anywhere' }}>{pending.hash}</p>}
          {pending.phase === 'unverified' && (
            <button type="button" onClick={transactions.retryReceipt}>Check Receipt Again</button>
          )}
        </section>
      )}

      <nav
        aria-label="Main navigation"
        style={{
          display: 'flex',
          gap: '12px',
          marginTop: '30px',
          justifyContent: 'center',
        }}
      >
        <button
          type="button"
          onClick={() => setPage('dashboard')}
          aria-pressed={page === 'dashboard'}
        >
          Dashboard
        </button>
        <button
          type="button"
          onClick={() => setPage('create')}
          aria-pressed={page === 'create'}
          disabled={!isCorrectNetwork}
          title={
            !isCorrectNetwork
              ? 'Connect MetaMask to Hardhat Local (31337).'
              : undefined
          }
        >
          Create Agreement
        </button>
      </nav>

      {page === 'dashboard' && (
        <section>
          <p style={{ marginTop: '24px', color: '#555' }}>
            Live blockchain data — Hardhat Local (31337)
          </p>

          <button
            type="button"
            disabled={agreementsLoading}
            onClick={invalidateDashboard}
          >
            {agreementsLoading
              ? 'Loading...'
              : 'Refresh Blockchain Data'}
          </button>

          {agreementsLoading && (
            <p role="status">
              Loading agreements from smart contract...
            </p>
          )}

          {!agreementsLoading && agreementsError && (
            <p role="alert" style={{ color: 'red' }}>
              Blockchain error: {agreementsError}
            </p>
          )}

          {!agreementsLoading &&
            !agreementsError &&
            agreements !== null && (
              <Dashboard
                agreementData={agreements}
                onViewDetails={(agreementId) => {
                  setSelectedAgreementId(agreementId)
                  setPage('detail')
                }}
              />
            )}
        </section>
      )}
      <EscrowTransactionsContext value={{ ...transactions, account, chainId }}>
        {page === 'create' && (
          isCorrectNetwork ? (
            <CreateAgreement key={account} clientAddress={account} />
          ) : (
            <p role="alert" style={{ color: '#b45309' }}>
              Security Mode: Connect MetaMask to Hardhat Local (31337)
              before creating an agreement.
            </p>
          )
        )}
        {page === 'detail' && selectedAgreementId !== null && (
          isCorrectNetwork ? (
            <AgreementDetail
              key={`${account}:${selectedAgreementId}`}
              agreementId={selectedAgreementId}
              connectedAccount={account}
              connectedChainId={chainId}
              refreshVersion={detailVersions[selectedAgreementId] ?? 0}
              onBack={() => setPage('dashboard')}
            />
          ) : (
            <section role="alert" style={{ marginTop: 24 }}>
              <p style={{ color: '#b45309' }}>
                Security Mode: Agreement transactions are disabled.
                Switch MetaMask to Hardhat Local (31337).
              </p>
              <button type="button" onClick={() => setPage('dashboard')}>
                Back to Dashboard
              </button>
            </section>
          )
        )}
      </EscrowTransactionsContext>
    </main>
  )
}

export default App
