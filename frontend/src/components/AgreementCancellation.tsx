
import { useState } from 'react'
import { cancelEscrowAgreement } from '../contracts/escrowWrite'
import type { ToastType } from './Toast'
import { getTransactionErrorMessage } from '../utils/transactionError'

interface AgreementCancellationProps {
  agreementId: number
  totalDepositedEth: string
  onCancelled: () => void
  onNotify: (type: ToastType, message: string) => void
}

function AgreementCancellation({
  agreementId,
  totalDepositedEth,
  onCancelled,
  onNotify,
}: AgreementCancellationProps) {
  const [showConfirmation, setShowConfirmation] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [message, setMessage] = useState('')
  const [transactionHash, setTransactionHash] = useState('')

  async function handleCancelAgreement() {
    if (!showConfirmation || isSubmitting) {
      return
    }

    setIsSubmitting(true)
    setMessage('Preparing cancellation. Confirm in MetaMask.')
    setTransactionHash('')

    try {
      const hash = await cancelEscrowAgreement(agreementId)

      setTransactionHash(hash)

      const successMessage =
        'Agreement cancelled successfully! Escrow refunded to Client.'

      setMessage(successMessage)

      onNotify('success', successMessage)

      setShowConfirmation(false)
      onCancelled()
    } catch (err) {
      console.error('Agreement cancellation failed:', err)

      const friendlyMessage = getTransactionErrorMessage(err)

      setMessage(`Cancellation failed: ${friendlyMessage}`)

      onNotify('error', friendlyMessage)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div
      style={{
        marginTop: 24,
        padding: 20,
        border: '1px solid #fbbf24',
        borderRadius: 8,
        backgroundColor: '#fffbeb',
      }}
    >
      <h3>Cancel Agreement & Refund Escrow</h3>

      <p style={{ fontSize: 13 }}>
        Client only. Cancellation is allowed only when
        all milestones are PENDING and no payments,
        refunds, or disputes have occurred.
      </p>

      <p>
        <strong>Agreement ID:</strong> #{agreementId}
      </p>

      <p>
        <strong>Refund Amount:</strong>{' '}
        {totalDepositedEth} ETH
      </p>

      {!showConfirmation && !transactionHash && (
        <button
          type="button"
          disabled={isSubmitting}
          onClick={() => {
            setShowConfirmation(true)
            setMessage('')
          }}
        >
          Cancel Agreement
        </button>
      )}

      {showConfirmation && (
        <div>
          <p style={{ color: '#b45309', fontWeight: 600 }}>
            Warning: This will cancel the agreement
            and return its escrowed ETH to the Client.
          </p>

          <p>
            <strong>Refund:</strong>{' '}
            {totalDepositedEth} ETH
          </p>

          <div
            style={{
              display: 'flex',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => {
                void handleCancelAgreement()
              }}
            >
              {isSubmitting
                ? 'Processing Cancellation...'
                : 'Confirm Cancellation On-Chain'}
            </button>

            <button
              type="button"
              disabled={isSubmitting}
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

      {message && (
        <p role="status" style={{ marginTop: 12 }}>
          {message}
        </p>
      )}

      {transactionHash && (
        <p
          style={{
            fontSize: 12,
            overflowWrap: 'anywhere',
          }}
        >
          <strong>Transaction Hash:</strong>{' '}
          {transactionHash}
        </p>
      )}
    </div>
  )
}

export default AgreementCancellation
