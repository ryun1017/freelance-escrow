import { useState } from 'react'

export default function CopyValue({ value, label }: { value: string; label: string }) {
  const [status, setStatus] = useState<'copied' | 'manual' | null>(null)
  const display = value.length <= 14 ? value : `${value.slice(0, 8)}…${value.slice(-6)}`

  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setStatus('copied')
    } catch {
      setStatus('manual')
    }
  }

  return (
    <div className="detail-copy">
      <div className="detail-copy-line">
        <code title={value}>{display}</code>
        <button type="button" className="button button-ghost detail-copy-button"
          aria-label={`Copy ${label}`} title={`Copy ${label}`} onClick={copy}>
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <rect x="8" y="8" width="12" height="12" rx="2" />
            <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
          </svg>
        </button>
      </div>
      <div className="detail-copy-feedback" role="status">
        {status === 'copied' && 'Copied to clipboard'}
        {status === 'manual' && <>Copy manually: <code>{value}</code></>}
      </div>
    </div>
  )
}
