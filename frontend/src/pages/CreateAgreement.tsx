
import { useRef, useState } from 'react'
import { formatEther, isAddress, parseEther } from 'viem'
import './CreateAgreement.css'
import { ESCROW_CHAIN_ID } from '../contracts/escrowConfig'
import { createEscrowAgreement } from '../contracts/escrowWrite'
import Toast, { type ToastType } from '../components/Toast'
import { useEscrowTransaction } from '../hooks/useEscrowTransaction'
import { getTransactionErrorMessage } from '../utils/transactionError'
import type { CreateAgreementDraftIdentity } from '../utils/createAgreementDraftIdentity'

interface MilestoneInput {
  id: number
  title: string
  amount: string
}

export interface CreateAgreementDraft {
  projectTitle: string
  freelancer: string
  arbiter: string
  milestones: MilestoneInput[]
  nextId: number
}

interface CreateAgreementProps {
  clientAddress: string | null
  chainId: number | null
  networkName: string
  draft: CreateAgreementDraft | null
  draftRevision: number
  onDraftChange: (
    draft: CreateAgreementDraft | null,
    account: string | null,
    chainId: number | null,
  ) => number
  onCreateSubmissionStart: (identity: CreateAgreementDraftIdentity) => void
}

interface FieldErrors {
  projectTitle?: string
  client?: string
  freelancer?: string
  arbiter?: string
  milestones: Record<number, { title?: string; amount?: string }>
}

type MessageKind = 'status' | 'error'

const emptyMilestones = (): MilestoneInput[] => [
  { id: 1, title: '', amount: '' },
]

function amountToWei(amount: string): bigint | null {
  if (!/^\d+(\.\d{1,18})?$/.test(amount)) return null
  try {
    const wei = parseEther(amount)
    return wei > 0n ? wei : null
  } catch {
    return null
  }
}

function calculateTotalWei(milestones: MilestoneInput[]): bigint | null {
  let total = 0n
  for (const milestone of milestones) {
    const amount = amountToWei(milestone.amount)
    if (amount === null) return null
    total += amount
  }
  return total > 0n ? total : null
}

function makeDraft(draft: CreateAgreementDraft): CreateAgreementDraft | null {
  const isEmpty = draft.projectTitle === '' &&
    draft.freelancer === '' &&
    draft.arbiter === '' &&
    draft.milestones.length === 1 &&
    draft.milestones[0].title === '' &&
    draft.milestones[0].amount === ''
  if (isEmpty) return null
  return {
    ...draft,
    milestones: draft.milestones.map((milestone) => ({ ...milestone })),
  }
}

