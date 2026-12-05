import { useId, type ReactNode } from 'react';
import { DETAIL_LABEL } from './DetailPane';

/**
 * Settings forms in the DetailRow look. A `<Fieldset>` is a card (or a band) with an
 * uppercase legend; each `<FormField>` is a row: label and hint on the left, the control on the
 * right (stacked on a narrow column), rows split by dividers. Inputs keep the classes in
 * `components/form.ts` (INPUT/INPUT_SM ...).
 *
 * FormField renders the control via a render prop so it can wire `id` and `aria-describedby`:
 *   <FormField label="Name" hint="..." error={error}>
 *     {(props) => <input {...props} className={`${INPUT} ${INPUT_OK} mt-0`} />}
 *   </FormField>
 */
export function Fieldset({
  icon,
  legend,
  description,
  aside,
  bare = false,
  className = '',
  children,
}: {
  icon?: ReactNode;
  legend: ReactNode;
  description?: ReactNode;
  /** on the right of the legend line */
  aside?: ReactNode;
  /** no card: just the legend and the rows (inside a DetailPane, say) */
  bare?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <fieldset
      className={`min-w-0 ${bare ? 'border-t border-line-2' : 'panel overflow-hidden'} ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 px-5 pb-1 pt-4">
        <div className="min-w-0">
          <legend className={`${DETAIL_LABEL} float-left`}>
            {icon}
            {legend}
          </legend>
          {description && (
            <p className="clear-left max-w-[60ch] pt-1 text-[12.5px] leading-snug text-ink-3">
              {description}
            </p>
          )}
        </div>
        {aside && <div className="flex shrink-0 items-center gap-2">{aside}</div>}
      </div>
      <div className="divide-y divide-line-2">{children}</div>
    </fieldset>
  );
}

/** What FormField hands its control. */
export type FieldControlProps = {
  id: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
};

export function FormField({
  label,
  hint,
  error,
  layout = 'row',
  labelWidth = 200,
  className = '',
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  /** `row`: label left, control right (from sm); `stack`: label over the control */
  layout?: 'row' | 'stack';
  labelWidth?: number;
  className?: string;
  /** the control, given its id and aria props; or a node (then label it yourself) */
  children: ReactNode | ((props: FieldControlProps) => ReactNode);
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : '', error ? errorId : ''].filter(Boolean).join(' ');
  const control =
    typeof children === 'function'
      ? children({
          id,
          'aria-describedby': describedBy || undefined,
          'aria-invalid': error ? true : undefined,
        })
      : children;
  const isRow = layout === 'row';
  return (
    <div
      className={`grid gap-2 px-5 py-3.5 ${isRow ? 'sm:grid-cols-[var(--field-label)_1fr] sm:gap-6' : ''} ${className}`}
      style={isRow ? { ['--field-label' as string]: `${labelWidth}px` } : undefined}
    >
      <div className="min-w-0">
        <label htmlFor={id} className="block text-[13px] font-semibold text-ink">
          {label}
        </label>
        {hint && (
          <p id={hintId} className="mt-0.5 text-[12px] leading-snug text-ink-3">
            {hint}
          </p>
        )}
      </div>
      <div className="min-w-0 self-center">
        {control}
        {error && (
          <p id={errorId} className="mt-1.5 text-[12px] text-danger">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

/** A Fieldset row with a switch (or any small control) on the right, for on/off settings. */
export function ToggleRow({
  label,
  hint,
  control,
  className = '',
}: {
  label: ReactNode;
  hint?: ReactNode;
  /** e.g. <Switch isOn={…} onChange={…} label="…" /> */
  control: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex items-start justify-between gap-4 px-5 py-3.5 ${className}`}>
      <div className="min-w-0">
        <p className="text-[13px] font-semibold text-ink">{label}</p>
        {hint && <p className="mt-0.5 text-[12px] leading-snug text-ink-3">{hint}</p>}
      </div>
      <div className="shrink-0 pt-0.5">{control}</div>
    </div>
  );
}
