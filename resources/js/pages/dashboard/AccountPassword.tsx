import { Form } from '@inertiajs/react';
import { KeyRound } from 'lucide-react';
import { useState } from 'react';
import { Modal } from './Modal';

const fields = [
  ['current_password', 'Current password'],
  ['password', 'New password'],
  ['password_confirmation', 'Confirm new password'],
] as const;

export function AccountPassword() {
  const [open, setOpen] = useState(false);
  const [changed, setChanged] = useState(false);
  return (
    <section className="sd-panel">
      <div className="sd-fact">
        <div>
          <h2>
            <KeyRound aria-hidden="true" />
            Account security
          </h2>
          {changed ? (
            <p role="status">
              Password changed. Other devices have been signed out.
            </p>
          ) : (
            <p>Changing your password signs you out on other devices.</p>
          )}
        </div>
        <button
          className="sd-border"
          onClick={() => {
            setChanged(false);
            setOpen(true);
          }}
        >
          Change password
        </button>
      </div>
      {open && (
        <Modal title="Change password" close={() => setOpen(false)}>
          <Form
            method="patch"
            action="/account/password"
            resetOnError
            resetOnSuccess
            disableWhileProcessing
            onSuccess={() => {
              setOpen(false);
              setChanged(true);
            }}
          >
            {({ errors, processing }) => (
              <>
                <p>Choose a new password with at least 8 characters.</p>
                {fields.map(([name, label]) => (
                  <div key={name}>
                    <label htmlFor={name}>{label}</label>
                    <input
                      type="password"
                      name={name}
                      id={name}
                      required
                      minLength={name === 'current_password' ? undefined : 8}
                      autoComplete={
                        name === 'current_password'
                          ? 'current-password'
                          : 'new-password'
                      }
                      data-initial-focus={
                        name === 'current_password' || undefined
                      }
                      aria-invalid={Boolean(errors[name])}
                      aria-describedby={
                        errors[name] ? name + '-error' : undefined
                      }
                    />
                    {errors[name] && (
                      <p id={name + '-error'} role="alert">
                        {errors[name]}
                      </p>
                    )}
                  </div>
                ))}
                <button
                  className="sd-primary"
                  type="submit"
                  disabled={processing}
                >
                  {processing ? 'Saving…' : 'Save password'}
                </button>
              </>
            )}
          </Form>
        </Modal>
      )}
    </section>
  );
}
