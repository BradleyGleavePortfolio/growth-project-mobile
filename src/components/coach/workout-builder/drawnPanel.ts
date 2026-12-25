import { StyleSheet } from 'react-native';
import { lightTokens, radius } from '../../../theme/tokens';

/**
 * #203-E194, D104 ("make it exactly like the drawing i approved"): the panels that K3 Style C draws pale green are pale
 * green on the workout builder's own pages, and nowhere else. To turn them back to the app's cream, change this one style.
 */
export const drawnPanel = {
  backgroundColor: lightTokens.surface.sage,
  borderColor: lightTokens.surface.sageLine,
  borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card,
};
