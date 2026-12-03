
import { useState } from 'react'
import { approveEscrowMilestone } from '../contracts/escrowWrite'
import type { ToastType } from './Toast'
import { useEscrowTransaction } from '../hooks/useEscrowTransaction'
import { getTransactionErrorMessage } from '../utils/transactionError'

interface MilestoneApprovalProps {
  agreementId: number
  milestoneId: number
  onNotify: (type: ToastType, message: string) => void
}

function MilestoneApproval({
  agreementId,
  milestoneId,
  onNotify,
}: MilestoneApprovalProps) {
  const { busy, isSubmitting: isApproving, start } = useEscrowTransaction('Approve milestone', agreementId, milestoneId)
  const [message, setMessage] = useState('')
  const [transactionHash, setTransactionHash] = useState('')

  async function handleApprove() {
    if (busy) return

    const result = start((account) => approveEscrowMilestone(agreementId, milestoneId, account))
    if (!result) return
    setMessage('Preparing approval. Confirm in MetaMask.')
    setTransactionHash('')

    try {
      const hash = await result
      if (!hash) return

      setTransactionHash(hash)
      setMessage(
        'Milestone approved and payment confirmed!'
      )

      onNotify(
        'success',
        'Milestone approved and payment confirmed!'
      )

    } catch (err) {
      console.error('Milestone approval failed:', err)

      const friendlyMessage = getTransactionErrorMessage(err)

      setMessage(`Approval failed: ${friendlyMessage}`)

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
      <h4>Approve Milestone & Release Payment</h4>

      <p style={{ fontSize: 12, color: '#64748b' }}>
        Client only. Approving this milestone releases
        its escrowed ETH to the Freelancer.
      </p>

      <button
        type="button"
        onClick={handleApprove}
        disabled={busy}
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
