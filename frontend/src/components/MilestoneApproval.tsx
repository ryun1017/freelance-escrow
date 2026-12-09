
import { useState } from 'react'
import { approveEscrowMilestone } from '../contracts/escrowWrite'
import { getTransactionPhaseMessage, useEscrowTransaction } from '../hooks/useEscrowTransaction'
import { getTransactionErrorMessage } from '../utils/transactionError'
import DashboardIcon from './DashboardIcon'

interface MilestoneApprovalProps {
  agreementId: number
  milestoneId: number
  amountEth: string
}

function MilestoneApproval({
  agreementId,
  milestoneId,
  amountEth,
}: MilestoneApprovalProps) {
  const { busy, activePhase, start } = useEscrowTransaction('Approve milestone', agreementId, milestoneId)
  const [message, setMessage] = useState('')
  const [transactionHash, setTransactionHash] = useState('')
  const phaseMessage = activePhase ? getTransactionPhaseMessage(activePhase) : ''

  async function handleApprove() {
    if (busy) return

    const successMessage = 'Milestone approved and payment confirmed!'
    const result = start(
      (account) => approveEscrowMilestone(agreementId, milestoneId, account),
      successMessage,
    )
    if (!result) return
    setMessage('')
    setTransactionHash('')

    try {
      const hash = await result
      if (!hash) return

      setTransactionHash(hash)
      setMessage(successMessage)
    } catch (err) {
      console.error('Milestone approval failed:', err)

      const friendlyMessage = getTransactionErrorMessage(err)

      setMessage(`Approval failed: ${friendlyMessage}`)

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
        {activePhase ? 'Processing Payment...' : 'Approve & Pay On-Chain'}
      </button>

      {phaseMessage
        ? <p className="action-status" role="status">{phaseMessage}</p>
        : message && <p className="action-status" role="status">{message}</p>}
      {transactionHash && (
        <p className="action-transaction-hash">
          <strong>Transaction Hash:</strong> <code>{transactionHash}</code>
        </p>
      )}
    </section>
  )
}

export default MilestoneApproval
