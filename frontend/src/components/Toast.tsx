
import './Toast.css'

export type ToastType = 'success' | 'error' | 'info'

interface ToastProps {
  type: ToastType
  message: string
  onClose: () => void
}

function Toast({ type, message, onClose }: ToastProps) {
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
        className="escrow-toast-close"
        onClick={onClose}
        aria-label="Close notification"
      >
        ×
      </button>
    </div>
  )
}

export default Toast
