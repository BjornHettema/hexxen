import { useEffect, useState } from 'react';
import { useT } from '../i18n/index.ts';
import { useApp } from '../store/app.ts';
import { useData } from '../store/data.ts';
import { useOnline, type SeatNotice } from '../store/online.ts';
import { nearActionLimit } from '../store/onlineSync.ts';
import { CloseIcon } from './BrassIcons.tsx';
import { ConfirmSheet } from './ConfirmSheet.tsx';

function useReached(at: number | null): boolean {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (at === null) return;
    setNow(Date.now());
    const wait = at - Date.now();
    if (wait <= 0) return;
    const timer = setTimeout(() => setNow(Date.now()), wait + 50);
    return () => clearTimeout(timer);
  }, [at]);
  return at !== null && now >= at;
}

function SeatClaimNotice({ notice }: { notice: SeatNotice }) {
  const t = useT();
  const dismiss = useOnline((s) => s.dismissSeatNotice);
  const undo = useOnline((s) => s.undoSeatClaim);
  const { seatId, name, previousName } = notice;

  return (
    <div className="room-notice">
      <p>
        {name === previousName
          ? t('online.seatClaimedSame', { name })
          : t('online.seatClaimed', { name, seat: previousName })}
      </p>
      <div className="room-notice-actions">
        <button type="button" className="btn small danger" onClick={() => undo(seatId)}>
          {t('online.seatUndo')}
        </button>
        <button type="button" className="icon-btn" aria-label={t('common.close')} onClick={() => dismiss(seatId)}>
          <CloseIcon size={16} />
        </button>
      </div>
    </div>
  );
}

export function RoomNotices() {
  const t = useT();
  const go = useApp((s) => s.go);
  const setDraftPlayers = useApp((s) => s.setDraftPlayers);
  const { snapshot, clientId, joined, status, hostClaimAt, seatNotices, limitHit, claimHost, send, leave } = useOnline();
  const [asking, setAsking] = useState(false);
  const [renewing, setRenewing] = useState(false);
  const claimable = useReached(hostClaimAt);

  const isHost = !!clientId && snapshot?.hostId === clientId;
  const isMember = !!clientId && !!snapshot?.players.some((p) => !p.left && !p.guest && p.ownerId === clientId);
  const ended = snapshot?.phase === 'ended';
  const live = joined && status === 'open' && !ended;
  const canTakeOver = live && !isHost && isMember && claimable;
  const full = live && isHost && nearActionLimit(snapshot, limitHit);

  useEffect(() => {
    if (!renewing || !ended || !snapshot) return;
    const known = new Set(useData.getState().profiles.map((p) => p.id));
    setDraftPlayers(snapshot.players.filter((p) => !p.left && p.ownerId === clientId && known.has(p.id)).map((p) => p.id));
    leave();
    go('play');
  }, [renewing, ended, snapshot, clientId, setDraftPlayers, leave, go]);

  const hostName = snapshot?.players.find((p) => !p.guest && p.ownerId === snapshot.hostId)?.name;
  const claim = live && isHost ? seatNotices[0] : undefined;

  return (
    <>
      <div className="room-notices" role="region" aria-live="polite" aria-label={t('online.notices')}>
        {canTakeOver && (
            <div className="room-notice">
              <p>{hostName ? t('online.hostGone', { name: hostName }) : t('online.hostGoneUnnamed')}</p>
              <div className="room-notice-actions">
                <button type="button" className="btn small primary" onClick={claimHost}>
                  {t('online.claimHost')}
                </button>
              </div>
            </div>
          )}
        {full && (
            <div className="room-notice">
              <p>{limitHit ? t('online.roomFullNow') : t('online.roomFullSoon')}</p>
              <div className="room-notice-actions">
                <button type="button" className="btn small primary" onClick={() => setAsking(true)}>
                  {t('online.freshRoom')}
                </button>
              </div>
            </div>
          )}
        {claim && <SeatClaimNotice key={claim.seatId} notice={claim} />}
      </div>
      <ConfirmSheet
        open={asking}
        tone="primary"
        title={t('online.freshRoomTitle')}
        body={t('online.freshRoomBody')}
        confirmLabel={t('online.freshRoom')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          setAsking(false);
          setRenewing(true);
          send({ t: 'end' });
        }}
        onCancel={() => setAsking(false)}
      />
    </>
  );
}
