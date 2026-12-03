
import { useState } from 'react'
import { resolveEscrowDispute } from '../contracts/escrowWrite'
import type { ToastType } from './Toast'
import { useEscrowTransaction } from '../hooks/useEscrowTransaction'
import { getTransactionErrorMessage } from '../utils/transactionError'

interface DisputeResolutionProps {
  agreementId: number
  milestoneId: number
  onNotify: (type: ToastType, message: string) => void
}

type ResolutionChoice = 'PAY' | 'REFUND'

function DisputeResolution({
  agreementId,
  milestoneId,
  onNotify,
}: DisputeResolutionProps) {
  const [choice, setChoice] =
    useState<ResolutionChoice | null>(null)

  const { busy, isSubmitting, start } = useEscrowTransaction('Resolve dispute', agreementId, milestoneId)
  const [message, setMessage] = useState('')
  const [transactionHash, setTransactionHash] = useState('')

  async function handleResolve() {
    if (!choice || busy) {
      return
    }

    const result = start((account) => resolveEscrowDispute(agreementId, milestoneId, choice === 'PAY', account))
    if (!result) return
    setMessage('Preparing resolution. Confirm in MetaMask.')
    setTransactionHash('')

    try {
      const hash = await result
      if (!hash) return

      setTransactionHash(hash)

      const successMessage =
        choice === 'PAY'
          ? 'Dispute resolved! Payment released to Freelancer.'
          : 'Dispute resolved! Payment refunded to Client.'

      setMessage(successMessage)

      onNotify('success', successMessage)

      setChoice(null)
    } catch (err) {
      console.error('Dispute resolution failed:', err)

      const friendlyMessage = getTransactionErrorMessage(err)

      setMessage(`Resolution failed: ${friendlyMessage}`)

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
      <h4>Resolve Milestone Dispute</h4>

      <p style={{ fontSize: 12, color: '#64748b' }}>
        Arbiter only. Select how the disputed escrow
        amount should be distributed.
      </p>

      {!choice && (
        <div
          style={{
            display: 'flex',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setChoice('PAY')
              setMessage('')
            }}
          >
            Pay Freelancer
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setChoice('REFUND')
              setMessage('')
            }}
          >
            Refund Client
          </button>
        </div>
      )}

      {choice && (
        <div>
          <p>
            <strong>Selected Resolution:</strong>{' '}
            {choice === 'PAY'
              ? 'Pay Freelancer'
              : 'Refund Client'}
          </p>

          <p style={{ color: '#b45309', fontSize: 13 }}>
            This action transfers escrowed ETH on
            Hardhat Local. Confirm your selection
            before proceeding.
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
              disabled={busy}
              onClick={() => {
                void handleResolve()
              }}
            >
              {isSubmitting
                ? 'Processing Resolution...'
                : 'Confirm Resolution On-Chain'}
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setChoice(null)
                setMessage('')
              }}
            >
              Cancel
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

export default DisputeResolution
