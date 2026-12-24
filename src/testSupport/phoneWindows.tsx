/**
 * The phone behind React Native's own Modal (packageSendSure.test.tsx holds it against react-native's source). An iPhone
 * has one window at a time: one asked for while another is there, or still leaves, is refused, and nobody asks again.
 * The one that goes says so after `slide` ms (null: when the test calls `word`). Android has one for each, and no word.
 * A window that lies in the one that stands comes up over it. An iPhone that is told to take away a window with another one
 * over it takes the upper one only (Apple, dismiss(animated:completion:)): the lower one stays, and nobody can close it.
 */
import React, { act } from 'react'; // not the testing library's: this file stands beside the app's code (declaredDependencies.test.ts)
import { Platform } from 'react-native';

type Props = { visible: boolean; testID?: string; onDismiss?: () => void; children?: React.ReactNode };
/** `up` is the upper one. */
export const phone = { up: null as { props: Props } | null, word: null as (() => void) | null, slide: 300 as number | null };
export const as = (os: string) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
export const say = (what: () => void) => act(async () => { what(); });
/** One step, drawn at its end: a page that goes by a clock of its own needs small steps to be seen as a phone shows it. */
export const later = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
export const freshPhone = () => { jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] }); Object.assign(phone, { up: null, word: null, slide: 300 }); as('ios'); };

const Inside = React.createContext<Host | null>(null);
class Host extends React.Component<Props> {
  static contextType = Inside;
  asked = false;
  leaving = false;
  under: Host | null = null;
  componentDidMount() { this.look(this.props.visible); }
  componentDidUpdate() { this.look(this.props.visible); }
  componentWillUnmount() { this.look(false); }
  look(wanted: boolean) {
    if (wanted === this.asked) return;
    this.asked = wanted;
    const over = phone.up && phone.up === this.context ? (this.context as Host) : null; // the one it lies in stands
    if (wanted) {
      if (Platform.OS === 'ios' && phone.up && !over) return; // refused
      this.leaving = false; this.under = over; phone.up = this;
    } else if (Platform.OS !== 'ios') this.gone();
    else if (phone.up === this) this.leave();
    else if (phone.up instanceof Host && phone.up.under === this) phone.up.leave();
  }
  gone() { if (phone.up === this) phone.up = Platform.OS === 'ios' || this.under?.asked ? this.under : null; }
  leave() {
    if (this.leaving) return;
    this.leaving = true;
    phone.word = () => { this.gone(); this.props.onDismiss?.(); };
    if (phone.slide !== null) setTimeout(phone.word, phone.slide);
  }
  render() { return React.createElement(Inside.Provider, { value: this }, React.createElement('RCTModalHostView', this.props, this.props.children)); }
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
