import {
  isAddress, isHash, isHex, TransactionReceiptNotFoundError,
  type GetBlockParameters, type GetTransactionParameters, type Hash,
  type ReplacementReturnType, type Transaction, type TransactionReceipt,
} from 'viem'
import { waitForTransactionReceipt } from 'viem/actions'
import { escrowPublicClient } from './escrowClient'
import { ESCROW_CHAIN_ID } from './escrowConfig'

export type EscrowReceipt = { hash: Hash } & (
  { status: 'success' | 'reverted' | 'cancelled' } |
  { status: 'replaced'; receiptStatus: TransactionReceipt['status'] }
)

type TransactionIdentity = Readonly<Pick<Transaction, 'hash' | 'from' | 'nonce' | 'to' | 'input' | 'value'>>

export interface EscrowReceiptRecovery {
  account?: string
  nextBlock?: bigint
  attempted?: boolean
  original?: TransactionIdentity
  candidate?: TransactionIdentity
}

const blocksPerRetry = 8
const sameHash = (first: Hash, second: Hash) => first.toLowerCase() === second.toLowerCase()
const sameNonce = (first: TransactionIdentity, second: TransactionIdentity) =>
  first.from.toLowerCase() === second.from.toLowerCase() && first.nonce === second.nonce
const sameIntent = (first: TransactionIdentity, second: TransactionIdentity) =>
  first.to?.toLowerCase() === second.to?.toLowerCase() &&
  first.input.toLowerCase() === second.input.toLowerCase() && first.value === second.value
const validBlockNumber = (number: unknown): number is bigint => typeof number === 'bigint' && number >= 0n

export async function getEscrowReceiptStartBlock() {
  if (await escrowPublicClient.getChainId() !== ESCROW_CHAIN_ID) {
    throw new Error('Switch to Hardhat Local (31337).')
  }
  const block = await escrowPublicClient.getBlockNumber({ cacheTime: 0 })
  if (!validBlockNumber(block)) throw new Error('Could not establish the receipt search start block.')
  return block
}

function transactionIdentity({ hash, from, nonce, to, input, value }: Transaction): TransactionIdentity {
  if (!isHash(hash) || !isAddress(from, { strict: false }) || !Number.isSafeInteger(nonce) || nonce < 0 ||
    (to !== null && !isAddress(to, { strict: false })) || !isHex(input) || input.length % 2 !== 0 ||
    typeof value !== 'bigint' || value < 0n) {
    throw new Error('Incomplete transaction metadata.')
  }
  return { hash, from, nonce, to, input, value }
}

function rememberOriginal(recovery: EscrowReceiptRecovery, hash: Hash, transaction: Transaction) {
  const identity = transactionIdentity(transaction)
  const original = recovery.original
  if (!sameHash(identity.hash, hash) ||
    (recovery.account && identity.from.toLowerCase() !== recovery.account.toLowerCase()) ||
    (original && (!sameNonce(original, identity) || !sameIntent(original, identity)))) {
    throw new Error('Conflicting original transaction metadata.')
  }
  recovery.original ??= identity
  return recovery.original
}

async function readBlock(number: bigint) {
  const block = await escrowPublicClient.getBlock({ blockNumber: number, includeTransactions: true })
  if (block.number !== number || !isHash(block.hash) || !Array.isArray(block.transactions)) {
    throw new Error('Unexpected block data while verifying the receipt.')
  }
  return block
}

async function validateReceipt(
  hash: Hash,
  receipt: TransactionReceipt,
  recovery: EscrowReceiptRecovery,
  candidate?: TransactionIdentity,
  reason?: ReplacementReturnType['reason'],
): Promise<EscrowReceipt> {
  const expectedHash = candidate?.hash ?? hash
  if (!isHash(receipt.transactionHash) || !sameHash(receipt.transactionHash, expectedHash) ||
    !validBlockNumber(receipt.blockNumber) || !isHash(receipt.blockHash) ||
    (receipt.status !== 'success' && receipt.status !== 'reverted')) {
    throw new Error('Receipt does not identify a valid outcome for the expected transaction.')
  }

  const block = await readBlock(receipt.blockNumber)
  const mined = block.transactions.find((transaction) => isHash(transaction.hash) && sameHash(transaction.hash, expectedHash))
  if (!mined || !block.hash || !sameHash(block.hash, receipt.blockHash) ||
    mined.blockNumber !== receipt.blockNumber || !isHash(mined.blockHash) || !sameHash(mined.blockHash, receipt.blockHash)) {
    throw new Error('Receipt is not in the canonical block.')
  }

  if (!candidate) {
    rememberOriginal(recovery, hash, mined)
    return { hash: receipt.transactionHash, status: receipt.status }
  }

  const identity = transactionIdentity(mined)
  const original = recovery.original
  if (!original || !sameNonce(original, identity) || !sameNonce(candidate, identity) || !sameIntent(candidate, identity)) {
    throw new Error('Canonical replacement does not match the observed transaction.')
  }

  if (sameIntent(original, identity) && (reason === undefined || reason === 'repriced')) {
    return { hash: receipt.transactionHash, status: receipt.status }
  }

  const cancelled = identity.from.toLowerCase() === identity.to?.toLowerCase() && identity.value === 0n
  return cancelled
    ? { hash: receipt.transactionHash, status: 'cancelled' }
    : { hash: receipt.transactionHash, status: 'replaced', receiptStatus: receipt.status }
}

