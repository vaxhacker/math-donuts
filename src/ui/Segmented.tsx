import { useRef, type KeyboardEvent } from 'react';

/** `disabled`: kept in its place, dimmed and not pressable. `title`: the button's tip. */
export interface SegOption<T extends string> { value: T; label: string; disabled?: boolean; title?: string }

/** A row of choices, one picked. Radio-group semantics: Tab enters, arrow keys move. */
export function Segmented<T extends string>(props: {
  label: string;
  value: T;
  options: SegOption<T>[];
  onChange(v: T): void;
}) {
  const { label, value, options, onChange } = props;
  const ref = useRef<HTMLDivElement>(null);
  // (Tab enters at the choice picked, or at the first one where none of these is: a shape from More)
  const entry = options.some((o) => o.value === value) ? value : options.find((o) => !o.disabled)?.value;
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const j = (i + d + options.length) % options.length;
    onChange(options[j]!.value);
    const btn = ref.current?.querySelectorAll('button')[j];
    btn?.focus();
  };
  return (
    <div className="seg" role="radiogroup" aria-label={label} ref={ref}>
      {options.map((o, i) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          tabIndex={o.value === entry ? 0 : -1}
          disabled={o.disabled}
          title={o.title}
          onClick={() => onChange(o.value)}
          onKeyDown={(e) => onKey(e, i)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
