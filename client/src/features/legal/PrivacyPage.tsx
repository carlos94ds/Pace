import { PRIVACY_VERSION, type LegalInfo } from '@pace/shared';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Logo } from '../../components/Logo';
import { api } from '../../lib/api';

interface Section {
  title: string;
  text?: string[];
  list?: string[];
}

/** The privacy policy. Public: people must be able to read it before they register. */
export function PrivacyPage() {
  const { t, i18n } = useTranslation('privacy');
  const legal = useQuery({
    queryKey: ['legal'],
    queryFn: () => api<LegalInfo>('/legal'),
    staleTime: Infinity,
  });
  const sections = t('sections', {
    returnObjects: true,
    controller: legal.data?.controller ?? '…',
    contact: legal.data?.contact ?? '…',
  }) as Section[];

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <Link to="/" className="mb-8 inline-block">
        <Logo />
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
      <p className="mt-2 text-sm text-muted">
        {t('updated', {
          date: new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'long' }).format(
            new Date(`${PRIVACY_VERSION}T12:00:00`),
          ),
        })}
      </p>
      <p className="mt-4">{t('intro')}</p>
      {sections.map((s) => (
        <section key={s.title} className="mt-8">
          <h2 className="text-lg font-semibold">{s.title}</h2>
          {s.text?.map((p) => (
            <p key={p} className="mt-2 text-sm leading-relaxed break-words">
              {p}
            </p>
          ))}
          {s.list && (
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed">
              {s.list.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}
