/**
 * The phone behind React Native's own Modal, as react-native 0.85.3 writes it (packageSendSure.test.tsx holds that against
 * its source). An iPhone has one window at a time: one that is asked for while another is there, or still leaves, is
 * refused, and nobody asks again. The one that goes says so after `slide` ms (null: when the test calls `word`). Android
 * has a window for each and never says anything. In a test: MODAL as Modal, HOST as RCTModalHostViewNativeComponent.
 */
import React from 'react';
import { Platform } from 'react-native';

type Props = { visible: boolean; testID?: string; onDismiss?: () => void; children?: React.ReactNode };
export const phone = { up: null as { props: Props } | null, word: null as (() => void) | null, slide: 300 as number | null };

class Host extends React.Component<Props> {
  asked = false;
  componentDidMount() { this.look(this.props.visible); }
  componentDidUpdate() { this.look(this.props.visible); }
  componentWillUnmount() { this.look(false); }
  look(wanted: boolean) {
    if (wanted === this.asked) return;
    this.asked = wanted;
    if (wanted) {
      if (Platform.OS !== 'ios' || !phone.up) phone.up = this;
    } else if (phone.up === this) {
      const gone = () => { if (phone.up === this) phone.up = null; };
      if (Platform.OS !== 'ios') return gone();
      phone.word = () => { gone(); this.props.onDismiss?.(); };
      if (phone.slide !== null) setTimeout(phone.word, phone.slide);
    }
  }
  render() { return React.createElement('RCTModalHostView', this.props, this.props.children); }
}
export const HOST = { __esModule: true, default: Host };

/** For a suite about something else: jest's stand-in for Modal, which says at once on an iPhone that it is gone. */
class Saying extends React.Component<Props> {
  componentDidUpdate(was: Props) {
    if (Platform.OS === 'ios' && was.visible !== false && this.props.visible === false) this.props.onDismiss?.();
  }
  render() { return this.props.visible === false ? null : React.createElement('Modal', this.props, this.props.children); }
}
export const MODAL_THAT_SAYS = { __esModule: true, default: Saying };
