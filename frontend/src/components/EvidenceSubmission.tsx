import { useEffect, useRef, useState } from 'react'
import { createWalletClient, custom } from 'viem'
import 'viem/window'
import { submitEscrowMilestoneEvidence } from '../contracts/escrowWrite'
import Toast, { type ToastType } from './Toast'
import { getTransactionErrorMessage } from '../utils/transactionError'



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
  onSubmitted: () => void
}

function EvidenceSubmission({
  agreementId,
  milestoneId,
  onSubmitted,
}: EvidenceSubmissionProps) {
  const [cid, setCid] = useState('')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [isUploading, setIsUploading] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [message, setMessage] = useState('')
  const [transactionHash, setTransactionHash] = useState('')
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


  const ipfsCid = cid.trim()

  const isIpfsCid =
    /^b[a-z2-7]{20,}$/.test(ipfsCid) ||
    /^Qm[1-9A-HJ-NP-Za-km-z]{44}$/.test(ipfsCid)

  const gatewayUrl = isIpfsCid
    ? `https://gateway.pinata.cloud/ipfs/${encodeURIComponent(ipfsCid)}`
    : null


async function handleUpload() {
  if (!selectedFile || uploadRequestRef.current || isUploading || isSubmitting) return

  const file = selectedFile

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
        body: JSON.stringify({ address, agreementId }),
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
        body: JSON.stringify({ address, agreementId, nonce: challenge.nonce, signature }),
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
    if (uploadRequestRef.current || isUploading || isSubmitting) return

    const trimmedCid = cid.trim()

    if (!validCid) {
      setMessage('Evidence CID must be 1 to 128 UTF-8 bytes.')
      return
    }

    setIsSubmitting(true)
    setMessage('Preparing transaction. Confirm in MetaMask.')
    setTransactionHash('')

    try {
      const hash = await submitEscrowMilestoneEvidence(
        agreementId,
        milestoneId,
        trimmedCid
      )

      setTransactionHash(hash)
      setMessage('Evidence submitted successfully! Transaction confirmed.')
      setToast({
        type: 'success',
        message: 'Evidence submitted successfully! Transaction confirmed.',
      })
      // Refresh Agreement Detail after transaction confirmation
      onSubmitted()
    } catch (err) {
      console.error('Evidence submission failed:', err)

      const friendlyMessage = getTransactionErrorMessage(err)

      setMessage(`Evidence submission failed: ${friendlyMessage}`)

      setToast({
        type: 'error',
        message: friendlyMessage,
      })
    } finally {
      setIsSubmitting(false)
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
      <h4>Submit Milestone Evidence</h4>

      <p style={{ fontSize: 12, color: '#64748b' }}>
        Freelancer only. Submit or update an Evidence CID.
      </p>

    <div style={{ marginTop: 16, marginBottom: 16 }}>
      <label
        htmlFor={`evidence-file-${agreementId}-${milestoneId}`}
        style={{ display: 'block', marginBottom: 8 }}
      >
        Select Evidence File
      </label>

      <input
        ref={fileInputRef}
        id={`evidence-file-${agreementId}-${milestoneId}`}
        type="file"
        accept=".txt,.pdf,.png,.jpg,.jpeg,.json,.zip"
        disabled={isUploading || isSubmitting}
        onChange={(event) => {
          if (uploadRequestRef.current || isSubmitting) return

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
        <p style={{ fontSize: 12, color: '#475569' }}>
          Selected file: {selectedFile.name}
          {' '}({(selectedFile.size / 1024).toFixed(1)} KB)
        </p>
      )}

      <button
        type="button"
        onClick={handleUpload}
        disabled={!selectedFile || isUploading || isSubmitting}
        style={{
          display: 'block',
          marginTop: 10,
          padding: '10px 14px',
        }}
      >
        {isUploading ? 'Uploading to IPFS...' : 'Upload to IPFS'}
      </button>

      {isUploading && (
        <button type="button" onClick={cancelUpload}>
          Cancel Upload
        </button>
      )}

      <p style={{ fontSize: 12, color: '#64748b' }}>
        Max 10 MiB. Allowed: TXT, PDF, PNG, JPG, JSON, ZIP. MetaMask signature required.
      </p>
    </div>

      <label htmlFor={`evidence-cid-${agreementId}-${milestoneId}`}>
        Evidence CID
      </label>

      <input
        id={`evidence-cid-${agreementId}-${milestoneId}`}
        type="text"
        value={cid}
        onChange={(e) => {
          if (uploadRequestRef.current || isSubmitting) return

          setCid(e.target.value)
          setSelectedFile(null)
          if (fileInputRef.current) fileInputRef.current.value = ''
          setMessage('')
          setTransactionHash('')
          setToast(null)
        }}
        placeholder="Enter IPFS CID or local test CID"
        disabled={isUploading || isSubmitting}
        style={{
          display: 'block',
          width: '100%',
          boxSizing: 'border-box',
          marginTop: 8,
          padding: 10,
          borderRadius: 8,
          border: '1px solid #cbd5e1',
        }}
      />

      <p style={{ fontSize: 12, color: '#64748b' }}>
        {cidBytes} / 128 UTF-8 bytes
      </p>

      {gatewayUrl && (
        <p style={{ marginTop: 10, marginBottom: 10 }}>
          <a
            href={gatewayUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              color: '#4f46e5',
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            View Evidence on IPFS
          </a>
        </p>
      )}

      <button
        type="button"
        onClick={handleSubmit}
        disabled={isSubmitting || isUploading || !validCid}
        style={{ padding: '10px 14px', marginTop: 8 }}
      >
        {isSubmitting
          ? 'Submitting Evidence...'
          : 'Submit Evidence On-Chain'}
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
      {toast && (
        <Toast
          notification={toast}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  )
}

export default EvidenceSubmission
