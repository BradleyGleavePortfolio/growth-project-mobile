/**
 * COACH-SPACE-SETTINGS-M: Space settings (the CoachCommunityCohortDetail route with the S v2 Home on), Posting
 * (CoachSpacePosting) and the roster page (CoachSpaceMembers) are drawn light (the Sunlit sand page, ink words). On a
 * dark phone every themed part inside them (the page, the pinned Save changes, Try again) keeps the light tokens, as
 * FIN-868R5 B3 does for the K2 pages (coachCommunityK2Light.test.tsx): never ink words on a dark page.
 */
import React from 'react';
import { Text } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { ThemeContext, useTheme, type Theme } from '../../theme/ThemeProvider';
import { darkTokens, lightTokens } from '../../theme/tokens';
import { coachCommunityScreenLayout } from '../CoachCommunityNavigator';

jest.mock('../../components/community/CommunityTermsGate', () => () => null);
jest.mock('../../screens/community/CoachCommunityHomeScreen', () => () => null);
jest.mock('../../screens/community/CoachCommunityInboxScreen', () => () => null);
jest.mock('../../screens/community/CoachCommunityCohortsScreen', () => () => null);
jest.mock('../../screens/community/CoachCommunityCohortDetailScreen', () => () => null);
jest.mock('../../screens/community/CoachCommunityPostDetailScreen', () => () => null);
jest.mock('../../screens/community/CoachCommunityModerationScreen', () => () => null);
jest.mock('../../screens/community/CoachCommunityEventsScreen', () => () => null);
jest.mock('../../screens/community/CommunityWearablePromptsScreen', () => () => null);
jest.mock('../../screens/community/CoachSpaceSettingsScreen', () => () => null);
jest.mock('../../screens/community/CoachSpacePostingScreen', () => () => null);

let phone: Theme;
function Grab(): null {
  phone = useTheme();
  return null;
}
function Probe(): React.ReactElement {
  const t = useTheme();
  return <Text testID="probe">{`${t.colorScheme} ${t.semanticColors.bgPrimary}`}</Text>;
}
async function darkPhone(): Promise<Theme> {
  await render(<Grab />);
  return { ...phone, semanticColors: darkTokens, colorScheme: 'dark' };
}

it.each(['CoachCommunityCohortDetail', 'CoachSpacePosting', 'CoachSpaceMembers'])(
  '%s keeps the Sunlit sand page and the light tokens when the phone theme is dark',
  async (name) => {
    const dark = await darkPhone();
    await render(
      <ThemeContext.Provider value={dark}>
        {coachCommunityScreenLayout({ route: { name }, children: <Probe /> })}
      </ThemeContext.Provider>,
    );
    expect(screen.getByTestId('probe')).toHaveTextContent(`light ${lightTokens.bgPrimary}`);
  },
);
