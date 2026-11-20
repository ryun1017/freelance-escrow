
export function getTransactionErrorMessage(error: unknown): string {
  const rawMessage =
    error instanceof Error ? error.message : String(error)

  const message = rawMessage.toLowerCase()

  if (
    message.includes('nonce too high') ||
    message.includes('nonce too low')
  ) {
    return 'Wallet transaction history is out of sync. Check MetaMask activity and nonce data for the local test network.'
  }

  if (
    message.includes('user rejected') ||
    message.includes('user denied') ||
    message.includes('user cancelled')
  ) {
    return 'Transaction was cancelled in MetaMask.'
  }

  if (
    message.includes('insufficient funds')
  ) {
    return 'Insufficient ETH balance to complete this transaction.'
  }

  if (
    message.includes('wrong network') ||
    message.includes('switch to hardhat local')
  ) {
    return 'Please switch MetaMask to Hardhat Local (Chain ID: 31337).'
  }

  if (
    message.includes('contract is not deployed') ||
    message.includes('contract address is not configured')
  ) {
    return 'Escrow contract is unavailable. Check your local deployment.'
  }

  if (
    message.includes('failed to fetch') ||
    message.includes('network error') ||
    message.includes('connection refused')
  ) {
    return 'Unable to connect to the local blockchain. Check that Hardhat is running.'
  }

  return 'Transaction failed. Please check your wallet, network, and agreement status, then try again.'
}
