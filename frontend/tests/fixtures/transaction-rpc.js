let rpc

export function setTransactionRpc(implementation) {
  rpc = implementation
}

export const escrowLocalChain = {
  id: 31337, name: 'Hardhat Local', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: [] } },
}

export const escrowPublicClient = {
  getChainId: async () => 31337,
  getBlockNumber: (options) => rpc.getBlockNumber(options),
  getCode: async () => '0x6000',
  readContract: (options) => rpc.readContract(options),
  simulateContract: (options) => rpc.simulateContract(options),
  getTransaction: (options) => rpc.getTransaction(options),
  getBlock: (options) => rpc.getBlock(options),
  getTransactionReceipt: (options) => rpc.getTransactionReceipt(options),
  waitForTransactionReceipt: (options, client) => rpc.waitForTransactionReceipt(options, client),
}

export function waitForTransactionReceipt(client, options) {
  return client.waitForTransactionReceipt(options, client)
}

export function fetchDashboardAgreements() { return rpc.dashboard() }
export function fetchAgreementDetail(id) { return rpc.detail(id) }
export function fetchEscrowTimeline(id) { return rpc.timeline(id) }
