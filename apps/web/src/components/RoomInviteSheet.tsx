import { useEffect, useRef, useState } from 'react';
import { roomLink } from '../store/online.ts';
import { useT } from '../i18n/index.ts';
import { Sheet } from './Sheet.tsx';
import { QrCode } from './QrCode.tsx';
import { LinkIcon } from './BrassIcons.tsx';

export function RoomInviteSheet({
  open,
  code,
  inviteKey,
  onClose,
}: {
  open: boolean;
  code: string;
  inviteKey?: string | undefined;
  onClose: () => void;
}) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  const link = roomLink(code, inviteKey);
  const message = t('online.shareMessage', { url: link, code });

  const share = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Hexxen', text: message });
        return;
      }
    } catch {
      return;
    }
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        setCopied(false);
      }, 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('online.inviteQr')}
      titleId="room-invite-title"
      footer={
        <button type="button" className="btn primary block" onClick={onClose}>
          {t('common.close')}
        </button>
      }
    >
      <section className="well lobby-code">
        <figure className="qr-figure">
          <QrCode text={link} label={t('online.scan')} />
          <figcaption aria-hidden="true">{t('online.scan')}</figcaption>
        </figure>
        <div className="stack" style={{ alignItems: 'center' }}>
          <span className="kicker">{t('online.codeLabel')}</span>
          <strong className="room-code" aria-label={code.split('').join(' ')}>
            {code}
          </strong>
          <button type="button" className="btn small" onClick={() => void share()}>
            <LinkIcon size={16} />
            {copied ? t('online.copied') : t('online.share')}
          </button>
        </div>
      </section>
    </Sheet>
  );
}
