import { useLayoutEffect, useRef, useState } from 'react'
import { getAddress } from 'viem'
import 'viem/window'

interface WalletSnapshot {
  account: string | null
  chainId: number | null
  status: WalletStatus
}

export type WalletStatus = 'checking' | 'disconnected' | 'connected' | 'unknown-network' | 'unverified'

const checkingWallet: WalletSnapshot = { account: null, chainId: null, status: 'checking' }
const disconnectedWallet: WalletSnapshot = { account: null, chainId: null, status: 'disconnected' }
const unverifiedWallet: WalletSnapshot = { account: null, chainId: null, status: 'unverified' }

function parseChainId(value: unknown): number | null {
  // JSON-RPC quantities use a 0x prefix and no leading zeros. Fourteen hex
  // digits is the largest width that can still hold a safe JavaScript integer.
  if (typeof value !== 'string' || !/^0x(?:0|[1-9a-fA-F][0-9a-fA-F]{0,13})$/.test(value)) return null
  const chainId = Number(value)
  return Number.isSafeInteger(chainId) ? chainId : null
}

export function useWallet() {
  const [wallet, setWallet] = useState<WalletSnapshot>(() =>
    typeof window !== 'undefined' && window.ethereum ? checkingWallet : disconnectedWallet,
  )
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const requestConnection = useRef<(() => Promise<void>) | null>(null)

  useLayoutEffect(() => {
    const provider = window.ethereum
    if (!provider) return

    let active = true
    let generation = 0
    let disconnected = false
    let connecting = false

    const refreshWallet = async (snapshot: {
      accounts?: readonly string[]
      chain?: unknown
    } = {}) => {
      const request = ++generation
      const isCurrent = () => active && request === generation

      try {
        const available = snapshot.accounts ?? await provider.request({ method: 'eth_accounts' })
        if (!isCurrent()) return

        const address = available?.[0]
        if (!address) {
          setWallet(disconnectedWallet)
          return
        }

        const chainHex = 'chain' in snapshot ? snapshot.chain : await provider.request({ method: 'eth_chainId' })
        if (!isCurrent()) return

        const chainId = parseChainId(chainHex)
        setWallet({
          account: getAddress(address),
          chainId,
          status: chainId === null ? 'unknown-network' : 'connected',
        })
      } catch {
        if (isCurrent()) setWallet(unverifiedWallet)
      }
    }

    function clearWallet(next: WalletSnapshot = checkingWallet) {
      generation += 1
      setWallet(next)
    }

    function handleAccountsChanged(accounts: string[]) {
      if (disconnected) return
      clearWallet(accounts.length > 0 ? checkingWallet : disconnectedWallet)
      if (accounts.length > 0) void refreshWallet({ accounts })
    }

    function handleChainChanged(chain: string) {
      if (disconnected) return
      clearWallet()
      void refreshWallet({ chain })
    }

    function handleDisconnect() {
      disconnected = true
      clearWallet(disconnectedWallet)
    }

    function handleConnect({ chainId }: { chainId: string }) {
      disconnected = false
      clearWallet(checkingWallet)
      void refreshWallet({ chain: chainId })
    }

    requestConnection.current = async () => {
      if (connecting) return
      connecting = true
      const request = ++generation
      setLoading(true)
      setError('')
      setWallet(checkingWallet)
      try {
        const accounts = await provider.request({ method: 'eth_requestAccounts' })
        if (!active || request !== generation) return
        if (!accounts[0]) {
          setWallet(disconnectedWallet)
          setError('No account selected.')
          return
        }

        const wasDisconnected = disconnected
        disconnected = false
        setWallet(checkingWallet)
        await refreshWallet(wasDisconnected ? {} : { accounts })
      } catch (err) {
        if (active && request === generation) {
          setError(err instanceof Error ? err.message : 'Wallet connection failed')
          void refreshWallet()
        }
      } finally {
        connecting = false
        if (active) setLoading(false)
      }
    }

    provider.on('accountsChanged', handleAccountsChanged)
    provider.on('chainChanged', handleChainChanged)
    provider.on('disconnect', handleDisconnect)
    provider.on('connect', handleConnect)
    void refreshWallet()

    return () => {
      active = false
      requestConnection.current = null
      provider.removeListener('accountsChanged', handleAccountsChanged)
      provider.removeListener('chainChanged', handleChainChanged)
      provider.removeListener('disconnect', handleDisconnect)
      provider.removeListener('connect', handleConnect)
    }
  }, [])

  function connectWallet() {
    if (requestConnection.current) {
      void requestConnection.current()
    } else {
      setError('MetaMask is not installed.')
    }
  }

  return { ...wallet, loading, error, connectWallet }
}
