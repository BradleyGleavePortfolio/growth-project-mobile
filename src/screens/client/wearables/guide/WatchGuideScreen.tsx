/**
 * WATCH-GUIDE-M (owner #CABO-E86, the way ONE of the drawing): "Which watch do you wear?", then one thing and one green
 * button on each page: the switch in the maker's app, this app's own question (ConnectProviderSheet), what comes and when,
 * and the first numbers. Home's Connect opens it. "I did this" is the client's word: neither phone tells an app what was
 * switched on, so no page says that it knows. What each maker says stands in watches.ts.
 */
import React, { useEffect, useRef, useState } from 'react';
import { AppState, Platform, Text, View } from 'react-native';
import { useRoute, type RouteProp } from '@react-navigation/native';
import { PrimaryButton } from '../../../../ui';
import { QuietError, QuietLoading, loadFailureMessage } from '../../../../ui/states/QuietStates';
import { formatCount } from '../../../../components/home/rings/homeRings';
import { useAskSheet } from './askSheet';
import { BigNumber, Fact, GuidePage, GuideRow, LinkWords, listTop, NumberedSteps, NumberRow, OutlineButton, Words } from './guideParts';
import { openMakerApp, openPhoneSettings } from './openMaker';
import { useCoachWords, useGuide, useGuideNumbers, useLookAgain, type Guide, type GuideParams } from './useGuide';
import { appName, phoneTooOld, watchesFor, watchOf, type Watch } from './watches';

type PageProps = { g: Guide; watch: Watch };

export default function WatchGuideScreen() {
  const params = useRoute<RouteProp<{ WatchGuide: GuideParams | undefined }, 'WatchGuide'>>().params;
  const g = useGuide();
  if (!params?.page && g.guide === undefined) return <GuidePage testID="watch-guide" title="Which watch do you wear?" onBack={g.back} />;
  const resumed = !params?.page && g.guide?.at === 'sharing';
  const watch = watchOf(params?.watch ?? (resumed ? g.guide?.watch : undefined));
  if (!watch || params?.page === 'question') return <Question g={g} />;
  switch (params?.page) {
    case 'none': return <CannotRead g={g} watch={watch} />;
    case 'result': return <Result g={g} watch={watch} />;
    case 'help': return <LastNightMissing g={g} watch={watch} />;
    default: return <TurnOn g={g} watch={watch} another={params?.page === 'another'} resumed={resumed} />;
  }
}

function Question({ g }: { g: Guide }) {
  return (
    <GuidePage testID="watch-guide" title="Which watch do you wear?" lead="A ring or a band counts too." onBack={g.back}>
      <View style={listTop}>
        {watchesFor(g.phone).map((w) => (
          <GuideRow key={w.id} label={w.name} shape={w.shape}
            onPress={() => g.push({ page: w.id === 'phone' || phoneTooOld(w, g.phone, Platform.Version) ? 'none' : 'steps', watch: w.id })} />
        ))}
      </View>
      <Words>Not sure? The name is often on the back.</Words>
    </GuidePage>
  );
}

