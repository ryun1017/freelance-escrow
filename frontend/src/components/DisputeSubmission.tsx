
import { useState } from 'react'
import { raiseEscrowDispute } from '../contracts/escrowWrite'
import type { ToastType } from './Toast'
import { useEscrowTransaction } from '../hooks/useEscrowTransaction'
import { getTransactionErrorMessage } from '../utils/transactionError'

interface DisputeSubmissionProps {
  agreementId: number
  milestoneId: number
  onNotify: (type: ToastType, message: string) => void
}

function DisputeSubmission({
  agreementId,
  milestoneId,
  onNotify,
}: DisputeSubmissionProps) {
  const [reason, setReason] = useState('')
  const { busy, isSubmitting, start } = useEscrowTransaction('Raise dispute', agreementId, milestoneId)
  const [message, setMessage] = useState('')
  const [transactionHash, setTransactionHash] = useState('')

  const reasonBytes = new TextEncoder().encode(
    reason.trim()
  ).length

  const isValidReason =
    reasonBytes > 0 && reasonBytes <= 500

  async function handleSubmit() {
    if (busy || !isValidReason) return

    const result = start((account) => raiseEscrowDispute(agreementId, milestoneId, reason, account))
    if (!result) return
    setMessage('Preparing dispute. Confirm in MetaMask.')
    setTransactionHash('')

    try {
      const hash = await result
      if (!hash) return

      const successMessage = 'Dispute raised successfully! Transaction confirmed.'
      setTransactionHash(hash)
      setMessage(successMessage)
      onNotify('success', successMessage)
    } catch (err) {
      console.error('Dispute submission failed:', err)

      const friendlyMessage = getTransactionErrorMessage(err)

      setMessage(`Dispute failed: ${friendlyMessage}`)

      onNotify('error', friendlyMessage)
    }
  }

  return (
    <div
      style={{
        marginTop: 16,
        padding: 16,
        border: '1px solid #cbd5e1',
        borderRadius: 8,
      }}
    >
      <h4>Raise Milestone Dispute</h4>

      <p style={{ fontSize: 12, color: '#64748b' }}>
        Client or Freelancer only.
        You can dispute a SUBMITTED milestone.
      </p>

      <label
        htmlFor={`dispute-reason-${agreementId}-${milestoneId}`}
      >
        Dispute Reason
      </label>

      <textarea
        id={`dispute-reason-${agreementId}-${milestoneId}`}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Explain why you are raising this dispute..."
        rows={4}
        disabled={busy}
        style={{
          display: 'block',
          width: '100%',
          boxSizing: 'border-box',
          padding: 10,
          marginTop: 8,
          borderRadius: 6,
          border: '1px solid #cbd5e1',
        }}
      />

      <p style={{ fontSize: 12, color: '#64748b' }}>
        {reasonBytes} / 500 UTF-8 bytes
      </p>

      <button
        type="button"
        onClick={handleSubmit}
        disabled={busy || !isValidReason}
        style={{
          padding: '10px 14px',
          borderRadius: 8,
        }}
      >
        {isSubmitting
          ? 'Submitting Dispute...'
          : 'Raise Dispute On-Chain'}
      </button>

      {message && (
        <p role="status" style={{ overflowWrap: 'anywhere' }}>
          {message}
        </p>
      )}

      {transactionHash && (
        <p style={{ fontSize: 12, overflowWrap: 'anywhere' }}>
          <strong>Transaction Hash:</strong>{' '}
          {transactionHash}
        </p>
      )}
    </div>
  )
}

export default DisputeSubmission
