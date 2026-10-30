
import { useState } from 'react'
import { submitEscrowMilestoneEvidence } from '../contracts/escrowWrite'

interface EvidenceSubmissionProps {
  agreementId: number
  milestoneId: number
  onSubmitted: () => void
}

function EvidenceSubmission({
  agreementId,
  milestoneId,
  onSubmitted,
}: EvidenceSubmissionProps) {
  const [cid, setCid] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [message, setMessage] = useState('')
  const [transactionHash, setTransactionHash] = useState('')

  const cidBytes = new TextEncoder().encode(cid.trim()).length
  const validCid = cidBytes >= 1 && cidBytes <= 128

  async function handleSubmit() {
    if (isSubmitting) return

    const trimmedCid = cid.trim()

    if (!validCid) {
      setMessage('Evidence CID must be 1 to 128 UTF-8 bytes.')
      return
    }

    setIsSubmitting(true)
    setMessage('Preparing transaction. Confirm in MetaMask.')
    setTransactionHash('')

    try {
      const hash = await submitEscrowMilestoneEvidence(
        agreementId,
        milestoneId,
        trimmedCid
      )

      setTransactionHash(hash)
      setMessage('Evidence submitted successfully! Transaction confirmed.')

      // Refresh Agreement Detail after transaction confirmation
      onSubmitted()
    } catch (err) {
      setMessage(
        err instanceof Error
          ? `Evidence submission failed: ${err.message}`
          : 'Evidence submission failed.'
      )
    } finally {
      setIsSubmitting(false)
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
      <h4>Submit Milestone Evidence</h4>

      <p style={{ fontSize: 12, color: '#64748b' }}>
        Freelancer only. Submit or update an Evidence CID.
      </p>

      <label htmlFor={`evidence-cid-${agreementId}-${milestoneId}`}>
        Evidence CID
      </label>

      <input
        id={`evidence-cid-${agreementId}-${milestoneId}`}
        type="text"
        value={cid}
        onChange={(e) => setCid(e.target.value)}
        placeholder="Enter IPFS CID or local test CID"
        disabled={isSubmitting}
        style={{
          display: 'block',
          width: '100%',
          boxSizing: 'border-box',
          marginTop: 8,
          padding: 10,
          borderRadius: 8,
          border: '1px solid #cbd5e1',
        }}
      />

      <p style={{ fontSize: 12, color: '#64748b' }}>
        {cidBytes} / 128 UTF-8 bytes
      </p>

      <button
        type="button"
        onClick={handleSubmit}
        disabled={isSubmitting || !validCid}
        style={{ padding: '10px 14px', marginTop: 8 }}
      >
        {isSubmitting
          ? 'Submitting Evidence...'
          : 'Submit Evidence On-Chain'}
      </button>

      {message && (
        <p role="status" style={{ overflowWrap: 'anywhere' }}>
          {message}
        </p>
      )}

      {transactionHash && (
        <p style={{ overflowWrap: 'anywhere', fontSize: 12 }}>
          <strong>Transaction Hash:</strong>{' '}
          {transactionHash}
        </p>
      )}
    </div>
  )
}

export default EvidenceSubmission