function validateAgreement(
  projectTitle: string,
  freelancer: string,
  arbiter: string,
  clientAddress: string | null,
  milestones: MilestoneInput[],
): { errors: FieldErrors; message: string; totalWei: bigint | null } {
  const errors: FieldErrors = { milestones: {} }
  let message = ''
  const report = (text: string) => {
    if (!message) message = text
  }

  if (!projectTitle.trim()) {
    errors.projectTitle = 'Please enter a project title.'
    report(errors.projectTitle)
  } else if (new TextEncoder().encode(projectTitle).length > 120) {
    errors.projectTitle = 'Project title must be 120 bytes or less.'
    report(errors.projectTitle)
  }

  const overlongMilestoneTitle = milestones.some(
    (milestone) => new TextEncoder().encode(milestone.title).length > 100,
  )
  if (overlongMilestoneTitle) {
    report('Milestone title must be 100 bytes or less.')
  }

  const validFreelancer = isAddress(freelancer)
  const validArbiter = isAddress(arbiter)
  if (!validFreelancer) errors.freelancer = 'Enter a valid Ethereum wallet address.'
  if (!validArbiter) errors.arbiter = 'Enter a valid Ethereum wallet address.'
  if (!validFreelancer || !validArbiter) {
    report('Please enter valid Ethereum wallet addresses.')
  }

  const validClient = Boolean(clientAddress && isAddress(clientAddress))
  if (!validClient) {
    errors.client = 'Connect MetaMask to Hardhat Local to identify the Client wallet.'
    report('Please connect your MetaMask wallet first.')
  }

  if (validClient && validFreelancer && validArbiter && clientAddress) {
    const addresses = {
      client: clientAddress.toLowerCase(),
      freelancer: freelancer.toLowerCase(),
      arbiter: arbiter.toLowerCase(),
    }
    const zeroAddress = '0x0000000000000000000000000000000000000000'
    if (Object.values(addresses).includes(zeroAddress)) {
      if (addresses.client === zeroAddress) errors.client = 'Zero wallet addresses are not allowed.'
      if (addresses.freelancer === zeroAddress) errors.freelancer = 'Zero wallet addresses are not allowed.'
      if (addresses.arbiter === zeroAddress) errors.arbiter = 'Zero wallet addresses are not allowed.'
      report('Zero wallet addresses are not allowed.')
    }
    if (new Set(Object.values(addresses)).size !== 3) {
      if (addresses.client === addresses.freelancer || addresses.client === addresses.arbiter) {
        errors.client = 'Client, Freelancer and Arbiter must have different wallet addresses.'
      }
      if (addresses.freelancer === addresses.client || addresses.freelancer === addresses.arbiter) {
        errors.freelancer = 'Client, Freelancer and Arbiter must have different wallet addresses.'
      }
      if (addresses.arbiter === addresses.client || addresses.arbiter === addresses.freelancer) {
        errors.arbiter = 'Client, Freelancer and Arbiter must have different wallet addresses.'
      }
      report('Client, Freelancer and Arbiter must have different wallet addresses.')
    }
  }

  if (milestones.length < 1 || milestones.length > 20) {
    report('Agreement must have 1 to 20 milestones.')
  }

  for (const milestone of milestones) {
    if (!milestone.title.trim()) {
      errors.milestones[milestone.id] = {
        ...errors.milestones[milestone.id],
        title: 'Enter a milestone title.',
      }
      report('Please enter valid milestones and positive ETH amounts.')
    } else if (new TextEncoder().encode(milestone.title).length > 100) {
      errors.milestones[milestone.id] = {
        ...errors.milestones[milestone.id],
        title: 'Milestone title must be 100 bytes or less.',
      }
    }
    if (amountToWei(milestone.amount) === null) {
      errors.milestones[milestone.id] = {
        ...errors.milestones[milestone.id],
        amount: 'Enter a positive ETH amount with up to 18 decimal places.',
      }
      report('Please enter valid milestones and positive ETH amounts.')
    }
  }

  const totalWei = calculateTotalWei(milestones)
  if (totalWei === null && milestones.every((milestone) => amountToWei(milestone.amount) !== null)) {
    report('Invalid escrow amount.')
  }

  return { errors, message, totalWei }
}

