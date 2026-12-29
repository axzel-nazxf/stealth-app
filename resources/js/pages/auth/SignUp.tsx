import { Form, Link } from '@inertiajs/react';
import { useState } from 'react';

import { Button } from '../../components/ui/button';
import {
  AuthHeading,
  AuthShell,
  FieldError,
  LegalFooter,
  PasswordField,
  SocialLogin,
  authLinkClass,
  fieldClass,
  labelClass,
} from './AuthShell';

type SignUpProps = {
  name: string;
};

export default function SignUp({ name }: SignUpProps) {
  const [showPassword, setShowPassword] = useState(false);

  return (
    <AuthShell
      name={name}
      title={`Sign up — ${name}`}
      authLink={{ href: '/login', label: 'Log in' }}
    >
      <AuthHeading title={`Sign up to ${name}`} />
      <SocialLogin />

      <Form
        action="/sign-up"
        method="post"
        resetOnError={['password', 'password_confirmation']}
        disableWhileProcessing
      >
        {({ processing, errors }) => {
          return (
            <div className="flex w-full flex-col">
              <label htmlFor="name" className={labelClass}>
                Full name
              </label>
              <input
                id="name"
                name="name"
                type="text"
                autoComplete="name"
                autoCapitalize="words"
                spellCheck={false}
                aria-invalid={Boolean(errors.name)}
                aria-describedby={errors.name ? 'name-error' : undefined}
                className={fieldClass(errors.name)}
              />{' '}
              <FieldError name="name" message={errors.name} />
              <label htmlFor="email" className={`${labelClass} mt-4`}>
                Email
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                autoCapitalize="off"
                spellCheck={false}
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? 'email-error' : undefined}
                className={fieldClass(errors.email)}
              />{' '}
              <FieldError name="email" message={errors.email} />
              <PasswordField
                id="password"
                name="password"
                label="Password"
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
                Confirm password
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
                Sign up
              </Button>
            </div>
          );
        }}
      </Form>

      <div className="mt-4 flex flex-col items-center gap-4">
        <div className="flex flex-col items-center gap-1.5">
          <p className="text-sm text-[#737373] dark:text-[#a1a1a1]">
            Already have an account?{' '}
            <Link href="/login" className={authLinkClass}>
              Log in
            </Link>
          </p>
        </div>

        <LegalFooter>
          This instance uses cookies to keep you signed in.
        </LegalFooter>
      </div>
    </AuthShell>
  );
}
