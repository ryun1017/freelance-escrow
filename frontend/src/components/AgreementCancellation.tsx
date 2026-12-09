
import { useState } from 'react'
import { cancelEscrowAgreement } from '../contracts/escrowWrite'
import type { ToastType } from './Toast'
import { useEscrowTransaction } from '../hooks/useEscrowTransaction'
import { getTransactionErrorMessage } from '../utils/transactionError'
import DashboardIcon from './DashboardIcon'

interface AgreementCancellationProps {
  agreementId: number
  totalDepositedEth: string
  onNotify: (type: ToastType, message: string) => void
}

function AgreementCancellation({
  agreementId,
  totalDepositedEth,
  onNotify,
}: AgreementCancellationProps) {
  const [showConfirmation, setShowConfirmation] = useState(false)
  const { busy, isSubmitting, start } = useEscrowTransaction('Cancel and refund', agreementId)
  const [message, setMessage] = useState('')
  const [transactionHash, setTransactionHash] = useState('')

  async function handleCancelAgreement() {
    if (!showConfirmation || busy) {
      return
    }

    const result = start((account) => cancelEscrowAgreement(agreementId, account))
    if (!result) return
    setMessage('Preparing cancellation. Confirm in MetaMask.')
    setTransactionHash('')

    try {
      const hash = await result
      if (!hash) return

      setTransactionHash(hash)

      const successMessage =
        'Agreement cancelled successfully! Escrow refunded to Client.'

      setMessage(successMessage)

      onNotify('success', successMessage)

      setShowConfirmation(false)
    } catch (err) {
      console.error('Agreement cancellation failed:', err)

      const friendlyMessage = getTransactionErrorMessage(err)

      setMessage(`Cancellation failed: ${friendlyMessage}`)

      onNotify('error', friendlyMessage)
    }
  }

  return (
    <section className="panel form-panel action-panel cancellation-action-panel" aria-labelledby={`cancellation-panel-${agreementId}`}>
      <header className="action-panel-heading">
        <div className="action-panel-title">
          <span className="action-icon action-icon-danger" aria-hidden="true"><DashboardIcon name="refunded" /></span>
          <h3 id={`cancellation-panel-${agreementId}`}>Cancel Agreement & Refund Escrow</h3>
        </div>
        <p className="field-hint">Client only. Cancellation is allowed only when all milestones are PENDING and no payments, refunds, or disputes have occurred.</p>
      </header>

      <p className="action-agreement-id"><strong>Agreement ID:</strong> #{agreementId}</p>
      <div className="action-amount-card action-amount-refund">
        <span>Refundable escrow</span>
        <strong>{totalDepositedEth} ETH</strong>
      </div>

      {!showConfirmation && !transactionHash && (
        <>
          <p className="action-consequence">
            Once confirmed, cancellation is irreversible. The escrow will be returned to the Client and milestone actions will end.
          </p>
          <button
            type="button"
            className="button button-danger-outline action-submit-button"
            disabled={busy}
            onClick={() => {
              setShowConfirmation(true)
              setMessage('')
            }}
          >
            Cancel Agreement
          </button>
        </>
      )}

      {showConfirmation && (
        <div className="cancellation-confirmation">
          <p className="notice notice-warning">
            Warning: This will irreversibly cancel the agreement and return its escrowed ETH to the Client.
          </p>
          <div className="cancellation-confirmation-actions">
            <button
              type="button"
              className="button button-danger"
              disabled={busy}
              onClick={() => {
                void handleCancelAgreement()
              }}
            >
              {isSubmitting ? 'Processing Cancellation...' : 'Confirm Cancellation On-Chain'}
            </button>
            <button
              type="button"
              className="button button-outline"
              disabled={busy}
              onClick={() => {
                setShowConfirmation(false)
                setMessage('')
              }}
            >
              Keep Agreement
            </button>
          </div>
        </div>
      )}

      {message && <p role="status" className="action-status">{message}</p>}
      {transactionHash && (
        <p className="action-transaction-hash">
          <strong>Transaction Hash:</strong> <code>{transactionHash}</code>
        </p>
      )}
    </section>
  )
}

export default AgreementCancellation