function findReplacement(transactions: Transaction[], original: TransactionIdentity) {
  return transactions.map(transactionIdentity).find((tx) => !sameHash(tx.hash, original.hash) && sameNonce(original, tx))
}

async function readReceipt(hash: Hash) {
  try {
    return await escrowPublicClient.getTransactionReceipt({ hash })
  } catch (error) {
    if (error instanceof TransactionReceiptNotFoundError) return undefined
    throw error
  }
}

async function recoverReceipt(hash: Hash, recovery: EscrowReceiptRecovery) {
  if (recovery.candidate) {
    const receipt = await readReceipt(recovery.candidate.hash)
    if (receipt) return validateReceipt(hash, receipt, recovery, recovery.candidate)
  }

  const originalReceipt = await readReceipt(hash)
  if (originalReceipt) return validateReceipt(hash, originalReceipt, recovery)

  if (recovery.nextBlock === undefined) throw new Error('No receipt search start block is available.')
  const original = recovery.original ?? rememberOriginal(recovery, hash, await escrowPublicClient.getTransaction({ hash }))
  const head = await escrowPublicClient.getBlockNumber({ cacheTime: 0 })
  if (!validBlockNumber(head)) throw new Error('Invalid receipt search head.')

  let blockNumber = recovery.nextBlock
  for (let count = 0; count < blocksPerRetry && blockNumber <= head; count += 1) {
    const block = await readBlock(blockNumber)
    const candidate = findReplacement(block.transactions, original)
    if (candidate) {
      recovery.candidate = candidate
      const receipt = await readReceipt(candidate.hash)
      if (!receipt) break
      return validateReceipt(hash, receipt, recovery, candidate)
    }
    blockNumber += 1n
    // Advance only after an entire block has been read and checked.
    recovery.nextBlock = blockNumber
  }
  throw new Error('Receipt is still unverified. Check again to continue from the next unchecked block.')
}

export async function confirmEscrowReceipt(hash: Hash, recovery: EscrowReceiptRecovery = {}): Promise<EscrowReceipt> {
  if (await escrowPublicClient.getChainId() !== ESCROW_CHAIN_ID) {
    throw new Error('Receipt RPC is on the wrong network.')
  }

  if (recovery.attempted) return recoverReceipt(hash, recovery)
  recovery.attempted = true

  let observing = true
  let replacement: ReplacementReturnType | undefined
  try {
    const observedClient = {
      ...escrowPublicClient,
      async getTransaction(parameters: GetTransactionParameters) {
        const transaction = await escrowPublicClient.getTransaction(parameters)
        if (observing) rememberOriginal(recovery, hash, transaction)
        return transaction
      },
      async getBlock(parameters: GetBlockParameters<true>) {
        if (!validBlockNumber(parameters.blockNumber)) throw new Error('Missing block number for replacement detection.')
        const block = await readBlock(parameters.blockNumber)
        if (observing && recovery.original) {
          // Save the candidate before viem attempts its receipt and emits onReplaced.
          recovery.candidate = findReplacement(block.transactions, recovery.original) ?? recovery.candidate
        }
        return block
      },
    }
    const receipt = await waitForTransactionReceipt(observedClient, {
      hash,
      checkReplacement: true,
      onReplaced: (event) => { replacement = event },
    })
    if (!replacement) return validateReceipt(hash, receipt, recovery)

    rememberOriginal(recovery, hash, replacement.replacedTransaction)
    const candidate = transactionIdentity(replacement.transaction)
    if (!recovery.original || !sameNonce(recovery.original, candidate) || sameHash(hash, candidate.hash) ||
      (recovery.candidate && (!sameHash(recovery.candidate.hash, candidate.hash) ||
        !sameNonce(recovery.candidate, candidate) || !sameIntent(recovery.candidate, candidate))) ||
      !sameHash(replacement.transactionReceipt.transactionHash, receipt.transactionHash) ||
      replacement.transactionReceipt.blockNumber !== receipt.blockNumber ||
      !sameHash(replacement.transactionReceipt.blockHash, receipt.blockHash)) {
      throw new Error('Receipt does not identify a replacement of the original transaction.')
    }
    recovery.candidate = candidate
    return validateReceipt(hash, receipt, recovery, candidate, replacement.reason)
  } finally {
    observing = false
  }
}
