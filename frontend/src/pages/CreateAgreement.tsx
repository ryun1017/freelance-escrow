
import { useState } from 'react'
import { formatEther, isAddress, parseEther } from 'viem'
import './CreateAgreement.css'

interface MilestoneInput {
  id: number
  title: string
  amount: string
}

function CreateAgreement() {
  const [projectTitle, setProjectTitle] = useState('')
  const [freelancer, setFreelancer] = useState('')
  const [arbiter, setArbiter] = useState('')

  const [milestones, setMilestones] = useState<MilestoneInput[]>([
    { id: 1, title: '', amount: '' },
  ])

  const [nextId, setNextId] = useState(2)
  const [message, setMessage] = useState('')

  function addMilestone() {
    setMilestones((prev) => [
      ...prev,
      { id: nextId, title: '', amount: '' },
    ])
    setNextId((prev) => prev + 1)
  }

  function removeMilestone(id: number) {
    setMilestones((prev) => prev.filter((item) => item.id !== id))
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

  function previewAgreement() {
    setMessage('')

    if (!projectTitle.trim()) {
      setMessage('Please enter a project title.')
      return
    }

    if (!isAddress(freelancer) || !isAddress(arbiter)) {
      setMessage('Please enter valid Ethereum wallet addresses.')
      return
    }

    if (freelancer.toLowerCase() === arbiter.toLowerCase()) {
      setMessage('Freelancer and Arbiter must be different.')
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

      <button onClick={previewAgreement}>
        Preview Agreement
      </button>

      {message && <p role="status">{message}</p>}
    </section>
  )
}

export default CreateAgreement
