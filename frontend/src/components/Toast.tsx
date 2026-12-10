
import { useEffect, useEffectEvent } from 'react'
import type { Hash } from 'viem'
import { ESCROW_CHAIN_ID } from '../contracts/escrowConfig'
import type { TransactionScope } from '../contracts/escrowTransactions'
import CopyValue from './CopyValue'
import './Toast.css'

export type ToastType = 'success' | 'error' | 'info'

export interface ToastNotification {
  type: ToastType
  message: string
  heading?: string
  transaction?: {
    scope: TransactionScope
    hash?: Hash
  }
}

interface ToastProps {
  // Pass the state object itself: each emitted notification has a new identity,
  // even when its type and message match the previous notification.
  notification: ToastNotification
  onClose: () => void
  global?: boolean
}

function Toast({ notification, onClose, global = false }: ToastProps) {
  const { type, message, heading, transaction } = notification
  const closeLatestNotification = useEffectEvent(onClose)

  useEffect(() => {
    if (notification.type !== 'success') return

    const timeoutId = window.setTimeout(() => closeLatestNotification(), 5000)

    return () => window.clearTimeout(timeoutId)
  }, [notification])

  const titles: Record<ToastType, string> = {
    success: 'Success',
    error: 'Error',
    info: 'Information',
  }
  const network = transaction?.scope.chainId === ESCROW_CHAIN_ID
    ? `Hardhat Local (${transaction.scope.chainId})`
    : transaction ? `Chain ${transaction.scope.chainId}` : ''

  return (
    <div
      className={`escrow-toast escrow-toast-${type}${global ? ' escrow-toast-global' : ''}`}
      role={type === 'error' ? 'alert' : 'status'}
    >
      <div className="escrow-toast-content">
        <div className="escrow-toast-heading">
          <svg className={`escrow-toast-icon escrow-toast-icon-${type}`} viewBox="0 0 24 24" aria-hidden="true">
            {type === 'success' && <><circle cx="12" cy="12" r="9" /><path d="m8 12 2.5 2.5L16.5 9" /></>}
            {type === 'error' && <><circle cx="12" cy="12" r="9" /><path d="M12 7v6m0 4h.01" /></>}
            {type === 'info' && <><circle cx="12" cy="12" r="9" /><path d="M12 11v5m0-8h.01" /></>}
          </svg>
          <strong>{heading ?? titles[type]}</strong>
        </div>
        <p>{message}</p>
        {transaction && (
          <div className="escrow-toast-transaction">
            <p className="escrow-toast-transaction-operation">
              {transaction.scope.operation}
              {transaction.scope.agreementId !== undefined && ` · Agreement #${transaction.scope.agreementId}`}
              {transaction.scope.milestoneId !== undefined && ` · Milestone #${transaction.scope.milestoneId + 1}`}
            </p>
            <p>Original network: {network}</p>
            <div className="escrow-toast-copy-value">
              <span>Transaction wallet</span>
              <CopyValue value={transaction.scope.account} label="transaction wallet address" />
            </div>
            {transaction.hash && (
              <div className="escrow-toast-copy-value">
                <span>Transaction hash</span>
                <CopyValue value={transaction.hash} label="transaction hash" />
              </div>
            )}
          </div>
        )}
      </div>

      <button
        type="button"
        className="button button-ghost escrow-toast-close"
        onClick={onClose}
        aria-label="Close notification"
      >
        ×
      </button>
    </div>
  )
}

export default Toast
