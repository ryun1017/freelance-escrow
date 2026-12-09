
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import AppShell, { type AppPage } from './components/AppShell'
import Dashboard from './components/Dashboard'
import CreateAgreement, { type CreateAgreementDraft } from './pages/CreateAgreement'
import AgreementDetail from './pages/AgreementDetail'
import type { Agreement } from './data/mockAgreements'
import { fetchDashboardAgreements } from './contracts/escrowAdapter'
import { ESCROW_CHAIN_ID } from './contracts/escrowConfig'
import { useWallet } from './hooks/useWallet'
import { EscrowTransactionsContext, useAppTransactions } from './hooks/useEscrowTransaction'
import type { TransactionScope } from './contracts/escrowTransactions'
import {
  shouldClearConfirmedCreateAgreementDraft,
  type CreateAgreementDraftIdentity,
  type WalletContextIdentity,
} from './utils/createAgreementDraftIdentity'

interface StoredCreateAgreementDraft {
  draft: CreateAgreementDraft
  identity: CreateAgreementDraftIdentity
}

function App() {
  const { account, chainId, loading, error, connectWallet } = useWallet()
  const currentWalletContext = useRef<WalletContextIdentity>({ account, chainId })
  useLayoutEffect(() => {
    currentWalletContext.current = { account, chainId }
  }, [account, chainId])
  const isWalletConnected = account !== null

  const isCorrectNetwork =
    isWalletConnected && chainId === ESCROW_CHAIN_ID

  const securityWarning = !isWalletConnected
    ? 'Security Mode: Connect MetaMask to use escrow transactions.'
    : !isCorrectNetwork
      ? 'Security Warning: Wrong network detected. Switch MetaMask to Hardhat Local (31337).'
      : null

  const [page, setPage] = useState<AppPage>('dashboard')
  const [createDraft, setCreateDraft] = useState<StoredCreateAgreementDraft | null>(null)
  const [createDraftRevision, setCreateDraftRevision] = useState(0)
  const createDraftRef = useRef<StoredCreateAgreementDraft | null>(null)
  const createDraftRevisionRef = useRef(0)
  const submittedCreateDraft = useRef<CreateAgreementDraftIdentity | null>(null)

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
      onNavigate={navigate}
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
        <Dashboard
          data={agreementsLoading ? { status: 'loading' }
            : agreements ? { status: 'ready', agreements }
              : { status: 'error', message: agreementsError || 'Failed to load blockchain agreements.' }}
          wallet={account === null ? { status: 'disconnected' }
            : isCorrectNetwork ? { status: 'ready', address: account }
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
