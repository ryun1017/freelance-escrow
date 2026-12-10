
import { useState } from 'react'
import { raiseEscrowDispute } from '../contracts/escrowWrite'
import { getTransactionPhaseMessage, useEscrowTransaction } from '../hooks/useEscrowTransaction'
import { getTransactionErrorMessage } from '../utils/transactionError'
import DashboardIcon from './DashboardIcon'

interface DisputeSubmissionProps {
  agreementId: number
  milestoneId: number
}

function DisputeSubmission({
  agreementId,
  milestoneId,
}: DisputeSubmissionProps) {
  const [reason, setReason] = useState('')
  const { busy, activePhase, start } = useEscrowTransaction('Raise dispute', agreementId, milestoneId)
  const [message, setMessage] = useState('')
  const [transactionHash, setTransactionHash] = useState('')
  const phaseMessage = activePhase ? getTransactionPhaseMessage(activePhase) : ''

  const reasonBytes = new TextEncoder().encode(
    reason.trim()
  ).length

  const isValidReason =
    reasonBytes > 0 && reasonBytes <= 500

  async function handleSubmit() {
    if (busy || !isValidReason) return

    const successMessage = 'Dispute raised successfully! Transaction confirmed.'
    const result = start(
      (account) => raiseEscrowDispute(agreementId, milestoneId, reason, account),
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
      console.error('Dispute submission failed:', err)

      const friendlyMessage = getTransactionErrorMessage(err)

      setMessage(`Dispute failed: ${friendlyMessage}`)

    }
  }

  const reasonId = `dispute-reason-${agreementId}-${milestoneId}`
  const titleId = `dispute-panel-${agreementId}-${milestoneId}`
  const reasonError = !isValidReason && reason
    ? reasonBytes > 500
      ? 'Dispute reason must be 500 UTF-8 bytes or less.'
      : 'Enter a dispute reason.'
    : ''

  return (
    <section className="panel form-panel action-panel dispute-action-panel" aria-labelledby={titleId}>
      <header className="action-panel-heading">
        <div className="action-panel-title">
          <span className="action-icon action-icon-warning" aria-hidden="true"><DashboardIcon name="contracts" /></span>
          <h4 id={titleId}>Raise Milestone Dispute</h4>
        </div>
        <p className="field-hint">Client or Freelancer only. You can dispute a SUBMITTED milestone.</p>
      </header>

      <div className="action-field">
        <label htmlFor={reasonId}>Dispute Reason</label>
        <textarea
          id={reasonId}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Explain why you are raising this dispute..."
          rows={4}
          disabled={busy}
          aria-invalid={Boolean(reason) && !isValidReason}
          aria-describedby={`${reasonId}-count ${reasonId}-error`}
        />
        <p id={`${reasonId}-count`} className="field-hint">{reasonBytes} / 500 UTF-8 bytes</p>
        <p id={`${reasonId}-error`} className="action-field-error" role={reasonError ? 'alert' : undefined}>
          {reasonError}
        </p>
      </div>

      <button
        type="button"
        className="button button-warning action-submit-button"
        onClick={handleSubmit}
        disabled={busy || !isValidReason}
      >
        {activePhase ? 'Submitting Dispute...' : 'Raise Dispute On-Chain'}
      </button>

      {phaseMessage
        ? <p role="status" className="action-status">{phaseMessage}</p>
        : message && <p role="status" className="action-status">{message}</p>}
      {transactionHash && (
        <p className="action-transaction-hash">
          <strong>Transaction Hash:</strong> <code>{transactionHash}</code>
        </p>
      )}
    </section>
  )
}

export default DisputeSubmission
