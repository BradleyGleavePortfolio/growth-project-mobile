/** RUN-LOG-M: the page of a run that stands in a workout: the questions of a run, without the day it was on. */
import React, { useState } from 'react';
import { usePreferences } from '../../../../hooks/usePreferences';
import { goesOn, nextStep, stepsOf, withAnswer, type Step } from '../../../../utils/run/runAnswers';
import { RunAsk } from '../../run/RunAsk';
import type { Cursor, LineEngine } from './lineModel';

export function LineRun({ engine, at, onDone, onMore }: { engine: LineEngine; at: Cursor; onDone: () => void; onMore: () => void }): React.ReactElement | null {
  const { prefs: { units: system }, updatePrefs } = usePreferences();
  const [asked, setAsked] = useState<Step | null>(null);
  const { run } = engine.exercises[at.exercise];
  if (!run) return null;
  const step = asked ?? nextStep(run) ?? 'felt';
  const go = (to: Step) => {
    if (to === 'clock' && run.clock) engine.setRun(at.exercise, { ...run, clock: goesOn(run.clock), seconds: undefined });
    setAsked(to);
  };
  const steps = stepsOf(run);
  const before = steps[steps.indexOf(step) - 1];
  return (
    <RunAsk
      inside answers={run} step={step} system={system} onStep={go} onMore={onMore} onUnits={(units) => updatePrefs({ units })}
      onBack={before && before !== 'kind' ? () => go(before) : undefined}
      onAnswer={(patch) => {
        const next = { ...withAnswer(run, patch), system };
        engine.setRun(at.exercise, next);
        setAsked(null);
        if (!nextStep(next)) onDone();
      }}
    />
  );
}
