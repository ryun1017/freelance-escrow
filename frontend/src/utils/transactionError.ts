import { ContractFunctionRevertedError, decodeErrorResult, type Hex } from 'viem'
import { escrowAbi } from '../contracts/escrowAbi'

const customErrorMessages: Record<string, string> = {
  AgreementNotFound: 'Agreement not found. Refresh the dashboard and select an existing agreement.',
  CancellationNotAllowed: 'This agreement cannot be cancelled in its current state. Refresh its milestones and payment history.',
  DepositMismatch: 'The ETH deposit does not match the total milestone amount. Check the amounts and try again.',
  DirectETHNotAccepted: 'Direct ETH transfers are not accepted. Deposit ETH through Create Agreement.',
  DuplicateRoles: 'Client, Freelancer and Arbiter must be distinct wallet addresses.',
  EmptyText: 'A required text field is empty. Check the title, evidence CID or dispute reason.',
  InvalidAddress: 'A wallet address is invalid. Use valid, non-zero participant addresses.',
  InvalidAgreementState: 'This action is not allowed in the current agreement state. Refresh the agreement.',
  InvalidMilestoneAmount: 'A milestone amount is invalid. Enter a positive ETH amount for each milestone.',
  InvalidMilestoneCount: 'An agreement must contain between 1 and 20 milestones.',
  InvalidMilestoneState: 'This action is not allowed in the current milestone state. Refresh the agreement.',
  MilestoneNotFound: 'Milestone not found. Refresh the agreement and select an existing milestone.',
  NotArbiter: 'Only the assigned Arbiter can perform this action. Select the Arbiter wallet.',
  NotClient: 'Only the assigned Client can perform this action. Select the Client wallet.',
  NotFreelancer: 'Only the assigned Freelancer can perform this action. Select the Freelancer wallet.',
  NotParticipant: 'Only the agreement Client or Freelancer can perform this action.',
  ReentrancyGuardReentrantCall: 'The contract blocked a reentrant call. Do not repeat this transaction; review the contract interaction.',
  TextTooLong: 'A text field exceeds the contract limit. Shorten the title, evidence CID or dispute reason.',
  TransferFailed: 'The contract could not transfer ETH to the recipient. Check the recipient wallet or contract before retrying.',
}

// Only known application messages may pass through verbatim. Unknown provider
// messages can contain request payloads, URLs with credentials, or secrets.
const applicationMessages = new Set([
  'MetaMask is not installed.',
  'Please connect your MetaMask wallet.',
  'Connected MetaMask account has changed.',
  'Invalid wallet address.',
  'Client, Freelancer and Arbiter must be distinct non-zero addresses.',
  'Invalid project title.',
  'Agreement must have 1 to 20 milestones.',
  'Invalid milestone title or ETH amount.',
  'Milestone ETH amount must be positive.',
  'Invalid Agreement ID.',
  'Invalid Milestone ID.',
  'Evidence CID must be 1 to 128 bytes.',
  'Dispute reason must be 1 to 500 UTF-8 bytes.',
  'Agreement data could not be loaded.',
  'Only the assigned Freelancer can submit evidence.',
  'Only the assigned Client can approve a milestone.',
  'Only the Client or Freelancer can raise a dispute.',
  'Only the Agreement Arbiter can resolve a dispute.',
  'Only the Agreement Client can cancel this agreement.',
  'Agreement is not active or disputed.',
  'Milestone not found.',
  'Agreement not found.',
  'Only PENDING or SUBMITTED milestones accept evidence.',
  'Only SUBMITTED milestones can be approved.',
  'Only SUBMITTED milestones can be disputed.',
  'Insufficient escrow funds.',
  'The escrow transaction reverted on-chain.',
  'The pending transaction was cancelled on-chain.',
  'A different transaction replaced the pending escrow transaction.',
])

