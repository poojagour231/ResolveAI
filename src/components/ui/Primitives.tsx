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
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="space-y-1 min-w-0">
        <h1 className="text-[22px] sm:text-2xl font-semibold font-display tracking-tight text-slate-900 dark:text-[#F8FAFC]">
          {title}
        </h1>
        {subtitle && (
          <p className="text-[13px] text-slate-600 dark:text-[#94A3B8] max-w-3xl leading-relaxed">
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
      className={`rounded-xl border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] shadow-xs ${className}`}
    >
      {children}
    </div>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
type ButtonSize = 'sm' | 'md';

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
      'bg-[#8B5CF6] hover:bg-[#7C3AED] text-white border border-transparent shadow-xs',
    secondary:
      'bg-white dark:bg-[#17243A] hover:bg-slate-50 dark:hover:bg-[#1E2E4A] text-slate-800 dark:text-[#F8FAFC] border border-slate-300 dark:border-[#26344B]',
    ghost:
      'bg-transparent hover:bg-slate-100 dark:hover:bg-[#17243A] text-slate-700 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F8FAFC] border border-transparent',
    danger:
      'bg-[#EF4444]/12 hover:bg-[#EF4444]/20 text-[#DC2626] dark:text-[#EF4444] border border-[#EF4444]/35',
    success:
      'bg-[#22C55E] hover:bg-[#16A34A] text-white border border-transparent shadow-xs',
  };

  const sizes: Record<ButtonSize, string> = {
    sm: 'px-3 py-1.5 text-[13px] rounded-lg',
    md: 'px-4 py-2 text-[13px] rounded-lg',
  };

  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center gap-2 font-medium transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]/60 disabled:opacity-50 disabled:pointer-events-none cursor-pointer ${variants[variant]} ${sizes[size]} ${className}`}
    >
      {children}
    </button>
  );
}

const inputBase =
  'w-full rounded-lg border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#080D19] px-3 py-2 text-sm text-slate-900 dark:text-[#F8FAFC] placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:outline-none focus:border-[#8B5CF6] focus:ring-2 focus:ring-[#8B5CF6]/25 disabled:opacity-60';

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
      <div className="w-11 h-11 rounded-xl bg-[#8B5CF6]/12 text-[#8B5CF6] flex items-center justify-center mx-auto">
        {icon}
      </div>
      <div className="text-base font-semibold font-display text-slate-900 dark:text-[#F8FAFC]">
        {title}
      </div>
      <p className="text-[13px] text-slate-600 dark:text-[#94A3B8] max-w-md mx-auto leading-relaxed">
        {description}
      </p>
      {action && <div className="pt-2 flex justify-center">{action}</div>}
    </Card>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-md bg-slate-200/80 dark:bg-[#17243A] ${className}`}
      aria-hidden="true"
    />
  );
}

export function WorkspaceSkeleton() {
  return (
    <div className="p-6 space-y-6 max-w-[1600px] mx-auto">
      <div className="space-y-2">
        <Skeleton className="h-7 w-64" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-3.5">
        {Array.from({ length: 6 }).map((_, i) => (
          <Card key={i} className="p-4 space-y-2.5">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-7 w-16" />
            <Skeleton className="h-3 w-28" />
          </Card>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-7 p-5 space-y-3">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-52 w-full" />
        </Card>
        <Card className="lg:col-span-5 p-5 space-y-3">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-52 w-full" />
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      onClick={() => !loading && onCancel()}
    >
      <div
        className="w-full max-w-md rounded-xl border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-5 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <div
            className={`w-9 h-9 rounded-lg shrink-0 flex items-center justify-center ${
              variant === 'danger'
                ? 'bg-[#EF4444]/15 text-[#EF4444]'
                : 'bg-[#8B5CF6]/15 text-[#8B5CF6]'
            }`}
          >
            <AlertTriangle className="w-4.5 h-4.5" />
          </div>
          <div className="space-y-1 min-w-0">
            <h2
              id="confirm-modal-title"
              className="text-base font-semibold font-display text-slate-900 dark:text-[#F8FAFC]"
            >
              {title}
            </h2>
            <p className="text-[13px] text-slate-600 dark:text-[#94A3B8] leading-relaxed">
              {description}
            </p>
          </div>
        </div>
        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-[#26344B]">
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reason-modal-title"
      onClick={() => !loading && onCancel()}
    >
      <div
        className="w-full max-w-md rounded-xl border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-5 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="space-y-1">
          <h2
            id="reason-modal-title"
            className="text-base font-semibold font-display text-slate-900 dark:text-[#F8FAFC]"
          >
            {title}
          </h2>
          <p className="text-[13px] text-slate-600 dark:text-[#94A3B8]">{description}</p>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-slate-700 dark:text-[#F8FAFC]">
            {label} <span className="text-[#EF4444]">*</span>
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
          {err && <p className="text-xs text-[#EF4444]">{err}</p>}
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-[#26344B]">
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
              border: 'border-[#22C55E]/40',
              icon: <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0 mt-0.5" />,
            },
            error: {
              border: 'border-[#EF4444]/40',
              icon: <XCircle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" />,
            },
            info: {
              border: 'border-[#22D3EE]/40',
              icon: <Info className="w-4 h-4 text-[#0284C7] dark:text-[#22D3EE] shrink-0 mt-0.5" />,
            },
          };
          return (
            <div
              key={t.id}
              className={`pointer-events-auto rounded-xl border ${styles[t.type].border} bg-white dark:bg-[#17243A] p-3.5 shadow-xl flex items-start gap-2.5`}
            >
              {styles[t.type].icon}
              <div className="flex-1 min-w-0">
                <div className="text-[13px] font-semibold text-slate-900 dark:text-[#F8FAFC]">
                  {t.title}
                </div>
                {t.message && (
                  <div className="text-xs text-slate-600 dark:text-[#94A3B8] mt-0.5 line-clamp-2">
                    {t.message}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-white"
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