/** Step 1 of 2: the switch in the maker's app, and the same page when she comes back from there. */
function TurnOn({ g, watch, another, resumed }: PageProps & { another: boolean; resumed: boolean }) {
  const way = watch[g.phone];
  const app = appName(watch);
  const unknown = watch.id === 'other';
  const apple = watch.id === 'apple';
  // "It looks different on my phone": Samsung names a second way; for the others the page says what to look for.
  const settings = another && watch.id === 'galaxy';
  const look = !settings && (another || way?.steps === 'look');
  const [back, setBack] = useState(resumed);
  const [failed, setFailed] = useState(false);
  const away = useRef(false);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active' && away.current) setBack(true); });
    return () => sub.remove();
  }, []);
  const ask = useAskSheet(g, watch);
  const open = async () => {
    setFailed(false);
    g.sent(watch.id);
    away.current = true;
    if (await (settings ? openPhoneSettings() : openMakerApp(watch))) return;
    away.current = false;
    setFailed(true);
    setBack(true); // she opens it herself: the page asks as if she came back from there
  };
  const yes = () => (g.connected ? g.result(watch.id) : ask.open());
  const onBack = resumed ? g.question : g.back;

  // The sheet stands beside the page, not in it: the page under it changes while it is open.
  const withSheet = (page: React.ReactElement) => <>{page}{ask.sheet}</>;
  if (apple) {
    return withSheet(
      <GuidePage testID="watch-guide" kicker="Apple Watch" title="Nothing to set up on your watch" onBack={onBack}
        lead="Your watch already puts its numbers into Apple Health, an app on your iPhone. This app only needs your yes to read them there."
        foot={<PrimaryButton label="Connect Apple Health" onPress={yes} />}>
        <NumberedSteps steps={[{ words: 'Tap the green button. You see what this app reads, and who sees it.' }, { words: 'Then your iPhone shows a list. Tap **Turn On All**, then **Allow**.' }]} />
        <Words>Your last 30 days then come in by themselves. This can take a minute.</Words>
      </GuidePage>,
    );
  }
  if (ask.shown && !unknown) return withSheet(<GuidePage testID="watch-guide" kicker="Step 2 of 2" title={`${app} is done`} onBack={onBack} />);

  const steps = settings
    ? [`Open your phone’s **Settings** and search for **${g.store}**.`, `Tap **App permissions**, then **${app}**. Turn on steps, heart rate, sleep and exercise.`, `Open **${app}** once. Then come back here.`]
    : look || !Array.isArray(way?.steps)
      ? [unknown ? 'Open that app and go to its settings.' : `Open **${app}** and go to its settings.`, `Look for **${g.store}**, or a page called **Connected apps**.`, `Turn on ${g.store} for sleep, heart rate and steps.`]
      : way.steps;
  const title = back && !unknown ? 'Welcome back. Did you turn it on?'
    : unknown ? `Your watch’s own app may share with ${g.store}`
    : settings ? 'The same switch is in your phone’s settings'
    : look ? `Look for ${g.store} in ${app}` : `Let ${app} share your numbers`;
  const lead = failed ? `${settings ? 'Your phone’s Settings' : app} did not open from here. Open ${settings ? 'them' : 'it'} yourself, then come back.`
    : unknown ? 'It is the app you used when the watch was new.'
    : back || settings ? undefined
    : [way?.sure === false ? `The maker does not say clearly that ${app} shares with ${g.store}. It takes a minute to look.` : way?.first, `Its store page opens. Tap **Open** there.`].filter(Boolean).join(' ');
  const openLabel = settings ? 'Open my phone’s Settings' : `Open ${app}`;
  const cannot = <LinkWords label={`I cannot find ${g.store}`} onPress={() => g.push({ page: 'none', watch: watch.id })} />;
  const foot = unknown ? (<>
    <PrimaryButton label="I turned it on" onPress={yes} />
    <OutlineButton label={`I cannot find ${g.store}`} onPress={() => g.push({ page: 'none', watch: watch.id })} />
  </>) : back ? (<>
    <PrimaryButton label="Yes, I did this" onPress={yes} />
    <OutlineButton label={settings ? openLabel : `${openLabel} again`} onPress={() => void open()} />
    {look ? cannot : null}
  </>) : (<>
    <PrimaryButton wrap label={openLabel} onPress={() => void open()} />
    {settings ? <LinkWords label="Contact support" onPress={g.support} /> : look ? cannot : null}
  </>);

  return withSheet(
    // The key: back from the maker's app the page begins at its top again, where the question stands.
    <GuidePage key={back ? 'back' : 'steps'} testID="watch-guide" kicker={unknown ? watch.name : another ? 'Step 1 of 2, another way' : 'Step 1 of 2'} title={title} lead={lead} foot={foot} onBack={onBack}>
      <NumberedSteps steps={steps.map((words) => ({ words }))} />
      {unknown ? <Words>Then come back and tell us here.</Words> : back ? <Words>Not yet? Your steps are here. Look as often as you like.</Words> : (<>
        {settings ? <Words>{`${app} must be version 6.22.5 or later.`}</Words> : <Words>**Forgot a step?** Come back to this app. This page stays open.</Words>}
        <Words>{g.phone === 'ios' ? '**Apple Health** is an app that is already on your iPhone. It keeps health numbers in one place. This app reads them there, if you allow it.'
          : '**Health Connect** is a part of your phone. It passes numbers from one app to another, if you allow it.'}</Words>
      </>)}
      {!unknown && !another && !look ? <View style={listTop}><GuideRow label="It looks different on my phone" onPress={() => g.push({ page: 'another', watch: watch.id })} /></View> : null}
    </GuidePage>,
  );
}

/** A watch that cannot be read, and the phone alone: what still works. */
function CannotRead({ g, watch }: PageProps) {
  const ask = useAskSheet(g, watchOf('phone') as Watch);
  const coach = useCoachWords();
  const only = watch.id === 'phone';
  const old = phoneTooOld(watch, g.phone, Platform.Version) ? watch.android?.androidFrom?.name : undefined;
  return (
    <GuidePage testID="watch-guide" kicker={only ? 'No watch' : watch.name} title={only ? 'Your phone counts your steps' : 'This app cannot read your watch yet'} onBack={g.back}
      lead={only ? 'You do not need a watch for these two.' : old ? `${appName(watch)} shares with ${g.store} only from ${old} on, and your phone has an older one. You can still do both of these.` : 'That is all right. You can still do both of these.'}
      foot={<>
        <PrimaryButton label="Show my phone’s steps" onPress={() => (g.connected ? g.result('phone') : ask.open())} />
        <LinkWords label="Not now" onPress={g.home} />
      </>}>
      <View style={listTop}>
        <Fact name="Steps" words="Your phone counts them by itself. This app can show them, if you allow it." />
        <Fact name="Sleep" words={`You type your hours into your Daily check-in.${coach.coachless ? '' : ` ${coach.sees} them there.`}`} />
      </View>
      {ask.sheet}
    </GuidePage>
  );
}

