
import { useCallback, useEffect, useState } from 'react'
import AppShell, { type AppPage } from './components/AppShell'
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

  const [page, setPage] = useState<AppPage>('dashboard')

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
    <AppShell
      page={page}
      agreementId={selectedAgreementId}
      wallet={{ account, chainId, networkName, isCorrectNetwork, loading, onConnect: connectWallet }}
      onNavigate={setPage}
      feedback={
        <>
          {securityWarning && <p className="notice notice-warning" role="alert">{securityWarning}</p>}
          {error && <p className="notice notice-error" role="alert">{error}</p>}
          {pending && (
            <section className="notice transaction-banner" aria-label="Pending escrow transaction">
              <p role="status">
                <strong>
                  {pending.scope.operation}
                  {pending.scope.agreementId !== undefined && ` · Agreement #${pending.scope.agreementId}`}
                </strong>
                {' — '}
                {pending.phase === 'signing'
                  ? 'Preparing transaction or awaiting MetaMask confirmation.'
                  : pending.phase === 'confirming'
                    ? 'Waiting for an on-chain receipt.'
                    : 'Receipt unavailable. Check MetaMask activity or retry the receipt check.'}
              </p>
              {pending.phase !== 'signing' && <p><code>{pending.hash}</code></p>}
              {pending.phase === 'unverified' && (
                <button type="button" className="button button-outline" onClick={transactions.retryReceipt}>
                  Check Receipt Again
                </button>
              )}
            </section>
          )}
        </>
      }
    >

      {page === 'dashboard' && (
        <section>
          <div className="page-toolbar">
            <p>Balances and activity across all on-chain agreements.</p>
            <button
              type="button"
              className="button button-outline"
              disabled={agreementsLoading}
              onClick={invalidateDashboard}
            >
              {agreementsLoading
                ? 'Loading...'
                : 'Refresh Blockchain Data'}
            </button>
          </div>

          {agreementsLoading && (
            <p className="notice" role="status">
              Loading agreements from smart contract...
            </p>
          )}

          {!agreementsLoading && agreementsError && (
            <p className="notice notice-error" role="alert">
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
            <p className="notice notice-warning" role="alert">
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
            <section className="notice notice-warning" role="alert">
              <p>
                Security Mode: Agreement transactions are disabled.
                Switch MetaMask to Hardhat Local (31337).
              </p>
              <button type="button" className="button button-outline" onClick={() => setPage('dashboard')}>
                Back to Dashboard
              </button>
            </section>
          )
        )}
      </EscrowTransactionsContext>
    </AppShell>
  )
}

export default App
