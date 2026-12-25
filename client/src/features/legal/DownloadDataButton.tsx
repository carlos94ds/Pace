import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Alert } from '../../components/Alert';
import { Button } from '../../components/Button';
import { api } from '../../lib/api';
import { formMessage } from '../../lib/forms';

/** Saves everything stored about the user as one JSON file. */
export function DownloadDataButton() {
  const { t } = useTranslation();
  const download = useMutation({
    mutationFn: async () => {
      const data = await api<unknown>('/me/export');
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = 'grindlog-data.json';
      link.click();
      URL.revokeObjectURL(url);
    },
  });
  return (
    <>
      <Button variant="secondary" disabled={download.isPending} onClick={() => download.mutate()}>
        {t('settings.privacy.export')}
      </Button>
      {download.error && <Alert>{formMessage(t, download.error)}</Alert>}
    </>
  );
}
