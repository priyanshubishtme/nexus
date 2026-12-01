/** NEXUS reusable interface components. */
import { motion, AnimatePresence, useMotionValue, useSpring, type HTMLMotionProps } from 'framer-motion';
import { X, Plus } from 'lucide-react';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type InputHTMLAttributes,
  type TextareaHTMLAttributes,
  type SelectHTMLAttributes,
  type KeyboardEvent,
} from 'react';
import { create } from 'zustand';
import { sfx } from '../lib/sound.ts';
import { useMotion } from '../lib/store.ts';

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ');
}

/* ------------------------------------------------------------ buttons */

type Variant = 'primary' | 'ghost' | 'danger' | 'subtle';
const variants: Record<Variant, string> = {
  primary: 'bg-accent/15 text-white border border-accent/50 hover:bg-accent/25 shadow-[0_0_24px_-6px_var(--nx-accent)]',
  ghost: 'text-silver border border-white/10 hover:border-accent/40 hover:text-white',
  danger: 'text-danger border border-danger/40 hover:bg-danger/10',
  subtle: 'text-mist hover:text-white hover:bg-white/5',
};

/** Magnetic button: gently follows the cursor while hovered, clicks with a mechanical tick. */
export function Button({
  variant = 'ghost',
  size = 'md',
  magnetic = true,
  className,
  children,
  onClick,
  ...rest
}: { variant?: Variant; size?: 'sm' | 'md'; magnetic?: boolean } & HTMLMotionProps<'button'>) {
  const motionLevel = useMotion();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 300, damping: 18 });
  const sy = useSpring(y, { stiffness: 300, damping: 18 });
  const live = magnetic && motionLevel === 'full';
  return (
    <motion.button
      type="button"
      style={live ? { x: sx, y: sy } : undefined}
      onMouseMove={(e) => {
        if (!live) return;
        const r = e.currentTarget.getBoundingClientRect();
        x.set((e.clientX - r.left - r.width / 2) * 0.18);
        y.set((e.clientY - r.top - r.height / 2) * 0.25);
      }}
      onMouseLeave={() => {
        x.set(0);
        y.set(0);
      }}
      whileTap={{ scale: 0.96 }}
      onClick={(e) => {
        sfx.click();
        onClick?.(e);
      }}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-full font-medium tracking-wide transition-colors disabled:opacity-40 disabled:pointer-events-none select-none',
        size === 'sm' ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-sm',
        variants[variant],
        className,
      )}
      {...rest}
    >
      {children}
    </motion.button>
  );
}

export function IconButton({ label, children, className, ...rest }: { label: string } & HTMLMotionProps<'button'>) {
  return (
    <motion.button
      type="button"
      aria-label={label}
      title={label}
      whileTap={{ scale: 0.9 }}
      onClickCapture={() => sfx.click()}
      className={cx('inline-grid place-items-center size-8 rounded-full text-mist hover:text-white hover:bg-white/8 transition-colors', className)}
      {...rest}
    >
      {children}
    </motion.button>
  );
}

/* ------------------------------------------------------------ form fields */

export function Field({ label, error, hint, children, className }: { label: string; error?: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cx('block space-y-1.5', className)}>
      <span className="text-[11px] uppercase tracking-[0.18em] text-mist">{label}</span>
      {children}
      {hint && !error && <span className="block text-xs text-dim">{hint}</span>}
      {error && <span className="block text-xs text-danger">{error}</span>}
    </label>
  );
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx('nx-input', props.className)} />;
}
export function TextArea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea rows={4} {...props} className={cx('nx-input resize-y', props.className)} />;
}
export function Select({ options, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { options: readonly (string | { value: string; label: string })[] }) {
  return (
    <select {...props} className={cx('nx-input', props.className)}>
      {options.map((o) => {
        const v = typeof o === 'string' ? o : o.value;
        const l = typeof o === 'string' ? o.charAt(0).toUpperCase() + o.slice(1) : o.label;
        return (
          <option key={v} value={v} className="bg-obsidian">
            {l}
          </option>
        );
      })}
    </select>
  );
}

export function TagInput({ value, onChange, placeholder = 'Add tag…' }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string }) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const t = draft.trim().replace(/,$/, '');
    if (t && !value.includes(t) && t.length <= 40) onChange([...value, t]);
    setDraft('');
  };
  return (
    <div className="nx-input flex flex-wrap gap-1.5 items-center !py-1.5">
      {value.map((t) => (
        <Chip key={t} onRemove={() => onChange(value.filter((x) => x !== t))}>
          {t}
        </Chip>
      ))}
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e: KeyboardEvent) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            add();
          } else if (e.key === 'Backspace' && !draft && value.length) onChange(value.slice(0, -1));
        }}
        onBlur={add}
        placeholder={placeholder}
        className="flex-1 min-w-24 bg-transparent outline-none text-sm py-1"
      />
    </div>
  );
}

