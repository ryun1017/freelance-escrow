
import { useState } from 'react'
import { createWalletClient, custom } from 'viem'
import 'viem/window'
import './App.css'

function App() {
  const [account, setAccount] = useState<string | null>(null)
  const [chainId, setChainId] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function connectWallet() {
    const provider = window.ethereum

    if (!provider) {
      setError('MetaMask를 설치하고 페이지를 새로고침해 주세요.')
      return
    }

    setLoading(true)
    setError('')

    try {
      const walletClient = createWalletClient({
        transport: custom(provider),
      })

      const [address] = await walletClient.requestAddresses()

      if (!address) {
        throw new Error('연결된 계정이 없습니다.')
      }

      const currentChainId = await walletClient.getChainId()

      setAccount(address)
      setChainId(currentChainId)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : '지갑 연결 실패'
      )
    } finally {
      setLoading(false)
    }
  }

  const networkName =
    chainId === 31337
      ? 'Anvil / Hardhat Local'
      : chainId === 11155111
        ? 'Sepolia Testnet'
        : chainId === 1
          ? 'Ethereum Mainnet'
          : chainId === null
            ? 'Not connected'
            : `Unknown Network (${chainId})`

  return (
    <main style={{ padding: '40px', maxWidth: '700px', margin: 'auto' }}>
      <h1>FreelanceEscrow DApp</h1>
      <p>Decentralized Freelance Payment Platform</p>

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
    </main>
  )
}

export default App
