/**
 * The phone behind React Native's own Modal (packageSendSure.test.tsx holds it against react-native's source). An iPhone
 * has one window at a time: one asked for while another is there, or still leaves, is refused, and nobody asks again.
 * The one that goes says so after `slide` ms (null: when the test calls `word`). Android has one for each, and no word.
 */
import React, { act } from 'react'; // not the testing library's: this file stands beside the app's code (declaredDependencies.test.ts)
import { Platform } from 'react-native';

type Props = { visible: boolean; testID?: string; onDismiss?: () => void; children?: React.ReactNode };
export const phone = { up: null as { props: Props } | null, word: null as (() => void) | null, slide: 300 as number | null };
export const as = (os: string) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
export const say = (what: () => void) => act(async () => { what(); });
export const later = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
export const freshPhone = () => { jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] }); Object.assign(phone, { up: null, word: null, slide: 300 }); as('ios'); };

class Host extends React.Component<Props> {
  asked = false;
  componentDidMount() { this.look(this.props.visible); }
  componentDidUpdate() { this.look(this.props.visible); }
  componentWillUnmount() { this.look(false); }
  look(wanted: boolean) {
    if (wanted === this.asked) return;
    this.asked = wanted;
    const gone = () => { if (phone.up === this) phone.up = null; };
    if (wanted) phone.up = Platform.OS === 'ios' && phone.up ? phone.up : this;
    else if (Platform.OS !== 'ios') gone();
    else if (phone.up === this) {
      phone.word = () => { gone(); this.props.onDismiss?.(); };
      if (phone.slide !== null) setTimeout(phone.word, phone.slide);
    }
  }
  render() { return React.createElement('RCTModalHostView', this.props, this.props.children); }
}
export const HOST = { __esModule: true, default: Host };

/** For a suite about something else: jest's stand-in, which says at once on an iPhone that it is gone. In place of Modal. */
class Saying extends React.Component<Props> {
  componentDidUpdate(was: Props) {
    if (Platform.OS === 'ios' && was.visible !== false && this.props.visible === false) this.props.onDismiss?.();
  }
  render() { return this.props.visible === false ? null : React.createElement('Modal', this.props, this.props.children); }
}
export const MODAL_THAT_SAYS = { __esModule: true, default: Saying };