function CreateAgreement({
  clientAddress,
  chainId,
  networkName,
  draft,
  draftRevision,
  onDraftChange,
  onCreateSubmissionStart,
}: CreateAgreementProps) {
  const [projectTitle, setProjectTitle] = useState(draft?.projectTitle ?? '')
  const [freelancer, setFreelancer] = useState(draft?.freelancer ?? '')
  const [arbiter, setArbiter] = useState(draft?.arbiter ?? '')
  const [milestones, setMilestones] = useState<MilestoneInput[]>(
    () => draft?.milestones.map((milestone) => ({ ...milestone })) ?? emptyMilestones(),
  )
  const draftValues = useRef<CreateAgreementDraft>({
    projectTitle: draft?.projectTitle ?? '',
    freelancer: draft?.freelancer ?? '',
    arbiter: draft?.arbiter ?? '',
    milestones: draft?.milestones.map((milestone) => ({ ...milestone })) ?? emptyMilestones(),
    nextId: draft?.nextId ?? 2,
  })
  const draftRevisionRef = useRef(draftRevision)
  const [localDraftRevision, setLocalDraftRevision] = useState(draftRevision)
  const draftWasCleared = draft === null && draftRevision > localDraftRevision
  const currentProjectTitle = draftWasCleared ? '' : projectTitle
  const currentFreelancer = draftWasCleared ? '' : freelancer
  const currentArbiter = draftWasCleared ? '' : arbiter
  const currentMilestones = draftWasCleared ? emptyMilestones() : milestones
  const [message, setMessage] = useState('')
  const [messageKind, setMessageKind] = useState<MessageKind>('status')
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({ milestones: {} })
  const [previewOpen, setPreviewOpen] = useState(false)
  const { busy, isSubmitting, start } = useEscrowTransaction('Create agreement')
  const [transactionHash, setTransactionHash] = useState('')
  const [toast, setToast] = useState<{
    type: ToastType
    message: string
  } | null>(null)

  const totalWei = calculateTotalWei(currentMilestones)
  const networkReady = Boolean(clientAddress && isAddress(clientAddress) && chainId === ESCROW_CHAIN_ID)

  function clearFeedback() {
    setFieldErrors({ milestones: {} })
    setMessage('')
    setMessageKind('status')
    setPreviewOpen(false)
  }

  function updateDraft(next: CreateAgreementDraft) {
    draftValues.current = next
    const revision = onDraftChange(makeDraft(next), clientAddress, chainId)
    draftRevisionRef.current = revision
    setLocalDraftRevision(revision)
  }

  function getCurrentDraftValues() {
    if (draftWasCleared) {
      const emptyDraft = {
        projectTitle: '',
        freelancer: '',
        arbiter: '',
        milestones: emptyMilestones(),
        nextId: 2,
      }
      draftValues.current = emptyDraft
      draftRevisionRef.current = draftRevision
      setLocalDraftRevision(draftRevision)
      setProjectTitle('')
      setFreelancer('')
      setArbiter('')
      setMilestones(emptyDraft.milestones)
    }
    return draftValues.current
  }

  function changeProjectTitle(value: string) {
    const current = getCurrentDraftValues()
    setProjectTitle(value)
    updateDraft({ ...current, projectTitle: value })
    clearFeedback()
  }

  function changeFreelancer(value: string) {
    const current = getCurrentDraftValues()
    setFreelancer(value)
    updateDraft({ ...current, freelancer: value })
    clearFeedback()
  }

  function changeArbiter(value: string) {
    const current = getCurrentDraftValues()
    setArbiter(value)
    updateDraft({ ...current, arbiter: value })
    clearFeedback()
  }

  function addMilestone() {
    const current = getCurrentDraftValues()
    if (current.milestones.length >= 20) {
      setMessage('Maximum 20 milestones allowed.')
      setMessageKind('error')
      return
    }

    const nextMilestones = [...current.milestones, { id: current.nextId, title: '', amount: '' }]
    setMilestones(nextMilestones)
    updateDraft({ ...current, milestones: nextMilestones, nextId: current.nextId + 1 })
    clearFeedback()
  }

  function removeMilestone(id: number) {
    const current = getCurrentDraftValues()
    if (current.milestones.length <= 1) {
      setMessage('At least one milestone is required.')
      setMessageKind('error')
      return
    }

    const nextMilestones = current.milestones.filter((item) => item.id !== id)
    setMilestones(nextMilestones)
    updateDraft({ ...current, milestones: nextMilestones })
    clearFeedback()
  }

  function updateMilestone(id: number, field: 'title' | 'amount', value: string) {
    const current = getCurrentDraftValues()
    const nextMilestones = current.milestones.map((item) =>
      item.id === id ? { ...item, [field]: value } : item,
    )
    setMilestones(nextMilestones)
    updateDraft({ ...current, milestones: nextMilestones })
    clearFeedback()
  }

  function validateForm(): bigint | null {
    const validation = validateAgreement(
      currentProjectTitle,
      currentFreelancer,
      currentArbiter,
      clientAddress,
      currentMilestones,
    )
    setFieldErrors(validation.errors)
    setMessage(validation.message)
    setMessageKind(validation.message ? 'error' : 'status')
    return validation.message ? null : validation.totalWei
  }

  function previewAgreement() {
    const validatedTotal = validateForm()
    if (validatedTotal === null) return
    setPreviewOpen(true)
    setMessage(`Preview valid! Total escrow: ${formatEther(validatedTotal)} ETH. No transaction sent.`)
  }

  async function submitAgreement() {
    if (busy || !networkReady || !clientAddress || chainId === null || validateForm() === null) return

    const submissionIdentity: CreateAgreementDraftIdentity = {
      revision: draftRevisionRef.current,
      account: clientAddress.toLowerCase(),
      chainId,
    }

    const result = start((account) => createEscrowAgreement({
      clientAddress: account,
      projectTitle: currentProjectTitle,
      freelancer: currentFreelancer,
      arbiter: currentArbiter,
      milestones: currentMilestones.map((item) => ({
        title: item.title,
        amount: item.amount,
      })),
    }))
    if (!result) return
    onCreateSubmissionStart(submissionIdentity)
    setPreviewOpen(false)
    setTransactionHash('')
    setToast(null)
    setMessage('Preparing transaction. Please confirm in MetaMask.')
    setMessageKind('status')

    try {
      const hash = await result
      if (!hash) return

      setTransactionHash(hash)

      const successMessage =
        'Agreement created successfully on Hardhat Local! Transaction confirmed.'

      setMessage(successMessage)
      setMessageKind('status')
      setToast({
        type: 'success',
        message: successMessage,
      })
    } catch (err) {
      console.error('Agreement creation failed:', err)

      const friendlyMessage = getTransactionErrorMessage(err)

      setMessage(`Transaction failed: ${friendlyMessage}`)
      setMessageKind('status')

      setToast({
        type: 'error',
        message: friendlyMessage,
      })
    }
  }

  function inputError(id: string, value?: string) {
    return (
      <p id={id} className="create-field-error" role={value ? 'alert' : undefined}>
        {value ?? ''}
      </p>
    )
  }

  return (
    <section className="create-agreement" aria-labelledby="create-agreement-heading">
      <header className="create-page-header">
        <p className="create-eyebrow">New escrow agreement</p>
        <h2 id="create-agreement-heading">Create your agreement.</h2>
        <p>Set the project details, choose the participants, and divide escrow into milestone payments.</p>
      </header>

      <form className="create-layout" aria-label="Create agreement form" noValidate onSubmit={(event) => event.preventDefault()}>
        <div className="create-form-main">
          <section className="panel create-section" aria-labelledby="project-information-heading">
            <header className="create-section-heading">
              <span className="create-section-number" aria-hidden="true">01</span>
              <div>
                <h3 id="project-information-heading">Project Information</h3>
                <p className="field-hint">Describe the work covered by this agreement.</p>
              </div>
            </header>
            <div className="create-field">
              <label htmlFor="create-project-title">Project Title</label>
              <input
                id="create-project-title"
                type="text"
                value={currentProjectTitle}
                onChange={(event) => changeProjectTitle(event.target.value)}
                placeholder="Website Development"
                maxLength={120}
                disabled={busy}
                aria-invalid={Boolean(fieldErrors.projectTitle)}
                aria-describedby="create-project-title-hint create-project-title-error"
              />
              <p id="create-project-title-hint" className="field-hint">Up to 120 UTF-8 bytes.</p>
              {inputError('create-project-title-error', fieldErrors.projectTitle)}
            </div>
          </section>

          <section className="panel create-section" aria-labelledby="participants-heading">
            <header className="create-section-heading">
              <span className="create-section-number" aria-hidden="true">02</span>
              <div>
                <h3 id="participants-heading">Participants</h3>
                <p className="field-hint">The connected Client wallet signs and funds the agreement.</p>
              </div>
            </header>
            <div className="create-client-wallet" aria-labelledby="client-wallet-label">
              <div>
                <span id="client-wallet-label" className="create-field-label">Client Wallet</span>
                <p className="field-hint">Read-only · Connected transaction signer</p>
              </div>
              <code title={networkReady ? clientAddress ?? undefined : undefined}>
                {networkReady ? clientAddress : 'Connect MetaMask to Hardhat Local'}
              </code>
              {inputError('create-client-error', fieldErrors.client)}
            </div>
            <div className="create-fields-grid">
              <div className="create-field">
                <label htmlFor="create-freelancer">Freelancer Wallet</label>
                <input
                  id="create-freelancer"
                  type="text"
                  value={currentFreelancer}
                  onChange={(event) => changeFreelancer(event.target.value)}
                  placeholder="0x..."
                  autoComplete="off"
                  disabled={busy}
                  aria-invalid={Boolean(fieldErrors.freelancer)}
                  aria-describedby="create-freelancer-hint create-freelancer-error"
                />
                <p id="create-freelancer-hint" className="field-hint">Enter the wallet that receives milestone payments.</p>
                {inputError('create-freelancer-error', fieldErrors.freelancer)}
              </div>
              <div className="create-field">
                <label htmlFor="create-arbiter">Arbiter Wallet</label>
                <input
                  id="create-arbiter"
                  type="text"
                  value={currentArbiter}
                  onChange={(event) => changeArbiter(event.target.value)}
                  placeholder="0x..."
                  autoComplete="off"
                  disabled={busy}
                  aria-invalid={Boolean(fieldErrors.arbiter)}
                  aria-describedby="create-arbiter-hint create-arbiter-error"
                />
                <p id="create-arbiter-hint" className="field-hint">Enter the trusted dispute-resolution wallet.</p>
                {inputError('create-arbiter-error', fieldErrors.arbiter)}
              </div>
            </div>
          </section>

          <section className="panel create-section" aria-labelledby="milestones-heading">
            <header className="create-section-heading">
              <span className="create-section-number" aria-hidden="true">03</span>
              <div>
                <h3 id="milestones-heading">Payment Milestones</h3>
                <p className="field-hint">Define the deliverables and the ETH released for each one.</p>
              </div>
              <span className="create-milestone-count">{currentMilestones.length} / 20</span>
            </header>

            <div className="create-milestone-list">
              {currentMilestones.map((item, index) => {
                const errors = fieldErrors.milestones[item.id] ?? {}
                return (
                  <article key={item.id} className="create-milestone">
                    <header className="create-milestone-heading">
                      <h4>Milestone {index + 1}</h4>
                      <button
                        type="button"
                        className="button button-ghost create-remove"
                        aria-label={`Remove Milestone ${index + 1}`}
                        onClick={() => removeMilestone(item.id)}
                        disabled={busy}
                      >
                        Remove
                      </button>
                    </header>
                    <div className="create-milestone-fields">
                      <div className="create-field">
                        <label htmlFor={`create-milestone-title-${item.id}`}>Milestone Title</label>
                        <input
                          id={`create-milestone-title-${item.id}`}
                          type="text"
                          placeholder="Milestone Title"
                          value={item.title}
                          onChange={(event) => updateMilestone(item.id, 'title', event.target.value)}
                          maxLength={100}
                          disabled={busy}
                          aria-invalid={Boolean(errors.title)}
                          aria-describedby={`create-milestone-title-hint-${item.id} create-milestone-title-error-${item.id}`}
                        />
                        <p id={`create-milestone-title-hint-${item.id}`} className="field-hint">Up to 100 UTF-8 bytes.</p>
                        {inputError(`create-milestone-title-error-${item.id}`, errors.title)}
                      </div>
                      <div className="create-field">
                        <label htmlFor={`create-milestone-amount-${item.id}`}>Payment Amount</label>
                        <div className="create-amount-control">
                          <input
                            id={`create-milestone-amount-${item.id}`}
                            type="text"
                            inputMode="decimal"
                            placeholder="ETH Amount"
                            value={item.amount}
                            onChange={(event) => updateMilestone(item.id, 'amount', event.target.value)}
                            disabled={busy}
                            aria-invalid={Boolean(errors.amount)}
                            aria-describedby={`create-milestone-amount-hint-${item.id} create-milestone-amount-error-${item.id}`}
                          />
                          <span aria-hidden="true">ETH</span>
                        </div>
                        <p id={`create-milestone-amount-hint-${item.id}`} className="field-hint">Positive amount · up to 18 decimal places.</p>
                        {inputError(`create-milestone-amount-error-${item.id}`, errors.amount)}
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
            <button
              type="button"
              className="button button-secondary create-add-milestone"
              onClick={addMilestone}
              disabled={busy || currentMilestones.length >= 20}
              aria-describedby="create-milestone-limit"
            >
              Add milestone
            </button>
            <p id="create-milestone-limit" className="field-hint">Agreements support 1 to 20 milestones.</p>
            {messageKind === 'error' && message && (
              <p className="notice notice-error create-action-message" role="alert">{message}</p>
            )}
          </section>
        </div>

        <aside className="panel create-summary" aria-labelledby="escrow-summary-heading">
          <header className="create-summary-heading">
            <p className="create-eyebrow">Review before signing</p>
            <h3 id="escrow-summary-heading">Escrow Summary</h3>
          </header>
          <div className="create-total">
            <span>Total Escrow</span>
            <strong>{totalWei === null ? '—' : `${formatEther(totalWei)} ETH`}</strong>
            {totalWei === null && <p className="field-hint">Complete every milestone amount to calculate the total.</p>}
          </div>
          <dl className="create-summary-stats">
            <div><dt>Milestones</dt><dd>{currentMilestones.length}</dd></div>
            <div>
              <dt>Network</dt>
              <dd>{networkName} · {chainId === null ? 'Unknown chain' : `Chain ${chainId}`}</dd>
            </div>
          </dl>
          <div className="create-summary-client">
            <span className="create-field-label">Client Wallet</span>
            <code>{networkReady ? clientAddress : 'Wallet context unavailable'}</code>
            {fieldErrors.client && <p className="create-field-error" role="alert">{fieldErrors.client}</p>}
          </div>
          <section className="create-breakdown" aria-labelledby="payment-breakdown-heading">
            <h4 id="payment-breakdown-heading">Payment breakdown</h4>
            <ul>
              {currentMilestones.map((item, index) => {
                const amount = amountToWei(item.amount)
                return (
                  <li key={item.id}>
                    <span>{item.title.trim() || `Milestone ${index + 1}`}</span>
                    <strong>{amount === null ? 'Enter a valid amount' : `${formatEther(amount)} ETH`}</strong>
                  </li>
                )
              })}
            </ul>
          </section>
          <p className="create-escrow-explainer">
            ETH is placed in escrow when the creation transaction is confirmed and released according to the Smart Contract rules. Gas fees are separate from the escrow total.
          </p>

          <div className="create-form-actions">
            <button
              type="button"
              className="button button-outline"
              onClick={previewAgreement}
              disabled={busy}
            >
              Preview Agreement
            </button>
            <button
              type="button"
              className="button button-primary"
              onClick={submitAgreement}
              disabled={busy || !networkReady}
            >
              {isSubmitting ? 'Processing Transaction...' : 'Create On-Chain Agreement'}
            </button>
          </div>

          {message && messageKind === 'status' && (
            <p className="notice create-action-message" role="status">{message}</p>
          )}
          {transactionHash && (
            <p className="transaction-hash">
              <strong>Transaction Hash:</strong> <code>{transactionHash}</code>
            </p>
          )}
          {toast && <Toast notification={toast} onClose={() => setToast(null)} />}

          {previewOpen && totalWei !== null && (
            <section className="create-preview" aria-labelledby="agreement-preview-heading" aria-live="polite">
              <header>
                <p className="create-eyebrow">No transaction sent</p>
                <h4 id="agreement-preview-heading">Agreement Preview</h4>
              </header>
              <dl>
                <div><dt>Project</dt><dd>{currentProjectTitle}</dd></div>
                <div><dt>Client</dt><dd><code>{clientAddress}</code></dd></div>
                <div><dt>Freelancer</dt><dd><code>{currentFreelancer}</code></dd></div>
                <div><dt>Arbiter</dt><dd><code>{currentArbiter}</code></dd></div>
                <div><dt>Total Escrow</dt><dd>{formatEther(totalWei)} ETH</dd></div>
              </dl>
              <ol>
                {currentMilestones.map((item, index) => {
                  const amount = amountToWei(item.amount)
                  return (
                    <li key={item.id}>
                      <span>Milestone {index + 1}: {item.title}</span>
                      <strong>{amount === null ? 'Invalid amount' : `${formatEther(amount)} ETH`}</strong>
                    </li>
                  )
                })}
              </ol>
            </section>
          )}
        </aside>
      </form>
    </section>
  )
}

export default CreateAgreement
