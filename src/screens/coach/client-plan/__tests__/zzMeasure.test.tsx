import { onPhone, type Part } from '../../../../testSupport/phoneScreen';
it('measures', () => {
  const out: string[] = [];
  for (const words of ['Rest', 'Rest (s)', 'Load in lb', 'Seconds']) for (const fontScale of [0.82, 1, 1.118, 1.3, 1.353, 1.786, 2]) {
    const text: Part = { type: 'Text', props: { style: { fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 26, alignSelf: 'flex-start' } }, children: [words] };
    out.push(`${words} @${fontScale}: ${onPhone([text], { width: 1000, height: 200, fontScale })[1].width}`);
  }
  throw new Error(out.join(' | '));
});