/** What is there, what comes and when; once last night is there, the first numbers. It changes by itself. */
function Result({ g, watch }: PageProps) {
  const n = useGuideNumbers();
  const coach = useCoachWords();
  const justNow = g.guide?.on === undefined || g.guide.on === n.today;
  if (n.failed || n.reading) {
    return (
      <GuidePage testID="watch-guide" kicker="Connected" title="Your numbers" onBack={g.back} foot={<PrimaryButton label="Done" onPress={g.home} />}>
        {n.failed ? <QuietError layout="inline" message={loadFailureMessage(n.failed, 'Your numbers')} onRetry={n.again} testID="watch-guide-failed" /> : <QuietLoading label="Loading your numbers" rows={3} />}
      </GuidePage>
    );
  }
  const steps = <NumberRow name="Steps" value={n.steps === null ? 'Not yet' : `${formatCount(n.steps)} today`} isNumber={n.steps !== null}
    note={n.steps !== null && watch.id !== 'phone' ? 'These may be from your phone. It counts too.' : undefined} />;
  if (watch.id === 'phone') {
    return (
      <GuidePage testID="watch-guide" kicker="Connected" title="Your steps come in by themselves" lead="New numbers come in each time you open this app." onBack={g.back}
        foot={<PrimaryButton label="Done" onPress={g.home} />}>
        <View style={listTop}>{steps}</View>
      </GuidePage>
    );
  }
  if (n.nights[0] === n.today && n.asleepMin !== null) {
    return (
      <GuidePage testID="watch-guide" kicker={justNow ? 'Connected' : 'The next morning'} title={n.nights.length > 1 ? 'Last night is in' : 'Your first night is in'} onBack={g.back}
        foot={<><PrimaryButton label="Done" onPress={g.home} /><LinkWords label="See more numbers" onPress={g.numbers} /></>}>
        <View style={listTop}>
          <BigNumber value={`${Math.round(n.asleepMin / 6) / 10} h`} words="asleep last night" />
          {n.heart !== null ? <BigNumber value={String(n.heart)} words="heart beats a minute" /> : null}
          {n.steps !== null ? <BigNumber value={formatCount(n.steps)} words="steps so far today" /> : null}
        </View>
        <Words>{`${coach.coachless ? '' : `${coach.sees} these too. `}New numbers come in each time you open this app.`}</Words>
      </GuidePage>
    );
  }
  return (
    <GuidePage testID="watch-guide" kicker="Connected" title={`Wear your ${watch.wears} tonight`} onBack={g.back}
      lead={`Tomorrow morning open ${watch.id === 'apple' ? 'this app' : `${appName(watch)} first, then this app`}. Your sleep then shows on Home.`}
      foot={<><PrimaryButton label="Done" onPress={g.home} /><LinkWords label="I wore it last night already" onPress={() => g.push({ page: 'help', watch: watch.id })} /></>}>
      <View style={listTop}>
        <NumberRow name="Sleep" value="After tonight" isNumber={false} />
        <NumberRow name="Heart rate" value={n.heart !== null ? String(n.heart) : watch[g.phone]?.heart ?? 'Not yet'} isNumber={n.heart !== null} />
        {steps}
      </View>
    </GuidePage>
  );
}

function LastNightMissing({ g, watch }: PageProps) {
  const n = useGuideNumbers();
  const ask = useAskSheet(g, watch);
  const { look, looking, said } = useLookAgain(n.readNights, n.today, { found: () => g.result(watch.id), notConnected: ask.open });
  const [failed, setFailed] = useState(false);
  const app = appName(watch);
  const apple = watch.id === 'apple';
  const checks = [
    { words: `Open ${watch.app ? `**${app}**` : app}. Is last night there? If not, hold the ${watch.wears} near your phone and wait.` },
    ...(apple ? [] : [{ words: `Is sharing still turned on in ${app}?`, link: { label: 'Show me the steps again', onPress: () => g.push({ page: 'steps', watch: watch.id }) } }]),
    { words: g.phone === 'ios' ? 'Open **Apple Health**. Tap your picture or initials, then **Apps**, then **TGP Fitness**, this app. Is sleep turned on?'
      : 'In your phone’s **Settings**, search for **Health Connect**. Tap **App permissions**, then **TGP Fitness**, this app. Is sleep turned on?' },
  ];
  const again = 'I checked. Look again';
  const note = failed ? `${app} did not open from here. Open it yourself, then come back.` : said;
  return (
    <GuidePage testID="watch-guide" kicker={watch.name} title="Last night is not here yet" lead={`Check these ${apple ? 'two' : 'three'}, from the top.`} onBack={g.back}
      foot={<>
        {note ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite"><Words>{note}</Words></Text> : null}
        {watch.app ? <PrimaryButton wrap label={`Open ${app}`} onPress={() => { void openMakerApp(watch).then((opened) => setFailed(!opened)); }} /> : <PrimaryButton label={again} loading={looking} onPress={() => void look()} />}
        {watch.app ? <OutlineButton label={again} loading={looking} onPress={() => { setFailed(false); void look(); }} /> : null}
        <LinkWords label="Contact support" onPress={g.support} />
      </>}>
      <NumberedSteps steps={checks} />
      {ask.sheet}
    </GuidePage>
  );
}