function customMessage(name: unknown): string | undefined {
  return typeof name === 'string' && Object.hasOwn(customErrorMessages, name)
    ? customErrorMessages[name]
    : undefined
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

// Traverse viem causes and serialized wallet/RPC errors, including nested data.
// Bound traversal and handle cycles without walking transaction arguments.
function errorNodes(error: unknown): unknown[] {
  const nodes: unknown[] = []
  const queue = [error]
  const seen = new Set<unknown>()

  while (queue.length > 0 && nodes.length < 64) {
    const node = queue.shift()
    if (node == null || seen.has(node)) continue
    seen.add(node)
    nodes.push(node)
    if (isRecord(node)) {
      for (const key of ['cause', 'error', 'data', 'originalError', 'raw']) {
        if (node[key] !== undefined) queue.push(node[key])
      }
    }
  }

  return nodes
}

export function getTransactionErrorMessage(error: unknown): string {
  const nodes = errorNodes(error)
  const records = nodes.filter(isRecord)
  const messages = nodes.flatMap((node) => {
    if (typeof node === 'string') return [node]
    if (!isRecord(node)) return []
    return [node.shortMessage, node.message, node.details, node.reason]
      .filter((value): value is string => typeof value === 'string')
  })
  const hasText = (pattern: RegExp) => messages.some((message) => pattern.test(message))
  const hasName = (...names: string[]) => records.some((node) => names.includes(String(node.name)))
  const codes = records.map((node) => node.code)

  if (codes.includes(4001) || hasName('UserRejectedRequestError') ||
      hasText(/user (rejected|denied|cancelled|canceled)/i)) {
    return 'Transaction was cancelled in MetaMask.'
  }
  if (hasName('ChainMismatchError', 'ChainNotFoundError', 'SwitchChainError') ||
      hasText(/wrong network|switch to hardhat local|chain .*does not match/i)) {
    return 'Please switch MetaMask to Hardhat Local (Chain ID: 31337).'
  }

  // Prefer decoded data over an outer error's generic RPC message.
  let unknownSelector: string | undefined
  let reverted = false
  for (const node of nodes) {
    if (node instanceof ContractFunctionRevertedError) {
      reverted = true
      const message = customMessage(node.data?.errorName)
      if (message) return message
    }
    if (isRecord(node)) {
      const message = customMessage(node.errorName)
      if (message) return message
    }
    if (typeof node === 'string' && /^0x(?:[a-f\d]{2}){4,}$/i.test(node)) {
      try {
        const decoded = decodeErrorResult({ abi: escrowAbi, data: node as Hex })
        const message = customMessage(decoded.errorName)
        if (message) return message
        reverted = true
        if (decoded.errorName === 'Error' && typeof decoded.args?.[0] === 'string' &&
            applicationMessages.has(decoded.args[0])) return decoded.args[0]
        if (decoded.errorName === 'Panic') {
          return 'The contract encountered an internal execution error (Solidity panic). Review the transaction before retrying.'
        }
      } catch {
        // The provider may return an unknown selector or incomplete revert data.
        unknownSelector = node.slice(0, 10)
      }
    }
  }

  // Some providers retain only a formatted custom error signature.
  for (const [name, message] of Object.entries(customErrorMessages)) {
    if (hasText(new RegExp(`\\b${name}\\s*\\(`))) return message
  }
  if (hasText(/nonce too (high|low)/i)) {
    return 'Wallet transaction history is out of sync. Check MetaMask activity and nonce data for the local test network.'
  }
  if (hasName('InsufficientFundsError') || hasText(/insufficient (funds|eth)|not enough (funds|eth)/i)) {
    return 'Insufficient ETH balance to cover the transaction value and gas fees.'
  }
  if (hasName('IntrinsicGasTooLowError', 'OutOfGasError') || hasText(/out of gas|intrinsic gas too low/i)) {
    return 'The transaction gas limit is too low. Review the gas estimate before retrying.'
  }
  if (hasText(/contract is not deployed|contract address is not configured/i)) {
    return 'Escrow contract is unavailable. Check your local deployment.'
  }
  if (codes.includes(4900) || codes.includes(4901) ||
      hasName('HttpRequestError', 'WebSocketRequestError', 'TimeoutError') ||
      hasText(/failed to fetch|network error|connection refused|econnrefused|enotfound|etimedout|timed out|timeout|disconnected/i)) {
    return 'Unable to connect to the local blockchain. Check that Hardhat is running and the RPC connection is available.'
  }
  for (const message of messages) {
    if (applicationMessages.has(message)) return message
  }
  if (unknownSelector) {
    return `The contract returned an unrecognized error (selector ${unknownSelector}). Check the deployed contract and ABI before retrying.`
  }
  if (reverted || hasText(/revert/i)) {
    return 'The contract rejected this transaction, but its revert reason could not be identified. Refresh the agreement and check its permissions and state.'
  }
  const code = codes.find((value): value is number =>
    typeof value === 'number' && Number.isSafeInteger(value))
  return `Transaction failed${code === undefined ? '' : ` (wallet/RPC code ${code})`}. Check your wallet, network, and agreement status before retrying.`
}
