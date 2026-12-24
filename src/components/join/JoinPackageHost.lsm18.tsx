// LS: m18 host: a page that stands is not changed
/**
 * JoinPackageHost (B-PACKAGE-135) — presents JoinPackageScreen whenever an
 * accept point hands over a join (lib/joinPackage). Mounted once beside the
 * client tabs, so it works from Home, Messages, Settings and right after
 * sign-up (a join handed over before the tabs mount opens on first mount).
 * It opens at once: the coach-code sheet hands over once it has gone.
 */
import React, { useEffect, useState } from 'react';
import { Modal } from 'react-native';
import { subscribeJoin, takePresentedJoin, type PresentedJoin } from '../../lib/joinPackage';
import JoinPackageScreen from '../../screens/join/JoinPackageScreen';
import { useRomanJoinOfferHold } from '../../lib/romanJoinOffer';
import { AskAgain } from '../../hooks/useNextWindow';

export default function JoinPackageHost() {
  const [open, setOpen] = useState<PresentedJoin | null>(null);
  const [asks, setAsks] = useState(0);
  // Owner 62y2: the Roman and AI offer waits until the package sheet closes.
  useRomanJoinOfferHold(open !== null);

  useEffect(() => {
    const sync = () => {
      const shown = takePresentedJoin();
      if (shown) setTimeout(() => setOpen(shown), 400);
    };
    sync();
    return subscribeJoin(sync);
  }, []);

  const page = (
    <Modal
      key={asks}
      visible={open !== null}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={() => setOpen(null)}
    >
      {open ? (
        <JoinPackageScreen join={open.join} resumed={open.resumed} onClose={() => setOpen(null)} />
      ) : null}
    </Modal>
  );
  // An iPhone refuses the page while some other window stands or leaves: the next touch asks for it again.
  return <><AskAgain asked={open !== null} again={() => setAsks((n) => n + 1)} />{page}</>;
}
