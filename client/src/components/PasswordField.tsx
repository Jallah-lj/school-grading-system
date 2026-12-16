import { forwardRef, useState, type InputHTMLAttributes } from 'react';

import { Icon } from './Icon';

/** Labelled password box with a show/hide button and its own error line. */
export const PasswordField = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement> & {
    id: string;
    label: string;
    error?: string;
    hint?: string;
  }
>(function PasswordField({ id, label, error, hint, ...input }, ref) {
  const [shown, setShown] = useState(false);
  return (
    <div>
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <div className="relative">
        <input
          {...input}
          ref={ref}
          id={id}
          type={shown ? 'text' : 'password'}
          className="input pr-12"
          aria-invalid={!!error}
          aria-describedby={`${id}-note`}
        />
        <button
          type="button"
          onClick={() => setShown((v) => !v)}
          aria-label={shown ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-md text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
        >
          <Icon name={shown ? 'eye-off' : 'eye'} size={18} />
        </button>
      </div>
      <p
        id={`${id}-note`}
        className={
          error
            ? 'mt-1.5 text-sm font-medium text-rose-700 dark:text-rose-400'
            : 'mt-1.5 text-sm text-stone-600 empty:hidden dark:text-stone-400'
        }
      >
        {error ?? hint}
      </p>
    </div>
  );
});
