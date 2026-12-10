
import { useState } from 'react'
import { resolveEscrowDispute } from '../contracts/escrowWrite'
import { getTransactionPhaseMessage, useEscrowTransaction } from '../hooks/useEscrowTransaction'
import { getTransactionErrorMessage } from '../utils/transactionError'
import DashboardIcon from './DashboardIcon'

interface DisputeResolutionProps {
  agreementId: number
  milestoneId: number
  amountEth: string
}

type ResolutionChoice = 'PAY' | 'REFUND'

function DisputeResolution({
  agreementId,
  milestoneId,
  amountEth,
}: DisputeResolutionProps) {
  const [choice, setChoice] =
    useState<ResolutionChoice | null>(null)

  const { busy, activePhase, start } = useEscrowTransaction('Resolve dispute', agreementId, milestoneId)
  const [message, setMessage] = useState('')
  const [transactionHash, setTransactionHash] = useState('')
  const phaseMessage = activePhase ? getTransactionPhaseMessage(activePhase) : ''

  async function handleResolve() {
    if (!choice || busy) {
      return
    }

    const successMessage = choice === 'PAY'
      ? 'Dispute resolved! Payment released to Freelancer.'
      : 'Dispute resolved! Payment refunded to Client.'
    const result = start(
      (account) => resolveEscrowDispute(agreementId, milestoneId, choice === 'PAY', account),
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
      setChoice(null)
    } catch (err) {
      console.error('Dispute resolution failed:', err)

      const friendlyMessage = getTransactionErrorMessage(err)

      setMessage(`Resolution failed: ${friendlyMessage}`)

    }
  }

  const titleId = `resolution-panel-${agreementId}-${milestoneId}`

  return (
    <section className="panel form-panel action-panel resolution-action-panel" aria-labelledby={titleId}>
      <header className="action-panel-heading">
        <div className="action-panel-title">
          <span className="action-icon action-icon-warning" aria-hidden="true"><DashboardIcon name="contracts" /></span>
          <h4 id={titleId}>Resolve Milestone Dispute</h4>
        </div>
        <p className="field-hint">Arbiter only. Choose how the disputed milestone payment should be distributed.</p>
      </header>

      {!choice && (
        <div className="resolution-options" role="group" aria-label="Resolution options">
          <section className="resolution-option resolution-option-pay" aria-labelledby={`${titleId}-pay`}>
            <div className="resolution-option-heading">
              <span className="action-icon action-icon-success" aria-hidden="true"><DashboardIcon name="released" /></span>
              <h5 id={`${titleId}-pay`}>Pay Freelancer</h5>
            </div>
            <p>Release the disputed milestone funds to the Freelancer.</p>
            <div className="action-amount-card">
              <span>Disputed milestone amount</span>
              <strong>{amountEth} ETH</strong>
            </div>
            <button
              type="button"
              className="button button-success action-submit-button"
              disabled={busy}
              onClick={() => {
                setChoice('PAY')
                setMessage('')
              }}
            >
              Pay Freelancer
            </button>
          </section>

          <section className="resolution-option resolution-option-refund" aria-labelledby={`${titleId}-refund`}>
            <div className="resolution-option-heading">
              <span className="action-icon action-icon-warning" aria-hidden="true"><DashboardIcon name="refunded" /></span>
              <h5 id={`${titleId}-refund`}>Refund Client</h5>
            </div>
            <p>Return the disputed milestone funds to the Client.</p>
            <div className="action-amount-card">
              <span>Disputed milestone amount</span>
              <strong>{amountEth} ETH</strong>
            </div>
            <button
              type="button"
              className="button button-warning action-submit-button"
              disabled={busy}
              onClick={() => {
                setChoice('REFUND')
                setMessage('')
              }}
            >
              Refund Client
            </button>
          </section>
        </div>
      )}

      {choice && (
        <section className={`resolution-confirmation ${choice === 'PAY' ? 'resolution-confirmation-pay' : 'resolution-confirmation-refund'}`}>
          <p><strong>Selected Resolution:</strong> {choice === 'PAY' ? 'Pay Freelancer' : 'Refund Client'}</p>
          <p>{choice === 'PAY'
            ? 'The disputed payment will be released to the Freelancer.'
            : 'The disputed payment will be returned to the Client.'}</p>
          <div className="action-amount-card">
            <span>Disputed milestone amount</span>
            <strong>{amountEth} ETH</strong>
          </div>
          <p className="notice notice-warning">
            This action transfers escrowed ETH on Hardhat Local. Confirm your selection before proceeding.
          </p>
          <div className="resolution-confirmation-actions">
            <button
              type="button"
              className={`button ${choice === 'PAY' ? 'button-success' : 'button-warning'}`}
              disabled={busy}
              onClick={() => {
                void handleResolve()
              }}
            >
              {activePhase ? 'Processing Resolution...' : 'Confirm Resolution On-Chain'}
            </button>
            <button
              type="button"
              className="button button-outline"
              disabled={busy}
              onClick={() => {
                setChoice(null)
                setMessage('')
              }}
            >
              Cancel
            </button>
          </div>
        </section>
      )}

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

export default DisputeResolution
