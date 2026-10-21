
import { useEffect, useState } from 'react'
import { createWalletClient, custom } from 'viem'
import 'viem/window'
import './App.css'
import Dashboard from './components/Dashboard'
import CreateAgreement from './pages/CreateAgreement'
import AgreementDetail from './pages/AgreementDetail'

function App() {
  const [account, setAccount] = useState<string | null>(null)
  const [chainId, setChainId] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [page, setPage] = useState<
    'dashboard' | 'create' | 'detail'
  >('dashboard')
  const [selectedAgreementId, setSelectedAgreementId] =
    useState<number | null>(null)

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
        err instanceof Error ? err.message : 'Wallet connection failed'
      )
    } finally {
      setLoading(false)
    }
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

      <button onClick={connectWallet} disabled={loading}>
        {loading ? 'Connecting...' :
          account ? 'Reconnect Wallet' : 'Connect MetaMask'}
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
        >
          Create Agreement
        </button>
      </nav>


      {page === 'dashboard' && (
        <Dashboard
          onViewDetails={(agreementId) => {
            setSelectedAgreementId(agreementId)
            setPage('detail')
          }}
        />
      )}

      {page === 'create' && (
        <CreateAgreement clientAddress={account} />
      )}

      {page === 'detail' && selectedAgreementId !== null && (
        <AgreementDetail
          agreementId={selectedAgreementId}
          onBack={() => setPage('dashboard')}
        />
      )}


    </main>
  )
}

export default App
