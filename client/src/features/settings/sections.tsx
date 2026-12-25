import {
  changeEmailSchema,
  changePasswordSchema,
  NOTIFICATION_KEYS,
  PASSWORD_MIN,
  PRIVACY_KEYS,
  updatePhoneSchema,
  type ContactsInfo,
  type Me,
  type UpdatePreferencesInput,
  type UpdatePrivacyInput,
  type Visibility,
} from '@pace/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { Alert } from '../../components/Alert';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { TextField } from '../../components/Field';
import { SegmentedControl } from '../../components/SegmentedControl';
import { Toggle } from '../../components/Toggle';
import { api } from '../../lib/api';
import {
  apiFieldErrors,
  fieldMessage,
  formMessage,
  validate,
  type FieldErrors,
} from '../../lib/forms';
import { DownloadDataButton } from '../legal/DownloadDataButton';
import { useCurrentUser, useLogout, useMeMutation } from '../auth/session';

export function usePreferences() {
  return useMeMutation((body: UpdatePreferencesInput) =>
    api<Me>('/me/preferences', { method: 'PATCH', body }),
  );
}

function SaveError({ error }: { error: unknown }) {
  const { t } = useTranslation();
  return error ? (
    <div className="mt-3">
      <Alert>{formMessage(t, error)}</Alert>
    </div>
  ) : null;
}

export function AccountSection() {
  const { t } = useTranslation();
  const me = useCurrentUser();
  const navigate = useNavigate();
  const logoutAll = useLogout(true);

  return (
    <Card title={t('settings.account.title')} description={t('settings.account.description')}>
      <div className="grid gap-8">
        <EmailForm key={me.email} currentEmail={me.email} />
        <PhoneForm key={me.phone ?? ''} currentPhone={me.phone} />
        <PasswordForm />
        <div className="flex flex-col items-start gap-2 border-t border-border pt-6">
          <h3 className="text-sm font-medium">{t('settings.account.sessions')}</h3>
          <p className="text-sm text-muted">{t('settings.account.sessionsHelp')}</p>
          <Button
            variant="secondary"
            disabled={logoutAll.isPending}
            onClick={() =>
              logoutAll.mutate(undefined, {
                onSuccess: () => navigate('/login', { replace: true }),
              })
            }
          >
            {t('settings.account.logoutAll')}
          </Button>
        </div>
      </div>
    </Card>
  );
}

function EmailForm({ currentEmail }: { currentEmail: string }) {
  const { t } = useTranslation();
  const [values, setValues] = useState({ email: currentEmail, password: '' });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [done, setDone] = useState(false);
  const save = useMeMutation((body: { email: string; password: string }) =>
    api<Me>('/me/email', { method: 'PUT', body }),
  );

  function submit(e: FormEvent) {
    e.preventDefault();
    const { data, errors } = validate(changeEmailSchema, values);
    setErrors(errors ?? {});
    setDone(false);
    if (!data) return;
    save.mutate(data, {
      onSuccess: () => setDone(true),
      onError: (err) => setErrors(apiFieldErrors(err)),
    });
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <h3 className="text-sm font-medium">{t('settings.account.email')}</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label={t('fields.email')}
          type="email"
          autoComplete="email"
          value={values.email}
          onChange={(e) => setValues({ ...values, email: e.target.value })}
          error={fieldMessage(t, 'email', errors.email)}
        />
        <TextField
          label={t('fields.currentPassword')}
          type="password"
          autoComplete="current-password"
          value={values.password}
          onChange={(e) => setValues({ ...values, password: e.target.value })}
          error={fieldMessage(t, 'password', errors.password)}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="submit"
          variant="secondary"
          disabled={save.isPending || values.email === currentEmail}
        >
          {t('settings.account.changeEmail')}
        </Button>
        {done && <span className="text-sm text-success">{t('common.saved')}</span>}
      </div>
      {save.error && !Object.keys(apiFieldErrors(save.error)).length && (
        <SaveError error={save.error} />
      )}
    </form>
  );
}

