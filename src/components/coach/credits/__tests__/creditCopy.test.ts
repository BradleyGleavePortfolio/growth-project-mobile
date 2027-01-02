/**
 * CREDITBUILD-143: the approved AI credit words (CREDIT-W / CREDIT-SW),
 * verbatim, and the small helpers that fill them from the real pool; with the
 * words of the setup page the owner picked on 12-27 (CREDITS-CLEAR-M).
 */
import * as copy from '../creditCopy';
import {
  CREDIT_FREE_COPY,
  CREDIT_MOMENT_COPY,
  CREDIT_SETUP_COPY,
  CREDIT_USAGE_LABEL,
  K8_CREDITS_LABEL,
  buyAmountLabel,
  comeBackLine,
  howRows,
  k8CreditsSentence,
  packTileLabel,
  renewsLine,
  setupRows,
  usageAmount,
} from '../creditCopy';

describe('AI credit words', () => {
  it('keeps the approved setup page words', () => {
    expect(CREDIT_SETUP_COPY).toEqual({ title: 'Your AI credits.', cta: 'Continue' });
    expect(CREDIT_USAGE_LABEL).toBe('AI Usage:');
    expect(K8_CREDITS_LABEL).toBe('AI credits');
  });

  it('keeps the words the owner picked for the setup ("free credits - d + the one more tap", #ALM-E210); Roman\'s old line is gone', () => {
    expect(CREDIT_FREE_COPY).toEqual({ free: 'Free for you, every\u00a0month.', how: 'How credits work', close: 'Close', monthLabel: 'Every month' });
    expect(comeBackLine('2026-11-01T00:00:00.000Z')).toBe('They come back on Nov 1.');
    expect(comeBackLine('not a date')).toBeNull();
    expect(copy).not.toHaveProperty('CREDIT_ROMAN_ASK');
  });

  it('How credits work: the free part first, with the amount of the server, then the three rows as they were', () => {
    for (const packsSold of [true, false]) {
      expect(howRows(12500, packsSold)).toEqual([
        { key: 'month', label: 'Every month', text: 'The full $125 is there again on the first. What is left of the free part does not carry over.' },
        ...setupRows(packsSold),
      ]);
    }
    expect(howRows(6250, true)[0].text).toMatch(/^The full \$62\.50 is there again/);
  });

  it('ends the setup rows with "Adding more" where packs are sold', () => {
    expect(setupRows(true)).toEqual([
      { key: 'uses', label: 'What uses them', text: 'Roman and AI features, for you and your clients.' },
      {
        key: 'runOut',
        label: 'If they run out',
        text: 'Roman and AI features pause for you and your clients until they renew. Everything else keeps working.',
      },
      { key: 'add', label: 'Adding more', text: 'Tap Buy more AI credits on your Money page. Credit you buy and do not use carries over.' },
    ]);
  });

  it('ends them with "Where to find them" where packs are not sold, and never mentions buying', () => {
    const rows = setupRows(false);
    expect(rows.map((r) => r.key)).toEqual(['uses', 'runOut', 'find']);
    expect(rows[2]).toEqual({ key: 'find', label: 'Where to find them', text: 'Always on your Money page.' });
    expect(rows.map((r) => r.text).join(' ')).not.toMatch(/buy/i);
  });

  it('fills the amounts from the pool', () => {
    expect(k8CreditsSentence(12500)).toBe('$125 every month, on your Money page.');
    expect(usageAmount({ used_displayed_cents: 0, total_displayed_cents: 12500 })).toBe('$0 / $125');
    expect(usageAmount({ used_displayed_cents: 4250, total_displayed_cents: 15000 })).toBe('$42.50 / $150');
  });

  it('says when the pool renews (UTC day, like Settings), or nothing for a bad date', () => {
    expect(renewsLine('2026-11-01T00:00:00.000Z')).toBe('Renews Nov 1.');
    expect(renewsLine('not a date')).toBeNull();
  });

  it('keeps the approved low and used-up sheet words', () => {
    expect(CREDIT_MOMENT_COPY).toEqual({
      low: {
        title: 'Your AI credits are low.',
        line: 'If they run out before then, Roman and AI features pause for you and your clients.',
      },
      usedUp: {
        title: 'Your AI credits are used up.',
        line: 'Roman and AI features are paused for you and your clients. Everything else keeps working.',
      },
      newBalance: 'New balance',
      otherAmounts: 'Other amounts',
      enterAmount: 'Enter an amount',
      notNow: 'Not now',
      gotIt: 'Got it',
    });
    expect(buyAmountLabel(2500)).toBe('Buy $25 of credits');
    expect(packTileLabel(9900)).toBe('$99 pack');
  });
});
