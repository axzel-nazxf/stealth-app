import { Form } from '@inertiajs/react';
import { useState } from 'react';

import { Button } from '../../components/ui/button';
import {
  AuthHeading,
  AuthShell,
  FieldError,
  PasswordField,
  fieldClass,
  labelClass,
} from './AuthShell';

type ResetPasswordProps = {
  name: string;
  token: string;
  email: string;
};

export default function ResetPassword({
  name,
  token,
  email,
}: ResetPasswordProps) {
  const [showPassword, setShowPassword] = useState(false);

  return (
    <AuthShell name={name} title={`Reset your password — ${name}`}>
      <AuthHeading
        title="Reset your password"
        description="Enter a new password for your account."
      />

      <Form
        action="/reset-password"
        method="post"
        resetOnError={['password', 'password_confirmation']}
        disableWhileProcessing
      >
        {({ processing, errors }) => (
          <div className="flex w-full flex-col">
            <input type="hidden" name="token" value={token} readOnly />
            <FieldError name="token" message={errors.token} />
            <label htmlFor="email" className={labelClass}>
              Email
            </label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="username"
              readOnly
              defaultValue={email}
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? 'email-error' : undefined}
              className={fieldClass(errors.email)}
            />{' '}
            <FieldError name="email" message={errors.email} />
            <PasswordField
              id="password"
              name="password"
              label="New password"
              autoComplete="new-password"
              error={errors.password}
              visible={showPassword}
              onToggle={() => setShowPassword((value) => !value)}
            />{' '}
            <FieldError name="password" message={errors.password} />
            <label
              htmlFor="password_confirmation"
              className={`${labelClass} mt-4`}
            >
              Confirm new password
            </label>
            <input
              id="password_confirmation"
              name="password_confirmation"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              autoCorrect="off"
              spellCheck={false}
              aria-invalid={Boolean(errors.password_confirmation)}
              aria-describedby={
                errors.password_confirmation
                  ? 'password_confirmation-error'
                  : undefined
              }
              className={fieldClass(errors.password_confirmation)}
            />{' '}
            <FieldError
              name="password_confirmation"
              message={errors.password_confirmation}
            />
            <Button
              type="submit"
              disabled={processing}
              variant="gradient"
              size="authSubmit"
              className="mt-4"
            >
              Reset password
            </Button>
          </div>
        )}
      </Form>
    </AuthShell>
  );
}
