
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import AppShell, { type AppPage } from './components/AppShell'
import Dashboard from './components/Dashboard'
import Toast, { type ToastNotification } from './components/Toast'
import CreateAgreement, { type CreateAgreementDraft } from './pages/CreateAgreement'
import AgreementDetail from './pages/AgreementDetail'
import type { Agreement } from './data/mockAgreements'
import { fetchDashboardAgreements } from './contracts/escrowAdapter'
import { ESCROW_CHAIN_ID } from './contracts/escrowConfig'
import { useWallet } from './hooks/useWallet'
import {
  EscrowTransactionsContext,
  getTransactionPhaseLabel,
  getTransactionPhaseMessage,
  useAppTransactions,
} from './hooks/useEscrowTransaction'
import CopyValue from './components/CopyValue'
import type { TerminalTransactionOutcome, TransactionScope } from './contracts/escrowTransactions'
import {
  shouldClearConfirmedCreateAgreementDraft,
  type CreateAgreementDraftIdentity,
  type WalletContextIdentity,
} from './utils/createAgreementDraftIdentity'
import { getTransactionErrorMessage } from './utils/transactionError'

interface StoredCreateAgreementDraft {
  draft: CreateAgreementDraft
  identity: CreateAgreementDraftIdentity
}

function App() {
  const { account, chainId, status: walletStatus, loading, error, connectWallet } = useWallet()
  const currentWalletContext = useRef<WalletContextIdentity>({
    account: walletStatus === 'connected' ? account : null,
    chainId: walletStatus === 'connected' ? chainId : null,
  })
  useLayoutEffect(() => {
    currentWalletContext.current = {
      account: walletStatus === 'connected' ? account : null,
      chainId: walletStatus === 'connected' ? chainId : null,
    }
  }, [account, chainId, walletStatus])

  const isCorrectNetwork =
    account !== null && walletStatus === 'connected' && chainId === ESCROW_CHAIN_ID

  const securityWarning = walletStatus === 'checking'
    ? 'Verifying wallet connection and network. Escrow write actions are disabled until verification completes.'
    : walletStatus === 'disconnected'
      ? 'Wallet not connected. Connect MetaMask to use escrow transactions.'
      : walletStatus === 'unknown-network'
        ? 'Wallet network could not be verified. Reconnect MetaMask and verify Hardhat Local (31337).'
        : walletStatus === 'unverified'
          ? 'Wallet status could not be verified. Reconnect MetaMask before using escrow transactions.'
          : !isCorrectNetwork
            ? 'Connected wallet is on the wrong network. Switch MetaMask to Hardhat Local (31337) to use escrow transactions.'
            : null

  const [page, setPage] = useState<AppPage>('dashboard')
  const [createDraft, setCreateDraft] = useState<StoredCreateAgreementDraft | null>(null)
  const [createDraftRevision, setCreateDraftRevision] = useState(0)
  const createDraftRef = useRef<StoredCreateAgreementDraft | null>(null)
  const createDraftRevisionRef = useRef(0)
  const submittedCreateDraft = useRef<CreateAgreementDraftIdentity | null>(null)
  const [transactionToasts, setTransactionToasts] = useState<{
    operationId: number
    notification: ToastNotification
  }[]>([])
  const receivedTransactionOutcomes = useRef(new Set<number>())

  const updateCreateDraft = useCallback((
    draft: CreateAgreementDraft | null,
    draftAccount: string | null,
    draftChainId: number | null,
  ) => {
    const revision = createDraftRevisionRef.current + 1
    createDraftRevisionRef.current = revision
    setCreateDraftRevision(revision)
    let next: StoredCreateAgreementDraft | null = null
    if (draft) {
      if (draftAccount === null || draftChainId === null) {
        throw new Error('Cannot save a Create Agreement draft without its wallet context.')
      }
      next = {
          draft,
          identity: {
            revision,
            account: draftAccount.toLowerCase(),
            chainId: draftChainId,
          },
        }
    }
    createDraftRef.current = next
    setCreateDraft(next)
    return revision
  }, [])

  const registerCreateSubmission = useCallback((identity: CreateAgreementDraftIdentity) => {
    submittedCreateDraft.current = { ...identity }
  }, [])

  function navigate(nextPage: 'dashboard' | 'create') {
    if (page === 'create' && nextPage === 'dashboard' && createDraft) {
      const shouldLeave = window.confirm(
        'You have an unsent agreement draft. Leaving will keep it in this tab for this session. Any transaction already submitted will continue in the background.',
      )
      if (!shouldLeave) return
    }

    if (nextPage === 'dashboard' || isCorrectNetwork) setPage(nextPage)
  }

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

  const notifyChainUpdated = useCallback((scope: TransactionScope) => {
    invalidateDashboard()
    if (scope.operation === 'Create agreement') {
      const submission = submittedCreateDraft.current
      if (
        submission &&
        submission.account === scope.account.toLowerCase() &&
        submission.chainId === scope.chainId
      ) {
        submittedCreateDraft.current = null
        if (shouldClearConfirmedCreateAgreementDraft(
          submission,
          createDraftRef.current?.identity ?? null,
          currentWalletContext.current,
          scope,
        )) {
          const revision = createDraftRevisionRef.current + 1
          createDraftRevisionRef.current = revision
          setCreateDraftRevision(revision)
          createDraftRef.current = null
          setCreateDraft(null)
        }
      }
    }
    const agreementId = scope.agreementId
    if (agreementId !== undefined) {
      setDetailVersions((versions) => ({
        ...versions,
        [agreementId]: (versions[agreementId] ?? 0) + 1,
      }))
    }
  }, [invalidateDashboard])
  const notifyTerminalOutcome = useCallback((outcome: TerminalTransactionOutcome) => {
    if (receivedTransactionOutcomes.current.has(outcome.operationId)) return
    receivedTransactionOutcomes.current.add(outcome.operationId)
    const notification: ToastNotification = {
      type: outcome.status === 'success' ? 'success' : 'error',
      heading: outcome.status === 'success' ? 'Transaction confirmed' : 'Transaction failed',
      message: outcome.status === 'success'
        ? outcome.message
        : getTransactionErrorMessage(outcome.error),
      transaction: { scope: outcome.scope, hash: outcome.hash },
    }
    setTransactionToasts((current) => [...current, { operationId: outcome.operationId, notification }])
  }, [])
  const transactions = useAppTransactions(notifyChainUpdated, invalidateDashboard, notifyTerminalOutcome)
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

  const networkName = walletStatus === 'checking' ? 'Verifying network'
    : walletStatus === 'disconnected' ? 'Not connected'
      : walletStatus === 'unverified' ? 'Unable to verify network'
        : walletStatus === 'unknown-network' ? 'Unknown network'
          : chainId === ESCROW_CHAIN_ID ? 'Anvil / Hardhat Local'
            : chainId === 11155111 ? 'Sepolia Testnet'
              : chainId === 1 ? 'Ethereum Mainnet'
                : `Unknown Network (${chainId})`

  return (
    <AppShell
      page={page}
      agreementId={selectedAgreementId}
      wallet={{
        account,
        chainId,
        status: walletStatus,
        networkName,
        isCorrectNetwork,
        writeDisabledMessage: securityWarning,
        loading,
        onConnect: connectWallet,
      }}
      onNavigate={navigate}
      feedback={
        <>
          {securityWarning && <p className="notice notice-warning" role="alert">{securityWarning}</p>}
          {error && <p className="notice notice-error" role="alert">{error}</p>}
          {pending && (
            <section className={`notice transaction-banner transaction-banner-${pending.phase}`} aria-label="Pending escrow transaction">
              <header className="transaction-banner-heading">
                <strong>{getTransactionPhaseLabel(pending.phase)} · {pending.scope.operation}</strong>
                {(pending.scope.agreementId !== undefined || pending.scope.milestoneId !== undefined) && (
                  <span>
                    {pending.scope.agreementId !== undefined && `Agreement #${pending.scope.agreementId}`}
                    {pending.scope.agreementId !== undefined && pending.scope.milestoneId !== undefined && ' · '}
                    {pending.scope.milestoneId !== undefined && `Milestone #${pending.scope.milestoneId + 1}`}
                  </span>
                )}
                <span>
                  Original network: {pending.scope.chainId === ESCROW_CHAIN_ID
                    ? `Hardhat Local (${pending.scope.chainId})`
                    : `Chain ${pending.scope.chainId}`}
                </span>
              </header>
              <p role="status">{getTransactionPhaseMessage(pending.phase)}</p>
              <div className="transaction-banner-wallet">
                <span>Transaction wallet</span>
                <CopyValue value={pending.scope.account} label="transaction wallet address" />
              </div>
              {pending.phase !== 'signing' && (
                <div className="transaction-banner-hash">
                  <span>Transaction hash</span>
                  <CopyValue value={pending.hash} label="transaction hash" />
                </div>
              )}
              {pending.phase === 'unverified' && (
                <button type="button" className="button button-outline" onClick={transactions.retryReceipt}>
                  Check Receipt Again
                </button>
              )}
            </section>
          )}
          {transactionToasts.length > 0 && (
            <div className="global-transaction-toast-host" role="region" aria-label="Transaction notifications">
              {transactionToasts.map(({ operationId, notification }) => (
                <Toast
                  key={operationId}
                  notification={notification}
                  global
                  onClose={() => {
                    setTransactionToasts((current) =>
                      current.filter((item) => item.operationId !== operationId),
                    )
                  }}
                />
              ))}
            </div>
          )}
        </>
      }
    >

      {page === 'dashboard' && (
        <Dashboard
          data={agreementsLoading ? { status: 'loading' }
            : agreements ? { status: 'ready', agreements }
              : { status: 'error', message: agreementsError || 'Failed to load blockchain agreements.' }}
          wallet={walletStatus === 'checking' ? { status: 'checking' }
            : walletStatus === 'disconnected' ? { status: 'disconnected' }
              : walletStatus === 'unknown-network' ? { status: 'unknown-network' }
                : walletStatus === 'unverified' ? { status: 'unverified' }
                  : isCorrectNetwork && account !== null ? { status: 'ready', address: account }
                    : { status: 'wrong-network' }}
          onCreate={() => navigate('create')}
          onRefresh={invalidateDashboard}
          onViewDetails={(agreementId) => {
            setSelectedAgreementId(agreementId)
            setPage('detail')
          }}
        />
      )}
      <EscrowTransactionsContext value={{ ...transactions, account, chainId }}>
        {page === 'create' && (
          isCorrectNetwork ? (
            <CreateAgreement
              key={account}
              clientAddress={account}
              chainId={chainId}
              networkName={networkName}
              draft={createDraft?.draft ?? null}
              draftRevision={createDraftRevision}
              onDraftChange={updateCreateDraft}
              onCreateSubmissionStart={registerCreateSubmission}
            />
          ) : (
            <p className="notice notice-warning" role="alert">{securityWarning}</p>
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
                {securityWarning}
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
