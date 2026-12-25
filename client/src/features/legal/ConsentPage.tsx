import { consentSchema, type Me } from '@pace/shared';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '../../components/Alert';
import { Button } from '../../components/Button';
import { Logo } from '../../components/Logo';
import { api } from '../../lib/api';
import { formMessage, validate, type FieldErrors } from '../../lib/forms';
import { AuthHeading } from '../auth/AuthLayout';
import { useLogout, useMeMutation } from '../auth/session';
import { DeleteAccountDialog } from '../settings/DeleteAccountDialog';
import { ConsentFields, NO_CONSENT } from './ConsentFields';
import { DownloadDataButton } from './DownloadDataButton';

/** Shown instead of the app until the user agrees to the current privacy policy. */
export function ConsentPage() {
  const { t } = useTranslation();
  const [values, setValues] = useState(NO_CONSENT);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [deleting, setDeleting] = useState(false);
  const logout = useLogout();
  const agree = useMeMutation(() =>
    api<Me>('/me/consent', { method: 'POST', body: { ...values } }),
  );

  function submit(e: FormEvent) {
    e.preventDefault();
    const { errors } = validate(consentSchema, values);
    setErrors(
      Object.fromEntries(Object.entries(errors ?? {}).map(([k, v]) => [`consent.${k}`, v])),
    );
    if (!errors) agree.mutate(undefined);
  }

  return (
    <div className="flex min-h-dvh flex-col items-center px-4 py-10 sm:justify-center">
      <Logo className="mb-8" />
      <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 sm:p-8">
        <AuthHeading title={t('consent.title')} subtitle={t('consent.subtitle')} />
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          {agree.error && <Alert>{formMessage(t, agree.error)}</Alert>}
          <ConsentFields values={values} errors={errors} onChange={setValues} />
          <Button type="submit" disabled={agree.isPending} className="h-10">
            {t('consent.submit')}
          </Button>
        </form>
        <div className="mt-6 grid gap-3 border-t border-border pt-5">
          <p className="text-sm text-muted">{t('consent.decline')}</p>
          <div className="flex flex-wrap gap-2">
            <DownloadDataButton />
            <Button variant="ghost" onClick={() => setDeleting(true)}>
              {t('settings.delete.button')}
            </Button>
            <Button variant="ghost" onClick={() => logout.mutate()}>
              {t('nav.logout')}
            </Button>
          </div>
        </div>
      </div>
      <DeleteAccountDialog open={deleting} onClose={() => setDeleting(false)} />
    </div>
  );
}
