import { createContext, useContext, useLayoutEffect, useRef, useState } from 'react'
import type { Hash } from 'viem'
import { confirmEscrowReceipt, getEscrowReceiptStartBlock } from '../contracts/escrowReceipt'
import { createEscrowTransactions, type PendingTransaction, type TransactionScope, type TransactionTarget } from '../contracts/escrowTransactions'
import { ESCROW_CHAIN_ID } from '../contracts/escrowConfig'

export function useAppTransactions(onConfirmed: (scope: TransactionScope) => void, onReplacementSucceeded: () => void) {
  const [pending, publish] = useState<PendingTransaction | null>(null)
  const [controller] = useState(() => createEscrowTransactions(
    confirmEscrowReceipt, publish, onConfirmed, onReplacementSucceeded, getEscrowReceiptStartBlock,
  ))
  return { pending, ...controller }
}

export const EscrowTransactionsContext = createContext<(
  ReturnType<typeof useAppTransactions> & { account: string | null; chainId: number | null }
) | null>(null)

export function useEscrowTransaction(operation: TransactionTarget['operation'], agreementId?: number, milestoneId?: number) {
  const transactions = useContext(EscrowTransactionsContext)
  if (!transactions) throw new Error('Escrow transactions require an application context.')
  const { account, chainId, pending, isBusy, start: startTransaction } = transactions
  const lifetime = useRef<object | null>(null)

  useLayoutEffect(() => {
    lifetime.current = {}
    return () => { lifetime.current = null }
  }, [account, chainId, operation, agreementId, milestoneId])

  function start(send: (account: string) => Promise<Hash>) {
    const scopeLifetime = lifetime.current
    if (!scopeLifetime || !account || chainId !== ESCROW_CHAIN_ID) return
    const result = startTransaction({ account, chainId, operation, agreementId, milestoneId }, () => send(account))
    if (!result) return

    // App-level confirmation survives navigation. Only the initiating form gets feedback.
    return result.then(
      (hash) => lifetime.current === scopeLifetime ? hash : undefined,
      (error: unknown) => {
        if (lifetime.current === scopeLifetime) throw error
      },
    )
  }

  const scope = pending?.scope
  const isSubmitting = scope?.operation === operation && scope.account === account &&
    scope.chainId === chainId && scope.agreementId === agreementId && scope.milestoneId === milestoneId

  return { busy: pending !== null, isSubmitting, isBusy, start }
}
