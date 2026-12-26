import {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5E7EB] dark:border-[#29292B] pb-5">
      <div className="space-y-1 min-w-0">
        <h1 className="text-[24px] sm:text-[26px] font-bold font-display tracking-tight text-[#252525] dark:text-[#F5F5F5] leading-tight">
          {title}
        </h1>
        {subtitle && (
          <p className="text-[13.5px] text-neutral-600 dark:text-neutral-400 max-w-3xl leading-relaxed">
            {subtitle}
          </p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>}
    </div>
  );
}

export function Card({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-xl border border-[#E5E7EB] dark:border-[#29292B] bg-white dark:bg-[#171717] shadow-[0_1px_2px_rgba(23,23,23,0.03)] ${className}`}
    >
      {children}
    </div>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'dark' | 'ghost' | 'danger' | 'success';
type ButtonSize = 'sm' | 'md' | 'lg';

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  const variants: Record<ButtonVariant, string> = {
    primary:
      'bg-[#E85D68] hover:bg-[#D94C58] text-white border border-transparent shadow-xs',
    dark:
      'bg-[#252525] hover:bg-[#333336] dark:bg-[#F5F5F5] dark:hover:bg-white text-white dark:text-[#252525] border border-transparent shadow-xs',
    secondary:
      'bg-white dark:bg-[#1E1E20] hover:bg-[#F4F4F5] dark:hover:bg-[#262629] text-[#252525] dark:text-[#F5F5F5] border border-[#E5E7EB] dark:border-[#323236]',
    ghost:
      'bg-transparent hover:bg-[#F4F4F5] dark:hover:bg-[#242427] text-neutral-700 dark:text-neutral-300 hover:text-[#252525] dark:hover:text-white border border-transparent',
    danger:
      'bg-[#F07878]/12 hover:bg-[#F07878]/20 text-[#A6323C] dark:text-[#FCA5A5] border border-[#F07878]/35',
    success:
      'bg-[#15803D] hover:bg-[#166534] text-white border border-transparent shadow-xs',
  };

  const sizes: Record<ButtonSize, string> = {
    sm: 'px-3 py-1.5 text-[13px] rounded-lg',
    md: 'px-4 py-2 text-[13px] rounded-lg',
    lg: 'px-5 py-2.5 text-[14px] rounded-lg',
  };

  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center gap-2 font-medium transition-all duration-150 whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F07878]/50 disabled:opacity-50 disabled:pointer-events-none cursor-pointer active:translate-y-[0.5px] ${variants[variant]} ${sizes[size]} ${className}`}
    >
      {children}
    </button>
  );
}

const inputBase =
  'w-full rounded-lg border border-[#E5E7EB] dark:border-[#323236] bg-[#F9FAFB] dark:bg-[#111113] px-3.5 py-2 text-sm text-[#252525] dark:text-[#F5F5F5] placeholder:text-neutral-400 dark:placeholder:text-neutral-500 transition-colors focus:outline-none focus:bg-white dark:focus:bg-[#171717] focus:border-[#F07878] focus:ring-2 focus:ring-[#F07878]/20 disabled:opacity-60';

export function Input({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${inputBase} ${className}`} />;
}

export function Select({ className = '', ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`${inputBase} ${className}`} />;
}

export function Textarea({
  className = '',
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`${inputBase} leading-relaxed ${className}`} />;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <Card className="p-10 text-center space-y-3">
      <div className="w-11 h-11 rounded-xl bg-[#F4F4F5] dark:bg-[#242427] text-[#E85D68] flex items-center justify-center mx-auto border border-[#E5E7EB] dark:border-[#323236]">
        {icon}
      </div>
      <div className="text-base font-semibold font-display text-[#252525] dark:text-[#F5F5F5]">
        {title}
      </div>
      <p className="text-[13px] text-neutral-600 dark:text-neutral-400 max-w-md mx-auto leading-relaxed">
        {description}
      </p>
      {action && <div className="pt-2 flex justify-center">{action}</div>}
    </Card>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-md bg-[#F4F4F5] dark:bg-[#242427] ${className}`}
      aria-hidden="true"
    />
  );
}

