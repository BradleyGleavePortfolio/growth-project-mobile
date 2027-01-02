/**
 * WATCH-GUIDE-M: the watches the guide knows, and what each maker's own help page said on January 1, 2027 about the way
 * from its app to Apple Health or Health Connect. Only what stands there is a step here; where the way was not to be read
 * (`look`), the page says what to look for, and where the maker does not say that it shares at all, `sure` is false and the
 * page says so. Words between ** are printed in bold. The store pages were checked on January 2, 2027.
 */
export type Phone = 'ios' | 'android';
export type WatchId = 'apple' | 'galaxy' | 'garmin' | 'fitbit' | 'pixel' | 'oura' | 'whoop' | 'polar' | 'amazfit' | 'other' | 'phone';
export type WatchShape = 'square' | 'round' | 'slim' | 'ring' | 'band' | 'other' | 'phone';

export interface Way {
  /** The maker's own steps, or 'look' where its page did not show them. */
  steps: readonly string[] | 'look';
  /** Under the title: what has to be known before the first step. */
  first?: string;
  /** The maker says that its app shares with this phone's store. */
  sure?: false;
  /** The maker says that new nights come over when its app is opened. */
  whenOpened?: true;
  /** What the maker does not send. */
  heart?: string;
  /** The maker needs this Android version. */
  androidFrom?: { api: number; name: string };
}

export interface Watch {
  id: WatchId;
  name: string;
  shape: WatchShape;
  /** What the person wears. */
  wears: 'watch' | 'ring' | 'band';
  /** The maker's app; none for a watch we do not know and for the phone alone. */
  app?: string;
  /** Google Play's and the App Store's own id of that app. */
  play?: string;
  appStore?: string;
  ios?: Way;
  android?: Way;
}

const GOOGLE_HEALTH = { app: 'Google Health', play: 'com.fitbit.FitbitMobile', appStore: '462638897' } as const;
const GOOGLE_ANDROID: Way = {
  first: 'Google Health is the old Fitbit app.',
  steps: [
    'Tap **Connections**, then **Partner apps**.',
    'Tap **Sync your favorite health apps**, then **Set up**.',
    'Tap **Accept**. Choose sleep, heart rate and steps.',
    'Tap **Continue**, then **Allow**.',
  ],
};

const WATCHES: readonly Watch[] = [
  { id: 'apple', name: 'Apple Watch', shape: 'square', wears: 'watch', app: 'Apple Health', appStore: '1242545199', ios: { steps: [] } },
  {
    id: 'galaxy', name: 'Samsung Galaxy Watch', shape: 'round', wears: 'watch', app: 'Samsung Health', play: 'com.sec.android.app.shealth',
    android: {
      whenOpened: true,
      steps: [
        'Tap the three dots at the top right, then **Settings**.',
        'Tap **Health Connect**, then **App permissions**.',
        'Tap **Samsung Health**. Turn on steps, heart rate, sleep and exercise.',
      ],
    },
  },
  {
    id: 'garmin', name: 'Garmin', shape: 'round', wears: 'watch', app: 'Garmin Connect', play: 'com.garmin.android.apps.connectmobile', appStore: '583446403',
    ios: {
      whenOpened: true,
      steps: [
        'Tap **More**, then **Settings**.',
        'Tap **Connect Apps**, then **Apple Health**.',
        'Tap **Connect with Apple Health**. Turn everything on, then tap **Allow**.',
      ],
    },
    android: { steps: 'look', androidFrom: { api: 34, name: 'Android 14' } },
  },
  {
    id: 'fitbit', name: 'Fitbit', shape: 'slim', wears: 'watch', ...GOOGLE_HEALTH,
    ios: {
      first: 'Google Health is the old Fitbit app. You need version 5.05 or later.',
      steps: ['Tap **Connections**, then **Apps and services**.', 'Tap **Apple Health** and do what it asks.'],
    },
    android: GOOGLE_ANDROID,
  },
  { id: 'pixel', name: 'Google Pixel Watch', shape: 'round', wears: 'watch', ...GOOGLE_HEALTH, android: GOOGLE_ANDROID },
  {
    id: 'oura', name: 'Oura ring', shape: 'ring', wears: 'ring', app: 'Oura', play: 'com.ouraring.oura', appStore: '1043837948',
    ios: { steps: ['Open the menu, then tap **Settings**.', 'Tap **Apple Health**, then **Connect to Health**.'] },
    android: { steps: ['Open the menu, then tap **Settings**.', 'Tap **Health Connect**.', 'Turn on sleep, heart rate and steps.'] },
  },
  {
    id: 'whoop', name: 'WHOOP band', shape: 'band', wears: 'band', app: 'WHOOP', play: 'com.whoop.android', appStore: '933944389',
    ios: { steps: ['Tap **More**, then **App Settings**.', 'Tap **Integrations**, then **Apple Health**.', 'Tap **Connect**, then **Allow**.'] },
    android: { steps: ['Tap **More**, then **Account & Settings**.', 'Tap **Integrations**, then **Health Connect**.', 'Tap **Set Up**.'] },
  },
  {
    id: 'polar', name: 'Polar', shape: 'round', wears: 'watch', app: 'Polar Flow', play: 'fi.polar.polarflow', appStore: '717172678',
    ios: {
      heart: 'Only from workouts',
      steps: ['Tap **More**, then **General settings**.', 'Tap **Apple Health**, then **Turn All Categories On**.', 'Tap **Allow**.'],
    },
    android: { steps: ['Tap **General settings**, then **Health Connect**.', 'Tap **Allow**.'] },
  },
  {
    id: 'amazfit', name: 'Amazfit', shape: 'round', wears: 'watch', app: 'Zepp', play: 'com.huami.watch.hmwatchmanager', appStore: '1127269366',
    ios: { steps: 'look' },
    android: { steps: 'look', sure: false },
  },
  { id: 'other', name: 'Another one', shape: 'other', wears: 'watch', ios: { steps: 'look' }, android: { steps: 'look' } },
  { id: 'phone', name: 'No watch, only my phone', shape: 'phone', wears: 'watch', ios: { steps: [] }, android: { steps: [] } },
];

/** The question's rows: only what works with this phone. */
export const watchesFor = (phone: Phone): Watch[] => WATCHES.filter((w) => w[phone]);
export const watchOf = (id: unknown): Watch | undefined => WATCHES.find((w) => w.id === id);

/** Apple Health or Health Connect, as the phone calls it. */
export const storeName = (phone: Phone): string => (phone === 'ios' ? 'Apple Health' : 'Health Connect');
/** The maker's app in a sentence. */
export const appName = (watch: Watch): string => watch.app ?? `your ${watch.wears}’s own app`;
/** Its maker needs a newer Android than this phone has. */
export const phoneTooOld = (watch: Watch, phone: Phone, api: unknown): boolean =>
  phone === 'android' && Number(api) < (watch.android?.androidFrom?.api ?? 0);