/** Editable list of short strings (strengths, principles, …). */
export function ListEditor({ value, onChange, placeholder }: { value: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  const [draft, setDraft] = useState('');
  return (
    <div className="space-y-1.5">
      {value.map((item, i) => (
        <div key={i} className="flex gap-2 items-center group">
          <span className="size-1.5 rounded-full bg-accent shrink-0" />
          <input
            className="flex-1 bg-transparent border-b border-transparent focus:border-accent/40 outline-none py-1 text-sm"
            value={item}
            aria-label={`${placeholder} ${i + 1}`}
            onChange={(e) => onChange(value.map((v, j) => (j === i ? e.target.value : v)))}
            onBlur={() => onChange(value.filter((v) => v.trim()))}
          />
          <IconButton label="Remove" onClick={() => onChange(value.filter((_, j) => j !== i))} className="opacity-0 group-hover:opacity-100 focus:opacity-100 size-6">
            <X size={12} />
          </IconButton>
        </div>
      ))}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.trim()) onChange([...value, draft.trim()]);
          setDraft('');
        }}
      >
        <input className="nx-input !py-1.5 text-sm" placeholder={placeholder} value={draft} onChange={(e) => setDraft(e.target.value)} />
        <IconButton label="Add" type="submit">
          <Plus size={14} />
        </IconButton>
      </form>
    </div>
  );
}

export function Chip({ children, onRemove, active, onClick, color }: { children: ReactNode; onRemove?: () => void; active?: boolean; onClick?: () => void; color?: string }) {
  const Tag = onClick ? 'button' : 'span';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cx(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs border transition-colors',
        active ? 'border-accent/70 bg-accent/15 text-white' : 'border-white/10 text-mist hover:text-white',
      )}
      style={color ? { borderColor: color + '88', color } : undefined}
    >
      {children}
      {onRemove && (
        <span
          role="button"
          tabIndex={0}
          aria-label="Remove"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          onKeyDown={(e) => e.key === 'Enter' && onRemove()}
          className="hover:text-danger cursor-pointer"
        >
          <X size={11} />
        </span>
      )}
    </Tag>
  );
}

/* ------------------------------------------------------------ layout */

export function Panel({ children, className, alt, title, action, ...rest }: { children: ReactNode; className?: string; alt?: boolean; title?: ReactNode; action?: ReactNode } & HTMLMotionProps<'section'>) {
  return (
    <motion.section className={cx('glass holo-edge p-5', alt ? 'pod-alt' : 'pod', className)} {...rest}>
      {(title || action) && (
        <header className="flex items-center justify-between gap-3 mb-4">
          {title && <h3 className="text-[11px] uppercase tracking-[0.22em] text-mist font-medium">{title}</h3>}
          {action}
        </header>
      )}
      {children}
    </motion.section>
  );
}

