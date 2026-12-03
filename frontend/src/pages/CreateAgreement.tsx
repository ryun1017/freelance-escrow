
import { useState } from 'react'
import { formatEther, isAddress, parseEther } from 'viem'
import './CreateAgreement.css'
import { createEscrowAgreement } from '../contracts/escrowWrite'
import Toast, { type ToastType } from '../components/Toast'
import { useEscrowTransaction } from '../hooks/useEscrowTransaction'
import { getTransactionErrorMessage } from '../utils/transactionError'

interface MilestoneInput {
  id: number
  title: string
  amount: string
}

interface CreateAgreementProps {
  clientAddress: string | null
}

function CreateAgreement({
  clientAddress,
}: CreateAgreementProps) {
  const [projectTitle, setProjectTitle] = useState('')
  const [freelancer, setFreelancer] = useState('')
  const [arbiter, setArbiter] = useState('')

  const [milestones, setMilestones] = useState<MilestoneInput[]>([
    { id: 1, title: '', amount: '' },
  ])

  const [nextId, setNextId] = useState(2)
  const [message, setMessage] = useState('')
  const { busy, isSubmitting, start } = useEscrowTransaction('Create agreement')
  const [transactionHash, setTransactionHash] = useState('')
  const [toast, setToast] = useState<{
    type: ToastType
    message: string
  } | null>(null)

function addMilestone() {
  if (milestones.length >= 20) {
    setMessage('Maximum 20 milestones allowed.')
    return
  }

  setMilestones((prev) => [
    ...prev,
    { id: nextId, title: '', amount: '' },
  ])

  setNextId((prev) => prev + 1)
  setMessage('')
}



function removeMilestone(id: number) {
  if (milestones.length <= 1) {
    setMessage('At least one milestone is required.')
    return
  }

  setMilestones((prev) =>
    prev.filter((item) => item.id !== id)
  )

  setMessage('')
}


  function updateMilestone(
    id: number,
    field: 'title' | 'amount',
    value: string
  ) {
    setMilestones((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, [field]: value } : item
      )
    )
  }

  let totalWei: bigint | null = 0n

  try {
    totalWei = milestones.reduce(
      (sum, item) => sum + parseEther(item.amount || '0'),
      0n
    )
  } catch {
    totalWei = null
  }


