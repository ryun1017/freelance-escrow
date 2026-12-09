
import { useState } from 'react'
import { approveEscrowMilestone } from '../contracts/escrowWrite'
import type { ToastType } from './Toast'
import { useEscrowTransaction } from '../hooks/useEscrowTransaction'
import { getTransactionErrorMessage } from '../utils/transactionError'
import DashboardIcon from './DashboardIcon'

interface MilestoneApprovalProps {
  agreementId: number
  milestoneId: number
  amountEth: string
  onNotify: (type: ToastType, message: string) => void
}

function MilestoneApproval({
  agreementId,
  milestoneId,
  amountEth,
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

  const titleId = `approval-panel-${agreementId}-${milestoneId}`

  return (
    <section className="panel form-panel action-panel approval-action-panel" aria-labelledby={titleId}>
      <header className="action-panel-heading">
        <div className="action-panel-title">
          <span className="action-icon action-icon-success" aria-hidden="true"><DashboardIcon name="released" /></span>
          <h4 id={titleId}>Approve Milestone & Release Payment</h4>
        </div>
        <p className="field-hint">Client only. Approving releases this milestone's escrowed payment.</p>
      </header>

      <div className="action-amount-card">
        <span>Milestone payment</span>
        <strong>{amountEth} ETH</strong>
      </div>

      <div className="action-recipient">
        <span>Payment recipient</span>
        <strong>Freelancer</strong>
      </div>

      <button
        type="button"
        className="button button-success action-submit-button"
        onClick={handleApprove}
        disabled={busy}
      >
        {isApproving ? 'Processing Payment...' : 'Approve & Pay On-Chain'}
      </button>

      {message && <p className="action-status" role="status">{message}</p>}
      {transactionHash && (
        <p className="action-transaction-hash">
          <strong>Transaction Hash:</strong> <code>{transactionHash}</code>
        </p>
      )}
    </section>
  )
}

export default MilestoneApproval