function PhoneForm({ currentPhone }: { currentPhone: string | null }) {
  const { t } = useTranslation();
  const [phone, setPhone] = useState(currentPhone ?? '');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [done, setDone] = useState(false);
  const save = useMeMutation((body: { phone: string | null }) =>
    api<Me>('/me/phone', { method: 'PUT', body }),
  );

  function submit(value: string) {
    const { data, errors } = validate(updatePhoneSchema, { phone: value });
    setErrors(errors ?? {});
    setDone(false);
    if (!data) return;
    save.mutate(data, {
      onSuccess: () => setDone(true),
      onError: (err) => setErrors(apiFieldErrors(err)),
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(phone);
      }}
      noValidate
      className="grid gap-4 border-t border-border pt-6"
    >
      <div>
        <h3 className="text-sm font-medium">{t('settings.account.phone')}</h3>
        <p className="mt-0.5 text-sm text-muted">{t('settings.account.phoneHelp')}</p>
      </div>
      <div className="sm:max-w-xs">
        <TextField
          label={t('fields.phone')}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          error={fieldMessage(t, 'phone', errors.phone)}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="submit"
          variant="secondary"
          disabled={save.isPending || phone.trim() === (currentPhone ?? '')}
        >
          {t('settings.account.savePhone')}
        </Button>
        {currentPhone && (
          <Button
            variant="ghost"
            disabled={save.isPending}
            onClick={() => {
              setPhone('');
              submit('');
            }}
          >
            {t('settings.account.removePhone')}
          </Button>
        )}
        {done && <span className="text-sm text-success">{t('common.saved')}</span>}
      </div>
      {save.error && !Object.keys(apiFieldErrors(save.error)).length && (
        <SaveError error={save.error} />
      )}
    </form>
  );
}

function PasswordForm() {
  const { t } = useTranslation();
  const [values, setValues] = useState({ currentPassword: '', newPassword: '' });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [done, setDone] = useState(false);
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const { data, errors } = validate(changePasswordSchema, values);
    setErrors(errors ?? {});
    setDone(false);
    setError(undefined);
    if (!data) return;
    setBusy(true);
    try {
      await api('/me/password', { method: 'PUT', body: data });
      setValues({ currentPassword: '', newPassword: '' });
      setDone(true);
    } catch (err) {
      const fields = apiFieldErrors(err);
      if (Object.keys(fields).length) setErrors(fields);
      else setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 border-t border-border pt-6">
      <h3 className="text-sm font-medium">{t('settings.account.password')}</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label={t('fields.currentPassword')}
          type="password"
          autoComplete="current-password"
          value={values.currentPassword}
          onChange={(e) => setValues({ ...values, currentPassword: e.target.value })}
          error={fieldMessage(t, 'currentPassword', errors.currentPassword)}
        />
        <TextField
          label={t('fields.newPassword')}
          type="password"
          autoComplete="new-password"
          value={values.newPassword}
          onChange={(e) => setValues({ ...values, newPassword: e.target.value })}
          hint={t('fields.passwordHint', { min: PASSWORD_MIN })}
          error={fieldMessage(t, 'password', errors.newPassword)}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="secondary" disabled={busy}>
          {t('settings.account.changePassword')}
        </Button>
        {done && (
          <span className="text-sm text-success">{t('settings.account.passwordChanged')}</span>
        )}
      </div>
      <SaveError error={error} />
    </form>
  );
}