async function submitAgreement() {
  if (busy) return

  const result = start((account) => createEscrowAgreement({
    clientAddress: account,
    projectTitle,
    freelancer,
    arbiter,
    milestones: milestones.map((item) => ({
      title: item.title,
      amount: item.amount,
    })),
  }))
  if (!result) return
  setTransactionHash('')
  setToast(null)
  setMessage('Preparing transaction. Please confirm in MetaMask.')

  try {
    const hash = await result
    if (!hash) return

    setTransactionHash(hash)

    const successMessage =
      'Agreement created successfully on Hardhat Local! Transaction confirmed.'

    setMessage(successMessage)

    setToast({
      type: 'success',
      message: successMessage,
    })
  } catch (err) {
    console.error('Agreement creation failed:', err)

    const friendlyMessage = getTransactionErrorMessage(err)

    setMessage(`Transaction failed: ${friendlyMessage}`)

    setToast({
      type: 'error',
      message: friendlyMessage,
    })
  }
}

  function previewAgreement() {
    setMessage('')

    if (!projectTitle.trim()) {
      setMessage('Please enter a project title.')
      return
    }

    if (new TextEncoder().encode(projectTitle).length > 120) {
    setMessage('Project title must be 120 bytes or less.')
    return
    }


    const invalidMilestoneTitle = milestones.some(
    (milestone) =>
        new TextEncoder().encode(milestone.title).length > 100
    )

    if (invalidMilestoneTitle) {
    setMessage('Milestone title must be 100 bytes or less.')
    return
    }


    if (!isAddress(freelancer) || !isAddress(arbiter)) {
      setMessage('Please enter valid Ethereum wallet addresses.')
      return
    }


if (!clientAddress || !isAddress(clientAddress)) {
  setMessage('Please connect your MetaMask wallet first.')
  return
}

const clientLower = clientAddress.toLowerCase()
const freelancerLower = freelancer.toLowerCase()
const arbiterLower = arbiter.toLowerCase()

const zeroAddress = '0x0000000000000000000000000000000000000000'

if (
  clientLower === zeroAddress ||
  freelancerLower === zeroAddress ||
  arbiterLower === zeroAddress
) {
  setMessage('Zero wallet addresses are not allowed.')
  return
}

if (
  clientLower === freelancerLower ||
  clientLower === arbiterLower ||
  freelancerLower === arbiterLower
) {
  setMessage('Client, Freelancer and Arbiter must have different wallet addresses.')
  return
}

    if (
      milestones.length === 0 ||
      milestones.some(
        (item) =>
          !item.title.trim() ||
          !/^\d+(\.\d{1,18})?$/.test(item.amount) ||
          parseEther(item.amount || '0') <= 0n
      )
    ) {
      setMessage('Please enter valid milestones and positive ETH amounts.')
      return
    }

    if (totalWei === null || totalWei <= 0n) {
      setMessage('Invalid escrow amount.')
      return
    }

    setMessage(
      `Preview valid! Total escrow: ${formatEther(totalWei)} ETH. No transaction sent.`
    )
  }

  return (
    <section className="create-agreement">
      <h2>Create New Agreement</h2>
      <p>Create an escrow agreement with milestone payments.</p>

      <div>
        <label>Project Title</label>
        <input
          type="text"
          value={projectTitle}
          onChange={(e) => setProjectTitle(e.target.value)}
          placeholder="Website Development"
        />
      </div>

      <div>
        <label>Freelancer Wallet</label>
        <input
          type="text"
          value={freelancer}
          onChange={(e) => setFreelancer(e.target.value)}
          placeholder="0x..."
        />
      </div>

      <div>
        <label>Arbiter Wallet</label>
        <input
          type="text"
          value={arbiter}
          onChange={(e) => setArbiter(e.target.value)}
          placeholder="0x..."
        />
      </div>

      <h3>Milestones</h3>

      {milestones.map((item, index) => (
        <div key={item.id} style={{
          border: '1px solid #ddd',
          padding: 15,
          marginBottom: 12,
          borderRadius: 8,
        }}>
          <h4>Milestone {index + 1}</h4>

          <input
            type="text"
            placeholder="Milestone Title"
            value={item.title}
            onChange={(e) =>
              updateMilestone(item.id, 'title', e.target.value)
            }
          />

          <input
            type="text"
            inputMode="decimal"
            placeholder="ETH Amount"
            value={item.amount}
            onChange={(e) =>
              updateMilestone(item.id, 'amount', e.target.value)
            }
          />

          <button onClick={() => removeMilestone(item.id)}>
            Remove
          </button>
        </div>
      ))}

      <button onClick={addMilestone}>+ Add Milestone</button>

      <h3>
        Total Escrow: {totalWei === null
          ? 'Invalid amount'
          : `${formatEther(totalWei)} ETH`}
      </h3>

      <button
        type="button"
        onClick={previewAgreement}
        disabled={busy}
      >
        Preview Agreement
      </button>

      <button
        type="button"
        onClick={submitAgreement}
        disabled={busy}
        style={{ marginLeft: 12 }}
      >
        {isSubmitting
          ? 'Processing Transaction...'
          : 'Create On-Chain Agreement'}
      </button>

      {message && <p role="status">{message}</p>}

      {transactionHash && (
        <p style={{ overflowWrap: 'anywhere' }}>
          <strong>Transaction Hash:</strong>{' '}
          {transactionHash}
        </p>
      )}

      {toast && (
        <Toast
          notification={toast}
          onClose={() => setToast(null)}
        />
      )}
    </section>
  )
}

export default CreateAgreement
