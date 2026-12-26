import { Info } from 'lucide-react';
import { useId, useState } from 'react';

interface InfoTipProps {
  text: string;
  label?: string;
  align?: 'left' | 'right' | 'center';
}

export function InfoTip({ text, label = 'More information', align = 'center' }: InfoTipProps) {
  const [open, setOpen] = useState(false);
  const tooltipId = useId();

  const alignClass =
    align === 'left'
      ? 'left-0'
      : align === 'right'
        ? 'right-0'
        : 'left-1/2 -translate-x-1/2';

  return (
    <span
      className="relative inline-flex items-center align-middle"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-label={label}
        aria-describedby={open ? tooltipId : undefined}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="inline-flex items-center justify-center rounded-full p-0.5 text-neutral-400 hover:text-[#E85D68] focus-visible:text-[#C4454F] transition-colors cursor-help"
      >
        <Info className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
      {open && (
        <span
          id={tooltipId}
          role="tooltip"
          className={`absolute bottom-full mb-2 z-50 w-56 max-w-[80vw] rounded-lg border border-[#E5E7EB] dark:border-[#323236] bg-[#171717] dark:bg-[#F5F5F5] px-2.5 py-2 text-[11.5px] font-normal leading-snug text-white dark:text-[#252525] shadow-lg pointer-events-none normal-case tracking-normal ${alignClass}`}
        >
          {text}
        </span>
      )}
    </span>
  );
}