export function WorkspaceSkeleton() {
  return (
    <div className="p-6 space-y-6 max-w-[1520px] mx-auto">
      <div className="space-y-2">
        <Skeleton className="h-7 w-64" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i} className="p-5 space-y-3">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-8 w-16" />
            <Skeleton className="h-3 w-28" />
          </Card>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-7 p-5 space-y-3">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-56 w-full" />
        </Card>
        <Card className="lg:col-span-5 p-5 space-y-3">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-56 w-full" />
        </Card>
      </div>
    </div>
  );
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'primary';
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, loading, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      onClick={() => !loading && onCancel()}
    >
      <div
        className="w-full max-w-md rounded-xl border border-[#E5E7EB] dark:border-[#29292B] bg-white dark:bg-[#171717] p-6 shadow-2xl space-y-5 animate-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3.5">
          <div className="w-9 h-9 rounded-lg shrink-0 flex items-center justify-center bg-[#F07878]/14 text-[#B83B45] dark:text-[#FCA5A5]">
            <AlertTriangle className="w-4.5 h-4.5" />
          </div>
          <div className="space-y-1 min-w-0">
            <h2
              id="confirm-modal-title"
              className="text-base font-semibold font-display text-[#252525] dark:text-[#F5F5F5]"
            >
              {title}
            </h2>
            <p className="text-[13px] text-neutral-600 dark:text-neutral-400 leading-relaxed">
              {description}
            </p>
          </div>
        </div>
        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E5E7EB] dark:border-[#29292B]">
          <Button variant="secondary" size="sm" onClick={onCancel} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button
            variant={variant === 'danger' ? 'danger' : 'primary'}
            size="sm"
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? 'Processing...' : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function ReasonModal({
  open,
  title,
  description,
  label,
  placeholder,
  confirmLabel = 'Apply Change',
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  label: string;
  placeholder: string;
  confirmLabel?: string;
  loading?: boolean;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setReason('');
      setErr(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, loading, onCancel]);

  if (!open) return null;

  const submit = () => {
    const trimmed = reason.trim();
    if (trimmed.length < 3) {
      setErr('Please enter an audit reason (at least 3 characters).');
      return;
    }
    onConfirm(trimmed);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reason-modal-title"
      onClick={() => !loading && onCancel()}
    >
      <div
        className="w-full max-w-md rounded-xl border border-[#E5E7EB] dark:border-[#29292B] bg-white dark:bg-[#171717] p-6 shadow-2xl space-y-4 animate-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="space-y-1">
          <h2
            id="reason-modal-title"
            className="text-base font-semibold font-display text-[#252525] dark:text-[#F5F5F5]"
          >
            {title}
          </h2>
          <p className="text-[13px] text-neutral-600 dark:text-neutral-400">{description}</p>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-[#252525] dark:text-[#F5F5F5]">
            {label} <span className="text-[#E85D68]">*</span>
          </label>
          <Textarea
            rows={3}
            autoFocus
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              if (err) setErr(null);
            }}
            placeholder={placeholder}
          />
          {err && <p className="text-xs text-[#B83B45] dark:text-[#FCA5A5]">{err}</p>}
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E5E7EB] dark:border-[#29292B]">
          <Button variant="secondary" size="sm" onClick={onCancel} disabled={loading}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" onClick={submit} disabled={loading}>
            {loading ? 'Saving...' : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

type ToastType = 'success' | 'error' | 'info';

interface ToastItem {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
}

interface ToastContextValue {
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
}

const ToastContext = createContext<ToastContextValue>({
  pushToast: () => {},
});

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      setTimeout(() => dismiss(id), 4200);
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={{ pushToast }}>
      {children}
      <div
        className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-88 max-w-[calc(100vw-2rem)] pointer-events-none"
        aria-live="polite"
      >
        {toasts.map((t) => {
          const styles: Record<ToastType, { border: string; icon: ReactNode }> = {
            success: {
              border: 'border-[#15803D]/25 dark:border-[#22C55E]/35',
              icon: <CheckCircle2 className="w-4 h-4 text-[#15803D] dark:text-[#22C55E] shrink-0 mt-0.5" />,
            },
            error: {
              border: 'border-[#F07878]/40',
              icon: <XCircle className="w-4 h-4 text-[#E85D68] shrink-0 mt-0.5" />,
            },
            info: {
              border: 'border-[#E5E7EB] dark:border-[#323236]',
              icon: <Info className="w-4 h-4 text-[#252525] dark:text-[#F5F5F5] shrink-0 mt-0.5" />,
            },
          };
          return (
            <div
              key={t.id}
              className={`pointer-events-auto rounded-xl border ${styles[t.type].border} bg-white dark:bg-[#171717] p-3.5 shadow-[0_12px_28px_-10px_rgba(23,23,23,0.18)] flex items-start gap-2.5 animate-fade-up`}
            >
              {styles[t.type].icon}
              <div className="flex-1 min-w-0">
                <div className="text-[13px] font-semibold text-[#252525] dark:text-[#F5F5F5]">
                  {t.title}
                </div>
                {t.message && (
                  <div className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5 line-clamp-2">
                    {t.message}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                className="p-0.5 text-neutral-400 hover:text-[#252525] dark:hover:text-white cursor-pointer"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
