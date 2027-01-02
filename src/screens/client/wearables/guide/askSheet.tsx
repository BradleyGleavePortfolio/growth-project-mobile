/** WATCH-GUIDE-M, step 2 of 2: this app's own question before the phone's, in the sheet Connected devices opens. */
import React, { useState } from 'react';
import { deviceSourceForPlatform } from '../../../../services/health/onDeviceSync';
import ConnectProviderSheet from '../ConnectProviderSheet';
import { useCoachWords, type Guide } from './useGuide';
import type { Watch } from './watches';

export function useAskSheet(g: Guide, watch: Watch): { shown: boolean; open: () => void; sheet: React.ReactElement } {
  const [shown, setShown] = useState(false);
  const { coachless, who } = useCoachWords();
  return {
    shown,
    open: () => setShown(true),
    sheet: (
      <ConnectProviderSheet
        provider={deviceSourceForPlatform()}
        visible={shown}
        // Closed on an answer that says "connected, but": the next page says what is there.
        onClose={() => { setShown(false); if (g.connected) g.result(watch.id); }}
        onConnected={() => g.result(watch.id)}
        coachless={coachless}
        guided={{ who }}
      />
    ),
  };
}
