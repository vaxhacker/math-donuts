import { useRef, useState, type ReactNode } from 'react';
import { TYPED_MOST } from '../numbers/parse';

/** − value + : the only way values are set (no sliders). With `field` the value is a box to type in
 *  (SPEC 57.2): press it or Tab to it, type, Enter or leaving it applies, Escape puts the old value
 *  back. It keeps the value's width and height. */
export function Stepper(props: {
  label: string;
  value: ReactNode;
  onMinus(): void;
  onPlus(): void;
  canMinus: boolean;
  canPlus: boolean;
  className?: string;
  field?: { text: string; commit(typed: string): void };
}) {
  const { label, value, onMinus, onPlus, canMinus, canPlus, field } = props;
  return (
    <span className={'stepper ' + (props.className ?? '')} role="group" aria-label={label}>
      <button type="button" aria-label={`${label}: less`} onClick={onMinus} disabled={!canMinus}>{'−'}</button>
      {field ? <StepField label={label} text={field.text} commit={field.commit} /> : <span className="stepper-v" aria-live="polite">{value}</span>}
      <button type="button" aria-label={`${label}: more`} onClick={onPlus} disabled={!canPlus}>+</button>
    </span>
  );
}

function StepField({ label, text, commit }: { label: string; text: string; commit(typed: string): void }) {
  // the draft exists only once something is typed: a box only focused shows the value as it is now
  // (a run goes on turning it) and leaving it changes nothing
  const [draft, setDraft] = useState<string | null>(null);
  // the draft as typed, read by Enter and by leaving the box (a ref, so the two never apply it twice)
  const live = useRef<string | null>(null);
  const put = (v: string | null) => { live.current = v; setDraft(v); };
  const apply = () => {
    const v = live.current;
    put(null);
    if (v !== null && v.trim() !== text) commit(v);
  };
  return (
    <input
      className="stepper-v stepper-field num"
      aria-label={label}
      inputMode="decimal"
      autoComplete="off"
      spellCheck={false}
      maxLength={TYPED_MOST}
      value={draft ?? text}
      onFocus={(e) => { const el = e.target; requestAnimationFrame(() => { if (document.activeElement === el) el.select(); }); }}
      onChange={(e) => put(e.target.value)}
      onBlur={apply}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); apply(); e.currentTarget.blur(); }
        else if (e.key === 'Escape') { e.preventDefault(); put(null); e.currentTarget.blur(); }
      }}
    />
  );
}
