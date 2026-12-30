/**
 * ONE-WEIGHT-M (owner #ALM-E256): Body weight on Health for the client's own weight, behind `clientProgressV2` as Progress. The same
 * line, the same Log weight and the same weigh-ins as on Progress, by the same parts (progress/WeightLine.tsx), under Health's bar,
 * with or without a connected device. A coach who opens a client's weight keeps the page of MetricDetailScreen.
 */
import React, { useState } from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { WEIGHT_DAY } from '../../../components/progress/weightTrend';
import { useTheme } from '../../../theme/ThemeProvider';
import { spacing } from '../../../theme/tokens';
import { QuietRow, Screen } from '../../../ui';
import { WeighIns, WeightChart, WeightSheet, WeightTop, useWeightLine } from '../progress/WeightLine';
import type { DeviceReading } from '../progress/oneWeight';
import HealthNotice from './components/HealthNotice';
import ProviderOverlapChips from './components/ProviderOverlapChips';
import { HealthBar, HealthCard, HealthMasthead, healthBody, healthContent } from './healthStyleC';

/** The devices of the last 30 days, the newest reading first, as the other pages of Health compare them. */
function sourcesOf(readings: readonly DeviceReading[]) {
  const from = Date.now() - 30 * WEIGHT_DAY;
  return [...new Set(readings.filter((r) => Date.parse(r.at) >= from).sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).map((r) => r.provider))];
}

export default function BodyWeightPage({ onSaved }: { onSaved?: () => void }) {
  const { semanticColors: sc } = useTheme();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const w = useWeightLine({ onSaved });
  const [notSet, setNotSet] = useState<string | null>(null);
  const sources = sourcesOf(w.readings);
  return (
    <>
      <Screen edges={['top']} contentStyle={healthContent} testID="metric-detail"
        header={<HealthBar onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined} testID="metric-detail-back" />}
        refreshControl={<RefreshControl refreshing={w.refreshing} onRefresh={w.retry} tintColor={sc.textOnAccent} />}>
        <HealthMasthead eyebrow="Fitness" title="Body weight" testID="metric-masthead" open={w.has}>
          <View style={s.top}><WeightTop w={w} label={w.since ?? 'Weight'} /></View>
        </HealthMasthead>
        <WeightChart w={w} />
        <View style={[healthBody, w.has && s.afterChart]}>
          <WeighIns w={w} />
          {w.logs && !w.has && !w.failed ? (
            <QuietRow label="Connect a source" detail="A scale or health app that knows your weight can add it here too." onPress={() => navigation.navigate('Connections')} testID="metric-connect" />
          ) : null}
          {sources.length > 1 ? (
            <HealthCard style={s.sources} testID="metric-sources">
              <ProviderOverlapChips metric="BODY_WEIGHT_KG" providers={sources} activeProvider={sources[0]} isAuto tone="warm" onError={setNotSet} />
            </HealthCard>
          ) : null}
          {notSet ? <HealthNotice text={notSet} onDismiss={() => setNotSet(null)} /> : null}
        </View>
      </Screen>
      <WeightSheet w={w} />
    </>
  );
}

const s = StyleSheet.create({
  top: { marginTop: spacing.md },
  // The chart's own line of words brings its space, and the chips bring theirs.
  afterChart: { paddingTop: 0 },
  sources: { paddingTop: 0 },
});
