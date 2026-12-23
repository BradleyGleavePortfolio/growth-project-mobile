import React from 'react';
import { StyleSheet, View } from 'react-native';
import { render } from '@testing-library/react-native';
import Now from '../StepperField';
import Old from '../TmpLabel1165';
import { layout, lightTokens, schemeCard, spacing } from '../../../../theme/tokens';
import { onPhone, type Part } from '../../../../testSupport/phoneScreen';
jest.setTimeout(120_000);
const known = (part: Part | string): Part | string => {
  if (typeof part === 'string') return part;
  const { marginStart, ...style } = (StyleSheet.flatten(part.props.style as object) ?? {}) as Record<string, unknown>;
  return { ...part, props: { ...part.props, style: marginStart === undefined ? style : { ...style, marginLeft: marginStart } }, children: part.children?.map(known) ?? null };
};
it('prints', async () => {
  const out: string[] = [];
  for (const [name, Field] of [['1172', Now], ['1165', Old]] as const) for (const width of [320, 390]) for (const fontScale of [1, 1.3, 2, 2.64, 3.12]) {
    const line = { sc: lightTokens, step: 1, onChange: jest.fn() };
    const v = await render(<View style={{ paddingHorizontal: layout.gutter + spacing.lg }}><View style={[{ borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: spacing.lg }, schemeCard]}>
      <Field {...line} label="Sets" spoken="sets" value={3} /><Field {...line} label="Seconds" spoken="seconds" value={45} divider /><Field {...line} label="Rest (s)" spoken="rest" value={120} divider /></View></View>);
    const all = onPhone([known(v.toJSON() as unknown as Part) as Part], { width, height: 3000, fontScale });
    const card = all[1];
    out.push(`${name} ${width} x${fontScale}: ` + all.filter((p) => p.part.type === 'Text' && /^[A-Z]/.test((p.part.children ?? []).join(''))).map((p) => `${(p.part.children ?? []).join('')} lines ${Math.round(p.height / (26 * fontScale) * 10) / 10} over the card's inside by ${Math.round(Math.max(0, p.x + p.width - (card.x + card.width - spacing.lg)))}`).join('; '));
    await v.unmount();
  }
  throw new Error('\nPROBE ' + out.join('\nPROBE '));
});
