/**
 * A page opened on a whole phone, for tests: the app's own offline band, the screen area under it and the tab bar stand
 * around the page as in RootNavigator, and the phone's own engine lays all of it out (phoneScreen). As on a phone, every
 * part that asks for its place (onLayout) is told it when that place is new, and only then; if the page then draws itself
 * in another way, the phone lays it out again, until it is still. Test code only. The test mocks useWindowDimensions and
 * useNetworkStatus with the values of the phone it hands over, and hands over its own render and act: this file stands
 * beside the app's code, which must not import a package that only tests have (declaredDependencies.test.ts).
 */
import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import OfflineBanner from '../components/OfflineBanner';
import { ScreenArea } from '../ui/layout/ScreenArea';
import { onPhone, type Part } from './phoneScreen';

/** The phone in the hand: its glass, the room its clock and its bottom edge take, the text size, and signal or none. */
export type Phone = { width: number; height: number; top: number; bottom: number; fontScale: number; online: boolean };
export type Place = { x: number; y: number; width: number; height: number };
type Copy = Part & { of: Part; inside: Copy | null };
/** What the test hands over: `render` and `act` of the testing library, and what this file asks of a rendered page. */
type Rendered = { container: { children: unknown }; getByTestId: (testID: string, options?: object) => object; rerender: (ui: React.ReactElement) => Promise<unknown> };
type Tools<V> = { render: (ui: React.ReactElement) => Promise<V>; act: (run: () => Promise<void>) => PromiseLike<unknown> };

export const rolled = { by: 0 };
const TAB_BAR = 64; // ClientNavigator: 64 plus the bottom inset
const hidden = { includeHiddenElements: true };

/** The drawn tree as it is now, each part with the one around it. */
function copy(part: Part, inside: Copy | null): Copy {
  const own: Copy = { type: part.type, props: { ...part.props, style: StyleSheet.flatten(part.props.style as object) }, children: [], of: part, inside };
  own.children = (part.children ?? []).map((child) => (typeof child === 'string' ? child : copy(child, own)));
  return own;
}
/** What makes one drawing another: the parts, their styles and their words. */
const drawing = (tree: Copy[]) => JSON.stringify(tree, (name, value) =>
  name === 'of' || name === 'inside' ? undefined : name === 'props' ? [value.testID, value.style, StyleSheet.flatten(value.contentContainerStyle)] : value);

/**
 * The phone stands with the app in it; `open` puts a page there, anew each time. A phone hands over all the places of one
 * layout before anything is drawn again; with `oneByOne` the page may draw itself after each of them, and must cope,
 * whichever of them comes first.
 */
