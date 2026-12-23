import { StackActions, type NavigationProp, type ParamListBase } from '@react-navigation/native';

/**
 * COMMUNITY-C-M: Back on a page of the client's Community stack. One page back; with nothing beneath it, Community home
 * (a plain goBack would open the last tab). A second quick tap does nothing: the page is already leaving.
 */
export function communityBack(navigation: NavigationProp<ParamListBase>): void {
  if (!navigation.isFocused()) return;
  if (navigation.getState().index > 0) navigation.goBack();
  else navigation.dispatch(StackActions.popTo('CommunityTab'));
}
