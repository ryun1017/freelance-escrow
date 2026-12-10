import { useEffect, useRef, useState } from 'react'
import { createWalletClient, custom } from 'viem'
import 'viem/window'
import { submitEscrowMilestoneEvidence } from '../contracts/escrowWrite'
import Toast, { type ToastType } from './Toast'
import { getTransactionPhaseMessage, useEscrowTransaction } from '../hooks/useEscrowTransaction'
import { getTransactionErrorMessage } from '../utils/transactionError'
import { getIpfsGatewayUrl } from '../utils/ipfsGateway'
import DashboardIcon from './DashboardIcon'

const ALLOWED_MIME_TYPES = new Set([
  'text/plain',
  'application/pdf',
  'image/png',
  'image/jpeg',
  'application/json',
  'application/zip',
  'application/x-zip-compressed',
])

interface EvidenceSubmissionProps {
  agreementId: number
  milestoneId: number
}

function EvidenceSubmission({
  agreementId,
  milestoneId,
}: EvidenceSubmissionProps) {
  const [cid, setCid] = useState('')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [isUploading, setIsUploading] = useState(false)
  const { busy, activePhase, start, isBusy } = useEscrowTransaction('Submit evidence', agreementId, milestoneId)
  const [message, setMessage] = useState('')
  const [transactionHash, setTransactionHash] = useState('')
  const phaseMessage = activePhase ? getTransactionPhaseMessage(activePhase) : ''
  const fileInputRef = useRef<HTMLInputElement>(null)
  const uploadRequestRef = useRef<AbortController | null>(null)

  useEffect(() => () => {
    const request = uploadRequestRef.current
    uploadRequestRef.current = null
    request?.abort()
  }, [])

  const [toast, setToast] = useState<{
    type: ToastType
    message: string
  } | null>(null)

  const cidBytes = new TextEncoder().encode(cid.trim()).length
  const validCid = cidBytes >= 1 && cidBytes <= 128
  const gatewayUrl = getIpfsGatewayUrl(cid.trim())


async function handleUpload() {
  if (!selectedFile || uploadRequestRef.current || isUploading || isBusy()) return

  const file = selectedFile
  const uploadContext = { agreementId, milestoneId }

  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    setMessage('Unsupported file type. Use TXT, PDF, PNG, JPG, JSON, or ZIP.')
    return
  }

  if (file.size > 10 * 1024 * 1024) {
    setMessage('File must not exceed 10 MB.')
    return
  }

  const request = new AbortController()
  uploadRequestRef.current = request
  const isCurrentRequest = () =>
    uploadRequestRef.current === request && !request.signal.aborted

  setIsUploading(true)
  setCid('')
  setToast(null)
  setTransactionHash('')
  setMessage('Uploading evidence file to IPFS...')

    try {
      // 1. Prove the connected wallet is this agreement's freelancer.
      const provider = window.ethereum
      if (!provider) throw new Error('MetaMask is required to upload evidence.')
      const walletClient = createWalletClient({ transport: custom(provider) })
      const [address] = await walletClient.getAddresses()
      if (!address) throw new Error('Connect MetaMask before uploading.')
      if (await walletClient.getChainId() !== 31337) {
        throw new Error('Switch MetaMask to Hardhat Local (31337).')
      }
      if (!isCurrentRequest()) return

      const challengeResponse = await fetch('http://127.0.0.1:3001/api/pinata/challenge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address, ...uploadContext }),
        signal: request.signal,
      })
      if (!challengeResponse.ok) {
        throw new Error(`Upload authorization failed: HTTP ${challengeResponse.status}`)
      }
      const challenge = await challengeResponse.json()
      if (!isCurrentRequest()) return
      if (typeof challenge.nonce !== 'string' || typeof challenge.message !== 'string') {
        throw new Error('Invalid upload authorization challenge.')
      }

      setMessage('Approve the upload authorization signature in MetaMask.')
      const signature = await walletClient.signMessage({ account: address, message: challenge.message })
      if (!isCurrentRequest()) return

      // 2. Request a short-lived, size/MIME-limited signed upload URL.
      const signedResponse = await fetch('http://127.0.0.1:3001/api/pinata/signed-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          address,
          ...uploadContext,
          nonce: challenge.nonce,
          signature,
        }),
        signal: request.signal,
      })
      if (!signedResponse.ok) {
        throw new Error(`Failed to request Pinata upload URL: HTTP ${signedResponse.status}`)
      }
      const signedData = await signedResponse.json()
      if (!isCurrentRequest()) return

      if (
        typeof signedData.url !== 'string' ||
        !signedData.url.startsWith('https://uploads.pinata.cloud/')
      ) {
        throw new Error('Invalid Pinata upload URL.')
      }

      // 3. Upload the selected file directly to Pinata
      const formData = new FormData()
      formData.append('file', file)
      formData.append('network', 'public')

      const uploadResponse = await fetch(signedData.url, {
        method: 'POST',
        body: formData,
        signal: request.signal,
      })

      if (!uploadResponse.ok) {
        throw new Error(`Pinata upload failed: HTTP ${uploadResponse.status}`)
      }

      const uploadData = await uploadResponse.json()
      if (!isCurrentRequest()) return
      const uploadedCid = uploadData?.data?.cid

      if (typeof uploadedCid !== 'string' || !uploadedCid) {
        throw new Error('Pinata did not return a valid CID.')
      }

      if (new TextEncoder().encode(uploadedCid).length > 128) {
        throw new Error('Uploaded CID exceeds the contract limit.')
      }

      // 4. Automatically populate Evidence CID
      setCid(uploadedCid)
      setMessage('File uploaded to IPFS successfully! CID is ready.')
      setToast({
        type: 'success',
        message: 'File uploaded to IPFS successfully! CID is ready.',
      })

    } catch (err) {
      if (!isCurrentRequest()) return

      setMessage(
        err instanceof Error
          ? `IPFS upload failed: ${err.message}`
          : 'IPFS upload failed.'
      )

      setToast({
        type: 'error',
        message: 'IPFS upload failed. Please check your connection and try again.',
      })
    } finally {
      // A cancelled request must not clear a newer upload's pending state.
      if (uploadRequestRef.current === request) {
        uploadRequestRef.current = null
        setIsUploading(false)
      }
    }
  }

  function cancelUpload() {
    const request = uploadRequestRef.current
    uploadRequestRef.current = null
    request?.abort()
    setIsUploading(false)
    setCid('')
    setToast(null)
    setMessage('Upload cancelled. Retry the upload or enter an Evidence CID manually.')
  }

  async function handleSubmit() {
    if (uploadRequestRef.current || isUploading || busy) return

    const trimmedCid = cid.trim()

    if (!validCid) {
      setMessage('Evidence CID must be 1 to 128 UTF-8 bytes.')
      return
    }

    const successMessage = 'Evidence submitted successfully! Transaction confirmed.'
    const result = start(
      (account) => submitEscrowMilestoneEvidence(agreementId, milestoneId, trimmedCid, account),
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
      console.error('Evidence submission failed:', err)

      const friendlyMessage = getTransactionErrorMessage(err)

      setMessage(`Evidence submission failed: ${friendlyMessage}`)

    }
  }

  const panelTitleId = `evidence-panel-${agreementId}-${milestoneId}`
  const fileInputId = `evidence-file-${agreementId}-${milestoneId}`
  const fileHelpId = `${fileInputId}-help`
  const cidInputId = `evidence-cid-${agreementId}-${milestoneId}`

  return (
    <section className="panel form-panel action-panel evidence-action-panel" aria-labelledby={panelTitleId}>
      <header className="action-panel-heading">
        <div className="action-panel-title">
          <span className="action-icon" aria-hidden="true"><DashboardIcon name="deposited" /></span>
          <h4 id={panelTitleId}>Submit Milestone Evidence</h4>
        </div>
        <p className="field-hint">Freelancer only. Submit or update an Evidence CID.</p>
      </header>

      <section className="action-step" aria-labelledby={`${fileInputId}-step`}>
        <div className="action-step-heading">
          <span className="action-step-number" aria-hidden="true">01</span>
          <div>
            <h5 id={`${fileInputId}-step`}>Upload to IPFS</h5>
            <p className="field-hint">Uploading a file gives you a CID; it does not submit evidence to the Smart Contract.</p>
          </div>
        </div>

        <div className="evidence-upload">
          <div className="evidence-file-selection">
            <label htmlFor={fileInputId}>Select Evidence File</label>
            <input
              ref={fileInputRef}
              id={fileInputId}
              type="file"
              accept=".txt,.pdf,.png,.jpg,.jpeg,.json,.zip"
              disabled={isUploading || busy}
              aria-describedby={fileHelpId}
              onChange={(event) => {
                if (uploadRequestRef.current || isBusy()) return

                const file = event.target.files?.[0] ?? null
                setCid('')
                setTransactionHash('')
                setToast(null)

                if (file && file.size > 10 * 1024 * 1024) {
                  setSelectedFile(null)
                  setMessage('File must not exceed 10 MB.')
                  event.target.value = ''
                  return
                }
                if (file && !ALLOWED_MIME_TYPES.has(file.type)) {
                  setSelectedFile(null)
                  setMessage('Unsupported file type. Use TXT, PDF, PNG, JPG, JSON, or ZIP.')
                  event.target.value = ''
                  return
                }

                setSelectedFile(file)
                setMessage('')
              }}
            />
            {selectedFile && (
              <p className="evidence-file-info">
                Selected file: {selectedFile.name} ({(selectedFile.size / 1024).toFixed(1)} KB)
              </p>
            )}
            <p id={fileHelpId} className="field-hint">Max 10 MiB. Allowed: TXT, PDF, PNG, JPG, JSON, ZIP. MetaMask signature required.</p>
          </div>

          <div className="evidence-upload-actions">
            <button
              type="button"
              className="button button-secondary"
              onClick={handleUpload}
              disabled={!selectedFile || isUploading || busy}
            >
              {isUploading ? 'Uploading to IPFS...' : 'Upload to IPFS'}
            </button>
            {isUploading && (
              <button type="button" className="button button-outline" onClick={cancelUpload}>
                Cancel Upload
              </button>
            )}
          </div>
        </div>
      </section>

      <section className="action-step" aria-labelledby={`${cidInputId}-step`}>
        <div className="action-step-heading">
          <span className="action-step-number" aria-hidden="true">02</span>
          <div>
            <h5 id={`${cidInputId}-step`}>Submit Evidence On-Chain</h5>
            <p className="field-hint">Use the uploaded CID or enter one manually, then submit it as a separate transaction.</p>
          </div>
        </div>

        <div className="action-field">
          <label htmlFor={cidInputId}>Evidence CID</label>
          <input
            id={cidInputId}
            type="text"
            value={cid}
            onChange={(event) => {
              if (uploadRequestRef.current || isBusy()) return

              setCid(event.target.value)
              setSelectedFile(null)
              if (fileInputRef.current) fileInputRef.current.value = ''
              setMessage('')
              setTransactionHash('')
              setToast(null)
            }}
            placeholder="Enter IPFS CID or local test CID"
            disabled={isUploading || busy}
            aria-invalid={Boolean(cid) && !validCid}
            aria-describedby={`${cidInputId}-count ${cidInputId}-error`}
          />
          <p id={`${cidInputId}-count`} className="field-hint">{cidBytes} / 128 UTF-8 bytes</p>
          <p
            id={`${cidInputId}-error`}
            className="action-field-error"
            role={cid && !validCid ? 'alert' : undefined}
          >
            {cid && !validCid ? 'Evidence CID must be 1 to 128 UTF-8 bytes.' : ''}
          </p>
        </div>

        {gatewayUrl && (
          <p className="evidence-gateway-link">
            <a href={gatewayUrl} target="_blank" rel="noopener noreferrer">View Evidence on IPFS</a>
          </p>
        )}

        <button
          type="button"
          className="button button-primary action-submit-button"
          onClick={handleSubmit}
          disabled={busy || isUploading || !validCid}
        >
          {activePhase ? 'Submitting Evidence...' : 'Submit Evidence On-Chain'}
        </button>
      </section>

      {phaseMessage
        ? <p className="action-status" role="status">{phaseMessage}</p>
        : message && <p className="action-status" role="status">{message}</p>}
      {transactionHash && (
        <p className="action-transaction-hash">
          <strong>Transaction Hash:</strong> <code>{transactionHash}</code>
        </p>
      )}
      {toast && <Toast notification={toast} onClose={() => setToast(null)} />}
    </section>
  )
}

export default EvidenceSubmission
