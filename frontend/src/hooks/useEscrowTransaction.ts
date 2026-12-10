import { createContext, useContext, useLayoutEffect, useRef, useState } from 'react'
import type { Hash } from 'viem'
import { confirmEscrowReceipt, getEscrowReceiptStartBlock } from '../contracts/escrowReceipt'
import {
  createEscrowTransactions,
  type PendingTransaction,
  type TerminalTransactionOutcome,
  type TransactionScope,
  type TransactionTarget,
} from '../contracts/escrowTransactions'
import { ESCROW_CHAIN_ID } from '../contracts/escrowConfig'

export function useAppTransactions(
  onConfirmed: (scope: TransactionScope) => void,
  onReplacementSucceeded: () => void,
  onTerminal: (outcome: TerminalTransactionOutcome) => void,
) {
  const [pending, publish] = useState<PendingTransaction | null>(null)
  const [controller] = useState(() => createEscrowTransactions(
    confirmEscrowReceipt, publish, onConfirmed, onReplacementSucceeded, getEscrowReceiptStartBlock, onTerminal,
  ))
  return { pending, ...controller }
}

export const EscrowTransactionsContext = createContext<(
  ReturnType<typeof useAppTransactions> & { account: string | null; chainId: number | null }
) | null>(null)

export function getTransactionPhaseMessage(phase: PendingTransaction['phase']): string {
  switch (phase) {
    case 'signing':
      return 'Preparing transaction. Your wallet may ask you to approve it.'
    case 'confirming':
      return 'Transaction submitted. Waiting for on-chain confirmation.'
    case 'unverified':
      return 'Transaction may have been submitted, but its final outcome is not yet verified. You can check the receipt again.'
  }
}

export function getTransactionPhaseLabel(phase: PendingTransaction['phase']): string {
  switch (phase) {
    case 'signing':
      return 'Preparing / signing'
    case 'confirming':
      return 'Confirming'
    case 'unverified':
      return 'Receipt unverified'
  }
}

export function useEscrowTransaction(operation: TransactionTarget['operation'], agreementId?: number, milestoneId?: number) {
  const transactions = useContext(EscrowTransactionsContext)
  if (!transactions) throw new Error('Escrow transactions require an application context.')
  const { account, chainId, pending, isBusy, start: startTransaction } = transactions
  const lifetime = useRef<object | null>(null)

  useLayoutEffect(() => {
    lifetime.current = {}
    return () => { lifetime.current = null }
  }, [account, chainId, operation, agreementId, milestoneId])

  function start(send: (account: string) => Promise<Hash>, successMessage?: string) {
    const scopeLifetime = lifetime.current
    if (!scopeLifetime || !account || chainId !== ESCROW_CHAIN_ID) return
    const result = startTransaction(
      { account, chainId, operation, agreementId, milestoneId },
      () => send(account),
      successMessage,
    )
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
  const activePhase = isSubmitting ? pending?.phase ?? null : null

  return { busy: pending !== null, isSubmitting, activePhase, isBusy, start }
}
