
import { useEffect, useState } from 'react'
import { createWalletClient, custom } from 'viem'
import 'viem/window'
import './App.css'
import Dashboard from './components/Dashboard'
import CreateAgreement from './pages/CreateAgreement'
import AgreementDetail from './pages/AgreementDetail'
import type { Agreement } from './data/mockAgreements'
import { fetchDashboardAgreements } from './contracts/escrowAdapter'
import { ESCROW_CHAIN_ID } from './contracts/escrowConfig'

function App() {
  const [account, setAccount] = useState<string | null>(null)
  const [chainId, setChainId] = useState<number | null>(null)
  const isWalletConnected = account !== null

  const isCorrectNetwork =
    isWalletConnected && chainId === ESCROW_CHAIN_ID

  const securityWarning = !isWalletConnected
    ? 'Security Mode: Connect MetaMask to use escrow transactions.'
    : !isCorrectNetwork
      ? 'Security Warning: Wrong network detected. Switch MetaMask to Hardhat Local (31337).'
      : null
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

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

  // MetaMask connection
  useEffect(() => {
    const provider = window.ethereum
    if (!provider) return

    let active = true

    async function refreshWallet() {
      if (!provider) return

      try {
        const accounts = await provider.request({
          method: 'eth_accounts',
        })

        const chain = await provider.request({
          method: 'eth_chainId',
        })

        if (!active) return

        setAccount(accounts[0] ?? null)
        setChainId(
          accounts.length > 0
            ? Number.parseInt(chain, 16)
            : null
        )
      } catch {
        if (active) {
          setAccount(null)
          setChainId(null)
        }
      }
    }

    function handleAccountsChanged(accounts: string[]) {
      setAccount(accounts[0] ?? null)

      if (accounts.length === 0) {
        setChainId(null)
      } else {
        void refreshWallet()
      }
    }

    function handleChainChanged(chain: string) {
      setChainId(Number.parseInt(chain, 16))
    }

    function handleDisconnect() {
      setAccount(null)
      setChainId(null)
    }

    provider.on('accountsChanged', handleAccountsChanged)
    provider.on('chainChanged', handleChainChanged)
    provider.on('disconnect', handleDisconnect)

    void refreshWallet()

    return () => {
      active = false
      provider.removeListener('accountsChanged', handleAccountsChanged)
      provider.removeListener('chainChanged', handleChainChanged)
      provider.removeListener('disconnect', handleDisconnect)
    }
  }, [])

  async function connectWallet() {
    const provider = window.ethereum

    if (!provider) {
      setError('MetaMask is not installed.')
      return
    }

    setLoading(true)
    setError('')

    try {
      const client = createWalletClient({
        transport: custom(provider),
      })

      const [address] = await client.requestAddresses()

      if (!address) {
        throw new Error('No account selected.')
      }

      const currentChainId = await client.getChainId()

      setAccount(address)
      setChainId(currentChainId)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Wallet connection failed'
      )
    } finally {
      setLoading(false)
    }
  }

  function notifyChainUpdated() {
    setRefreshCount((count) => count + 1)
  }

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
            onClick={() => setRefreshCount((count) => count + 1)}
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
      {page === 'create' && (
        isCorrectNetwork ? (
              <CreateAgreement
                clientAddress={account}
                onCreated={notifyChainUpdated}
              />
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
            agreementId={selectedAgreementId}
            connectedAccount={account}
            connectedChainId={chainId}
            refreshVersion={refreshCount}
            onTransactionConfirmed={notifyChainUpdated}
            onBack={() => setPage('dashboard')}
          />
        ) : (
          <section role="alert" style={{ marginTop: 24 }}>
            <p style={{ color: '#b45309' }}>
              Security Mode: Agreement transactions are disabled.
              Switch MetaMask to Hardhat Local (31337).
            </p>
            <button
              type="button"
              onClick={() => setPage('dashboard')}
            >
              Back to Dashboard
            </button>
          </section>
        )
      )}
    </main>
  )
}

export default App
