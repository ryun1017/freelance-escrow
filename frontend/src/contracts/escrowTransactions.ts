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

const receiptErrors = {
  reverted: 'The escrow transaction reverted on-chain.',
  cancelled: 'The pending transaction was cancelled on-chain.',
  replaced: 'A different transaction replaced the pending escrow transaction.',
}

interface ReceiptCheck {
  scope: TransactionScope
  hash: Hash
  recovery: EscrowReceiptRecovery
  resolve: (hash: Hash) => void
  reject: (error: unknown) => void
}

export function createEscrowTransactions(
  confirm: (hash: Hash, recovery: EscrowReceiptRecovery) => Promise<EscrowReceipt>,
  publish: (pending: PendingTransaction | null) => void,
  onConfirmed: (scope: TransactionScope) => void,
  onReplacementSucceeded: () => void,
  getStartBlock?: () => Promise<bigint>,
) {
  let pending: PendingTransaction | null = null
  let unverified: ReceiptCheck | null = null

  function update(next: PendingTransaction | null) {
    pending = next
    publish(next)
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
      resolve(receipt.hash)
      onConfirmed(scope)
    } else {
      reject(new Error(receiptErrors[receipt.status]))
      if (receipt.status === 'replaced' && receipt.receiptStatus === 'success') {
        onReplacementSucceeded()
      }
    }
  }

  async function broadcast(scope: TransactionScope, send: () => Promise<Hash>,
    resolve: ReceiptCheck['resolve'], reject: ReceiptCheck['reject']) {
    let hash: Hash
    const recovery: EscrowReceiptRecovery = { account: scope.account }
    try {
      if (getStartBlock) recovery.nextBlock = await getStartBlock()
      hash = await send()
    } catch (error) {
      update(null)
      reject(error)
      return
    }
    await checkReceipt({ scope, hash, recovery, resolve, reject })
  }

  function start(scope: TransactionScope, send: () => Promise<Hash>) {
    if (pending) return
    update({ scope, phase: 'signing' })
    return new Promise<Hash>((resolve, reject) => {
      void broadcast(scope, send, resolve, reject)
    })
  }

  function retryReceipt() {
    if (unverified) void checkReceipt(unverified)
  }

  return { start, retryReceipt, isBusy: () => pending !== null }
}