/** Text that reveals letter-by-letter (animated text reveal). */
export function RevealText({ text, className, delay = 0 }: { text: string; className?: string; delay?: number }) {
  const m = useMotion();
  if (m === 'off') return <span className={className}>{text}</span>;
  return (
    <span className={className} aria-label={text}>
      {text.split('').map((ch, i) => (
        <motion.span
          key={i}
          aria-hidden
          initial={{ opacity: 0, y: 8, filter: 'blur(6px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          transition={{ delay: delay + i * 0.018, duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          className="inline-block whitespace-pre"
        >
          {ch}
        </motion.span>
      ))}
    </span>
  );
}

export function ModuleHeader({ code, title, subtitle, actions }: { code: string; title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 mb-6">
      <div>
        <div className="font-mono text-[11px] tracking-[0.3em] text-accent/80 mb-1">MODULE {code}</div>
        <h1 className="font-display text-2xl md:text-3xl tracking-wider text-white text-glow">
          <RevealText text={title.toUpperCase()} />
        </h1>
        {subtitle && <p className="text-mist text-sm mt-1 max-w-xl">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange, id }: { tabs: readonly { id: T; label: string }[]; value: T; onChange: (v: T) => void; id?: string }) {
  const auto = useId();
  return (
    <div role="tablist" className="inline-flex flex-wrap gap-1 p-1 rounded-full glass mb-5">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          onClick={() => {
            sfx.click();
            onChange(t.id);
          }}
          className={cx('relative px-3.5 py-1.5 text-xs tracking-wider uppercase rounded-full transition-colors', value === t.id ? 'text-white' : 'text-mist hover:text-white')}
        >
          {value === t.id && <motion.span layoutId={`tab-${id ?? auto}`} className="absolute inset-0 rounded-full bg-accent/15 border border-accent/40" transition={{ type: 'spring', stiffness: 400, damping: 32 }} />}
          <span className="relative">{t.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Empty({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="text-center py-10 px-4 text-mist">
      {icon && <div className="mx-auto mb-3 size-12 grid place-items-center rounded-full border border-accent/20 text-accent/70">{icon}</div>}
      <p className="text-silver">{title}</p>
      {children && <div className="text-sm mt-2">{children}</div>}
    </div>
  );
}

/** Progress ring with an animated stroke. */
export function Ring({ value, size = 56, stroke = 4, color = 'var(--nx-accent)', label, children }: { value: number; size?: number; stroke?: number; color?: string; label?: string; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className="relative inline-grid place-items-center" style={{ width: size, height: size }} role="img" aria-label={label ?? `${Math.round(v * 100)}%`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(255 255 255 / 0.08)" strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - v) }}
          transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
          style={{ filter: `drop-shadow(0 0 4px ${color})` }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-xs text-white">{children ?? `${Math.round(v * 100)}%`}</div>
    </div>
  );
}

export function Bar({ value, color = 'var(--nx-accent)', className }: { value: number; color?: string; className?: string }) {
  return (
    <div className={cx('h-1.5 rounded-full bg-white/8 overflow-hidden', className)} role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}>
      <motion.div className="h-full rounded-full" style={{ background: color, boxShadow: `0 0 10px ${color}` }} initial={{ width: 0 }} animate={{ width: `${Math.min(100, Math.max(0, value * 100))}%` }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }} />
    </div>
  );
}

/** Animated count-up number. */
export function CountUp({ value, decimals = 0, format }: { value: number; decimals?: number; format?: (n: number) => string }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  const m = useMotion();
  useEffect(() => {
    if (m === 'off') {
      setShown(value);
      return;
    }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / 900);
      const e = 1 - (1 - k) ** 3;
      setShown(a + (value - a) * e);
      if (k < 1) raf = requestAnimationFrame(step);
      else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, m]);
  return <>{format ? format(shown) : shown.toFixed(decimals)}</>;
}

/* ------------------------------------------------------------ modal & confirm */

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    sfx.open();
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
      if (e.key === 'Tab' && ref.current) {
        const f = ref.current.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    setTimeout(() => ref.current?.querySelector<HTMLElement>('input, textarea, select, button:not([aria-label="Close"])')?.focus(), 30);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      prev?.focus?.();
    };
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[60] grid place-items-center p-4 bg-void/70 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
          <motion.div
            ref={ref}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={{ opacity: 0, y: 20, scale: 0.97, filter: 'blur(8px)' }}
            animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className={cx('glass holo-edge pod w-full max-h-[90vh] overflow-y-auto p-6 bg-obsidian/80', wide ? 'max-w-3xl' : 'max-w-lg')}
          >
            <header className="flex items-center justify-between mb-5">
              <h2 className="font-display tracking-wider text-white">{title.toUpperCase()}</h2>
              <IconButton label="Close" onClick={onClose}>
                <X size={16} />
              </IconButton>
            </header>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface ConfirmState {
  req: { message: string; detail?: string; danger?: boolean; resolve: (v: boolean) => void } | null;
}
const useConfirmStore = create<ConfirmState>(() => ({ req: null }));

/** Promise-based confirmation dialog. */
export function confirmAction(message: string, opts: { detail?: string; danger?: boolean } = {}): Promise<boolean> {
  return new Promise((resolve) => useConfirmStore.setState({ req: { message, ...opts, resolve } }));
}

export function ConfirmHost() {
  const req = useConfirmStore((s) => s.req);
  const close = (v: boolean) => {
    req?.resolve(v);
    useConfirmStore.setState({ req: null });
  };
  return (
    <Modal open={!!req} onClose={() => close(false)} title="Confirm">
      <p className="text-white">{req?.message}</p>
      {req?.detail && <p className="text-sm text-mist mt-2">{req.detail}</p>}
      <div className="flex justify-end gap-2 mt-6">
        <Button variant="subtle" onClick={() => close(false)}>
          Cancel
        </Button>
        <Button variant={req?.danger ? 'danger' : 'primary'} onClick={() => close(true)}>
          Confirm
        </Button>
      </div>
    </Modal>
  );
}

/** Generic stagger container for list entrances. */
export const stagger = {
  container: { hidden: {}, show: { transition: { staggerChildren: 0.05 } } },
  item: { hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0, transition: { duration: 0.4, ease: [0.22, 1, 0.36, 1] as const } } },
};