export function PrivacySection() {
  const { t } = useTranslation();
  const me = useCurrentUser();
  const save = useMeMutation((body: UpdatePrivacyInput) =>
    api<Me>('/me/privacy', { method: 'PATCH', body }),
  );
  const options = [
    { value: 'private', label: t('settings.privacy.private') },
    { value: 'friends', label: t('settings.privacy.friends') },
  ] as const;

  return (
    <Card title={t('settings.privacy.title')} description={t('settings.privacy.description')}>
      <Toggle
        label={t('settings.privacy.discoverable')}
        description={t('settings.privacy.discoverableHelp')}
        checked={me.privacy.discoverable}
        disabled={save.isPending}
        onChange={(discoverable) => save.mutate({ discoverable })}
      />
      <Toggle
        label={t('settings.privacy.findableByPhone')}
        description={t('settings.privacy.findableByPhoneHelp')}
        checked={me.privacy.findableByPhone}
        disabled={save.isPending}
        onChange={(findableByPhone) => save.mutate({ findableByPhone })}
      />
      <SavedContacts />
      <div className="divide-y divide-border border-t border-border">
        {PRIVACY_KEYS.map((key) => (
          <div
            key={key}
            className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div>
              <p className="text-sm font-medium">{t(`settings.privacy.items.${key}.label`)}</p>
              <p className="mt-0.5 text-sm text-muted">{t(`settings.privacy.items.${key}.help`)}</p>
            </div>
            <SegmentedControl
              label={t(`settings.privacy.items.${key}.label`)}
              value={me.privacy[key]}
              options={options}
              onChange={(value: Visibility) => save.mutate({ [key]: value })}
            />
          </div>
        ))}
      </div>
      <p className="mt-2 text-sm text-muted">{t('settings.privacy.neverShared')}</p>
      <div className="mt-4 grid justify-items-start gap-3 border-t border-border pt-4">
        <p className="text-sm text-muted">{t('settings.privacy.exportHelp')}</p>
        <DownloadDataButton />
        <p className="text-sm text-muted">{t('consent.withdraw')}</p>
      </div>
      <SaveError error={save.error} />
    </Card>
  );
}

/** How many address-book numbers are remembered for suggestions, with a way to forget them. */
function SavedContacts() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const info = useQuery({
    queryKey: ['social', 'contacts'],
    queryFn: () => api<ContactsInfo>('/friends/contacts'),
  });
  const forget = useMutation({
    mutationFn: () => api('/friends/contacts', { method: 'DELETE' }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['social'] }),
  });
  const saved = info.data?.saved ?? 0;
  return (
    <div className="flex flex-col gap-3 border-t border-border py-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="text-sm font-medium">{t('settings.privacy.contacts')}</p>
        <p className="mt-0.5 text-sm text-muted">
          {saved > 0
            ? t('settings.privacy.contactsSaved', { count: saved })
            : t('settings.privacy.contactsNone')}
        </p>
      </div>
      {saved > 0 && (
        <Button variant="secondary" disabled={forget.isPending} onClick={() => forget.mutate()}>
          {t('settings.privacy.contactsForget')}
        </Button>
      )}
      <SaveError error={forget.error} />
    </div>
  );
}

export function NotificationsSection() {
  const { t } = useTranslation();
  const me = useCurrentUser();
  const save = usePreferences();
  return (
    <Card
      title={t('settings.notifications.title')}
      description={t('settings.notifications.description')}
    >
      <div className="divide-y divide-border">
        {NOTIFICATION_KEYS.map((key) => (
          <Toggle
            key={key}
            label={t(`settings.notifications.items.${key}`)}
            checked={me.preferences.notifications[key]}
            disabled={save.isPending}
            onChange={(on) => save.mutate({ notifications: { [key]: on } })}
          />
        ))}
      </div>
      <SaveError error={save.error} />
    </Card>
  );
}

export function DeleteAccountSection({ onDelete }: { onDelete: () => void }) {
  const { t } = useTranslation();
  return (
    <Card
      title={t('settings.delete.title')}
      description={t('settings.delete.description')}
      className="border-danger/40"
    >
      <Button variant="secondary" className="text-danger" onClick={onDelete}>
        {t('settings.delete.button')}
      </Button>
    </Card>
  );
}
