import React from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { TooltipIcon } from '../Tooltip';

/** Collapsible block. `value` is a short state shown on the closed header. */
export function Disclosure({ title, value, open, onOpenChange, className, children, ...props }) {
  const [localOpen, setLocalOpen] = React.useState(false);
  const isOpen = open ?? localOpen;
  const setOpen = onOpenChange ?? setLocalOpen;
  return (
    <details
      open={isOpen}
      onToggle={(event) => {
        // toggle also fires after a programmatic change, and bubbles from nested blocks in React
        if (event.target === event.currentTarget) setOpen(event.currentTarget.open);
      }}
      className={cn('group border-t', className)}
      {...props}
    >
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 py-3 font-semibold [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">{title}</span>
        {value && <span className="text-right text-sm font-normal text-muted-foreground">{value}</span>}
        <ChevronDown aria-hidden="true" className={cn('h-5 w-5 shrink-0 text-muted-foreground transition-transform', isOpen && 'rotate-180')} />
      </summary>
      <div className="grid min-w-0 gap-5 pb-6">{children}</div>
    </details>
  );
}

/** Row of buttons where one is pressed. */
export function Segmented({ label, options, value, onChange, className }) {
  return (
    <div role="group" aria-label={label} className={cn('flex gap-1 rounded-lg border border-input bg-field p-[3px]', className)}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            'min-h-11 flex-1 rounded-md px-1.5 py-1 text-[15px] leading-tight transition-colors',
            value === option.value ? 'bg-primary font-semibold text-primary-foreground' : 'hover:bg-accent'
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Field({ id, label, hint, tooltip, children, ...inputProps }) {
  return (
    <div className="min-w-0">
      <Label htmlFor={id} className="mb-1.5 min-h-5 gap-0.5 text-[15px] font-semibold leading-tight">
        {label}
        {tooltip && <TooltipIcon term={tooltip} />}
      </Label>
      {children ?? <Input id={id} aria-describedby={hint ? `${id}-hint` : undefined} {...inputProps} />}
      {hint && <p id={`${id}-hint`} className="hint">{hint}</p>}
    </div>
  );
}

export function SectionTitle({ children, hint }) {
  return (
    <div>
      <h2 className="text-xl font-bold tracking-tight">{children}</h2>
      {hint && <p className="mt-1 text-[15px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function ExternalLink({ href, children, className }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cn('link', className)}>{children}</a>
  );
}
