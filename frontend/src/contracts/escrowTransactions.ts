import type { Hash } from 'viem'
import type { EscrowReceipt, EscrowReceiptRecovery } from './escrowReceipt'

export interface TransactionTarget {
  operation: 'Create agreement' | 'Submit evidence' | 'Approve milestone' | 'Raise dispute' |
    'Resolve dispute' | 'Cancel and refund'
  agreementId?: number
  milestoneId?: number
}

export interface TransactionScope extends TransactionTarget {
  account: string
  chainId: number
}

export type PendingTransaction = { scope: TransactionScope } & (
  { phase: 'signing' } |
  { phase: 'confirming' | 'unverified'; hash: Hash }
)

export type TerminalTransactionOutcome =
  | {
    operationId: number
    scope: TransactionScope
    status: 'success'
    hash: Hash
    message: string
  }
  | {
    operationId: number
    scope: TransactionScope
    status: 'failure'
    hash?: Hash
    error: unknown
  }

const receiptErrors = {
  reverted: 'The escrow transaction reverted on-chain.',
  cancelled: 'The pending transaction was cancelled on-chain.',
  replaced: 'A different transaction replaced the pending escrow transaction.',
}

interface ReceiptCheck {
  operationId: number
  scope: TransactionScope
  hash: Hash
  successMessage?: string
  recovery: EscrowReceiptRecovery
  resolve: (hash: Hash) => void
  reject: (error: unknown) => void
}

type TransactionAttempt = Pick<ReceiptCheck, 'operationId' | 'scope' | 'successMessage' | 'resolve' | 'reject'>

export function createEscrowTransactions(
  confirm: (hash: Hash, recovery: EscrowReceiptRecovery) => Promise<EscrowReceipt>,
  publish: (pending: PendingTransaction | null) => void,
  onConfirmed: (scope: TransactionScope) => void,
  onReplacementSucceeded: () => void,
  getStartBlock?: () => Promise<bigint>,
  onTerminal: (outcome: TerminalTransactionOutcome) => void = () => {},
) {
  let pending: PendingTransaction | null = null
  let unverified: ReceiptCheck | null = null
  let nextOperationId = 0
  const completedOperations = new Set<number>()

  function update(next: PendingTransaction | null) {
    pending = next
    publish(next)
  }

  function notifyObserver(name: string, callback: () => void) {
    try {
      callback()
    } catch (error) {
      const errorType = error instanceof Error ? error.name : typeof error
      console.error(`Escrow transaction ${name} observer failed (${errorType}).`)
    }
  }

  function complete(outcome: TerminalTransactionOutcome) {
    if (completedOperations.has(outcome.operationId)) return
    completedOperations.add(outcome.operationId)
    notifyObserver('terminal outcome', () => onTerminal(outcome))
  }

  async function checkReceipt(check: ReceiptCheck) {
    const { scope, hash, resolve, reject } = check
    unverified = null
    update({ scope, phase: 'confirming', hash })
    let receipt: EscrowReceipt
    try {
      receipt = await confirm(hash, check.recovery)
    } catch {
      unverified = check
      update({ scope, phase: 'unverified', hash })
      return
    }

    update(null)
    if (receipt.status === 'success') {
      complete({
        operationId: check.operationId,
        scope,
        status: 'success',
        hash: receipt.hash,
        message: check.successMessage ?? `${scope.operation} transaction confirmed.`,
      })
      resolve(receipt.hash)
      notifyObserver('confirmation', () => onConfirmed(scope))
    } else {
      const error = new Error(receiptErrors[receipt.status])
      reject(error)
      complete({ operationId: check.operationId, scope, status: 'failure', hash: receipt.hash, error })
      if (receipt.status === 'replaced' && receipt.receiptStatus === 'success') {
        notifyObserver('replacement invalidation', onReplacementSucceeded)
      }
    }
  }

  async function broadcast(attempt: TransactionAttempt, send: () => Promise<Hash>) {
    let hash: Hash
    const recovery: EscrowReceiptRecovery = { account: attempt.scope.account }
    try {
      if (getStartBlock) recovery.nextBlock = await getStartBlock()
      hash = await send()
    } catch (error) {
      update(null)
      attempt.reject(error)
      complete({
        operationId: attempt.operationId,
        scope: attempt.scope,
        status: 'failure',
        error,
      })
      return
    }
    await checkReceipt({ ...attempt, hash, recovery })
  }

  function start(scope: TransactionScope, send: () => Promise<Hash>, successMessage?: string) {
    if (pending) return
    const operationId = ++nextOperationId
    update({ scope, phase: 'signing' })
    return new Promise<Hash>((resolve, reject) => {
      void broadcast({ operationId, scope, successMessage, resolve, reject }, send)
    })
  }

  function retryReceipt() {
    if (unverified) void checkReceipt(unverified)
  }

  return { start, retryReceipt, isBusy: () => pending !== null }
}
