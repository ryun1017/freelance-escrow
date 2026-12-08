
import { useEffect, useEffectEvent } from 'react'
import './Toast.css'

export type ToastType = 'success' | 'error' | 'info'

interface ToastProps {
  // Pass the state object itself: each emitted notification has a new identity,
  // even when its type and message match the previous notification.
  notification: { type: ToastType; message: string }
  onClose: () => void
}

function Toast({ notification, onClose }: ToastProps) {
  const { type, message } = notification
  const closeLatestNotification = useEffectEvent(onClose)

  useEffect(() => {
    if (notification.type !== 'success') return

    const timeoutId = window.setTimeout(() => closeLatestNotification(), 5000)

    return () => window.clearTimeout(timeoutId)
  }, [notification])

  const titles: Record<ToastType, string> = {
    success: 'Success',
    error: 'Error',
    info: 'Information',
  }

  return (
    <div
      className={`escrow-toast escrow-toast-${type}`}
      role={type === 'error' ? 'alert' : 'status'}
    >
      <div className="escrow-toast-content">
        <strong>{titles[type]}</strong>
        <p>{message}</p>
      </div>

      <button
        type="button"
        className="button button-ghost escrow-toast-close"
        onClick={onClose}
        aria-label="Close notification"
      >
        ×
      </button>
    </div>
  )
}

export default Toast
