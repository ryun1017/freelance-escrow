
import { useState } from 'react'
import { approveEscrowMilestone } from '../contracts/escrowWrite'

interface MilestoneApprovalProps {
  agreementId: number
  milestoneId: number
  onApproved: () => void
}

function MilestoneApproval({
  agreementId,
  milestoneId,
  onApproved,
}: MilestoneApprovalProps) {
  const [isApproving, setIsApproving] = useState(false)
  const [message, setMessage] = useState('')
  const [transactionHash, setTransactionHash] = useState('')

  async function handleApprove() {
    if (isApproving) return

    setIsApproving(true)
    setMessage('Preparing approval. Confirm in MetaMask.')
    setTransactionHash('')

    try {
      const hash = await approveEscrowMilestone(
        agreementId,
        milestoneId
      )

      setTransactionHash(hash)
      setMessage(
        'Milestone approved and payment confirmed!'
      )

      // Reload the Agreement after payment
      onApproved()
    } catch (err) {
      setMessage(
        err instanceof Error
          ? `Approval failed: ${err.message}`
          : 'Milestone approval failed.'
      )
    } finally {
      setIsApproving(false)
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
      <h4>Approve Milestone & Release Payment</h4>

      <p style={{ fontSize: 12, color: '#64748b' }}>
        Client only. Approving this milestone releases
        its escrowed ETH to the Freelancer.
      </p>

      <button
        type="button"
        onClick={handleApprove}
        disabled={isApproving}
        style={{
          padding: '10px 14px',
          borderRadius: 8,
        }}
      >
        {isApproving
          ? 'Processing Payment...'
          : 'Approve & Pay On-Chain'}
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

export default MilestoneApproval
