import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';

import { api, apiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { newPasswordSchema } from '../lib/password';

import { PasswordField } from './PasswordField';
import { useToast } from './toast';
import { Modal } from './ui';

const schema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password'),
    newPassword: newPasswordSchema,
    confirm: z.string(),
  })
  .refine((d) => d.newPassword === d.confirm, {
    message: 'The two passwords do not match',
    path: ['confirm'],
  });
type FormValues = z.infer<typeof schema>;

export function ChangePasswordModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const navigate = useNavigate();
  const { logout } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  useEffect(() => {
    if (open) {
      reset();
      setError(null);
    }
  }, [open, reset]);

  const onSubmit = async ({ currentPassword, newPassword }: FormValues) => {
    setError(null);
    try {
      await api.post('/auth/change-password', { currentPassword, newPassword });
      // The API signs out every device, this one included.
      await logout();
      navigate('/login');
      toast('success', 'Password changed. Sign in with the new one.');
    } catch (err) {
      setError(apiError(err));
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Change password">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {error && (
          <p
            role="alert"
            className="rounded-md border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300"
          >
            {error}
          </p>
        )}
        <PasswordField
          id="current-password"
          label="Current password"
          autoComplete="current-password"
          error={errors.currentPassword?.message}
          {...register('currentPassword')}
        />
        <PasswordField
          id="new-password"
          label="New password"
          autoComplete="new-password"
          hint="At least 8 characters, with a letter and a number."
          error={errors.newPassword?.message}
          {...register('newPassword')}
        />
        <PasswordField
          id="confirm-password"
          label="New password again"
          autoComplete="new-password"
          error={errors.confirm?.message}
          {...register('confirm')}
        />
        <p className="text-sm text-stone-600 dark:text-stone-400">
          You will be signed out on every device and asked to sign in again.
        </p>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-primary" disabled={isSubmitting}>
            {isSubmitting ? 'Changing…' : 'Change password'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