export async function takePhone<V extends Rendered>({ render, act }: Tools<V>, phone: Phone, oneByOne: boolean | 'last first' | 'phone' = false) {
  const edges = () => ({ top: phone.top, bottom: phone.bottom, left: 0, right: 0 });
  const window = () => ({ frame: { x: 0, y: 0, width: phone.width, height: phone.height }, insets: edges() });
  let page: React.ReactElement | null = null;
  let pages = 0;
  let stood = '';
  const app = () => (
    <SafeAreaProvider initialMetrics={window()} testID="window">
      <OfflineBanner />
      <ScreenArea>
        <View style={{ flex: 1 }}>{page}</View>
        <View style={{ height: TAB_BAR + phone.bottom }} />
      </ScreenArea>
    </SafeAreaProvider>
  );
  const v = await render(app());
  const told = new WeakMap<object, string>();
  let places = new Map<object, Place>();
  let layouts = 0;
  const tree = () => (v.container.children as unknown as Part[]).map((part) => copy(part, null));
  const layOut = (parts: Copy[]) => {
    const laid = onPhone(parts, phone).slice(1) as unknown as Array<Place & { part: Copy }>;
    places = new Map(laid.map(({ part, x, y, width, height }) => [part.of, { x, y, width, height }]));
    return laid;
  };
  /** Where a part stands, by its test id or itself. */
  const at = (part: string | object): Place => places.get(typeof part === 'string' ? v.getByTestId(part, hidden) : part)!;
  /** Lays the phone out and tells who listens, until nothing is drawn anew. */
  const untilStill = async (): Promise<void> => {
    layouts = 0;
    for (let drawn = ''; ; layouts++) {
      const parts = tree();
      const now = drawing(parts);
      if (now === drawn) return;
      if (layouts > 9) throw new Error('the page never comes to rest');
      drawn = now;
      const laid = layOut(parts);
      const area = v.getByTestId('screen-area', hidden);
      // The phone's own edges, and those of the screen area: under the band the clock's room is taken already.
      const news: Array<[object, string, object]> = [
        [v.getByTestId('window', hidden), 'onInsetsChange', window()],
        [area, 'onInsetsChange', { frame: at(area), insets: { ...edges(), top: Math.max(0, phone.top - at(area).y) } }],
      ];
      for (const { part, x, y, width, height } of laid) {
        const outer = part.inside ? at(part.inside.of) : { x: 0, y: 0 };
        if (part.props.onLayout) news.push([part.of, 'onLayout', { layout: { x: x - outer.x, y: y - outer.y, width, height } }]);
      }
      const tell = (some: typeof news) => act(async () => {
        for (const [part, name, nativeEvent] of some) {
          const place = JSON.stringify(nativeEvent);
          if (told.get(part) === place) continue;
          told.set(part, place);
          ((part as Part).props[name] as ((e: object) => void) | undefined)?.({ nativeEvent, persist: () => undefined });
        }
      });
      if (oneByOne === 'last first') news.reverse();
      if (oneByOne === 'phone') { await tell(news.filter(([, n]) => n === 'onLayout')); await tell(news.filter(([, n]) => n !== 'onLayout')); }
      else if (oneByOne) for (const one of news) await tell([one]);
      else await tell(news);
    }
  };
  await untilStill();
  return {
    v,
    at,
    /** The page comes anew, as it does when a person goes there; with `to` on another phone, which first stands without it. */
    open: async (what: React.ReactElement, to?: Phone) => {
      const { fontScale: _text, ...glass } = Object.assign(phone, to);
      if (JSON.stringify(glass) !== stood) {
        page = null;
        await v.rerender(app());
        await untilStill();
        stood = JSON.stringify(glass);
      }
      page = React.cloneElement(what, { key: `page ${++pages}` });
      await v.rerender(app());
      await untilStill();
    },
    /** The band comes or goes, or the phone changes in another way, while the page is open. */
    change: async (to: Partial<Phone>) => {
      Object.assign(phone, to);
      stood = '';
      // Only the window's own news draws the page again; of the band it hears by its place alone, as on a phone.
      if (page && ('width' in to || 'height' in to || 'fontScale' in to)) page = React.cloneElement(page);
      await v.rerender(app());
      await untilStill();
    },
    /** How often the phone laid the page out until it was still, the last time. */
    layouts: () => layouts,
    /** How much of a part stands inside another as the page is, nothing rolled. */
    inSight: (what: string | object, area: string) => {
      const [part, room] = [at(what), at(area)];
      const sees = Math.max(0, Math.min(part.y + part.height, room.y + room.height) - Math.max(part.y, room.y));
      return { sees, of: part.height, whole: part.height > 0 && sees > part.height - 0.01 };
    },
    /** From now on the phone also answers a part that asks where it stands, at once, as React Native does. */
    answersAtOnce: () => {
      const answer = (which: (part: Copy) => boolean) => {
        const place = layOut(tree()).find(({ part }) => which(part));
        let up = 0; for (let p = place?.part.inside; p; p = p.inside) if (p.type === 'RCTScrollView') up = rolled.by;
        return place && { ...place, top: place.y - up, bottom: place.y - up + place.height };
      };
      type Asked = { props: { onLayout?: unknown }; getBoundingClientRect?: () => unknown; getInnerViewRef?: () => unknown };
      const [box, area] = [View.prototype, ScrollView.prototype] as unknown as Asked[];
      const inner = area.getInnerViewRef;
      box.getBoundingClientRect = area.getBoundingClientRect = function (this: Asked) { return answer((part) => part.props.onLayout === this.props.onLayout); };
      area.getInnerViewRef = function (this: Asked) {
        return { getBoundingClientRect: () => answer(({ type, inside }) => type === 'View' && inside?.type === 'RCTScrollView' && inside.props.onLayout === this.props.onLayout) };
      };
      return () => { delete box.getBoundingClientRect; delete area.getBoundingClientRect; area.getInnerViewRef = inner; };
    },
  };
}
