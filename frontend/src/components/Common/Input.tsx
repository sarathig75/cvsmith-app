import cx from 'classnames';
import { forwardRef, useId } from 'react';
import type { InputHTMLAttributes, ReactNode } from 'react';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> & {
  label: string;
  error?: string | null;
  hint?: ReactNode;
  /** Shown on the label's line, at the right (e.g. a 💡 button). */
  labelAction?: ReactNode;
  required?: boolean;
  onChange?: (value: string) => void;
};

export const Input = forwardRef<HTMLInputElement, Props>(function Input(
  { label, error, hint, labelAction, required, onChange, className, id, ...rest },
  ref,
) {
  const auto = useId();
  const inputId = id ?? auto;
  const errId = `${inputId}-error`;
  const hintId = `${inputId}-hint`;
  const describedBy = [error ? errId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className="mb-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <label htmlFor={inputId} className="block text-sm font-medium text-slate-900">
          {label}
          {required && (
            <span className="ml-0.5 text-error-text" aria-hidden="true">
              *
            </span>
          )}
        </label>
        {labelAction}
      </div>
      <input
        ref={ref}
        id={inputId}
        required={required}
        aria-required={required || undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        onChange={(e) => onChange?.(e.target.value)}
        className={cx('field-input', className)}
        // The browser underlines typos in words; not in emails, links, phone numbers or passwords.
        spellCheck={['email', 'url', 'tel', 'password'].includes(rest.type ?? '') ? false : true}
        {...rest}
      />
      {hint && (
        <div id={hintId} className="mt-2 text-xs text-slate-600">
          {hint}
        </div>
      )}
      {error && (
        <p id={errId} role="alert" className="mt-2 text-xs font-medium text-error-text">
          {error}
        </p>
      )}
    </div>
  );
});
