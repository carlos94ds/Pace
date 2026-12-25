import { MINIMUM_AGE } from '@pace/shared';
import { useId, type ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { FieldErrors } from '../../lib/forms';

export interface ConsentValues {
  ageAndPolicy: boolean;
  healthData: boolean;
}
export const NO_CONSENT: ConsentValues = { ageAndPolicy: false, healthData: false };

function Checkbox({
  checked,
  error,
  onChange,
  children,
}: {
  checked: boolean;
  error?: string;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div>
      <div className="flex items-start gap-3">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-help` : undefined}
          onChange={(e) => onChange(e.target.checked)}
          className="mt-0.5 size-4 shrink-0 accent-accent focus-visible:outline-2 focus-visible:outline-accent"
        />
        <label htmlFor={id} className="text-sm">
          {children}
        </label>
      </div>
      {error && (
        <p id={`${id}-help`} className="mt-1 text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** The two boxes someone ticks to use the app. Never ticked in advance (GDPR). */
export function ConsentFields({
  values,
  errors,
  onChange,
}: {
  values: ConsentValues;
  errors: FieldErrors;
  onChange: (values: ConsentValues) => void;
}) {
  const { t } = useTranslation();
  const required = t('consent.required');
  return (
    <div className="grid gap-3">
      <Checkbox
        checked={values.ageAndPolicy}
        error={errors['consent.ageAndPolicy'] && required}
        onChange={(ageAndPolicy) => onChange({ ...values, ageAndPolicy })}
      >
        <Trans
          i18nKey="consent.ageAndPolicy"
          values={{ age: MINIMUM_AGE }}
          components={{
            policy: (
              <Link
                to="/privacy"
                target="_blank"
                className="font-medium text-accent hover:underline"
              />
            ),
          }}
        />
      </Checkbox>
      <Checkbox
        checked={values.healthData}
        error={errors['consent.healthData'] && required}
        onChange={(healthData) => onChange({ ...values, healthData })}
      >
        {t('consent.healthData')}
      </Checkbox>
    </div>
  );
}
