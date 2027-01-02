/**
 * IOS-PLAIN-BARS: an iPhone app built with Xcode 26 gets iOS 26's glass pill behind every button of the phone's own
 * bar. On Habits the switch "Habits | Check-in" cannot be read on it, and Back turns into a gray pill. The key
 * UIDesignRequiresCompatibility in expo.ios.infoPlist keeps the plain bars.
 *
 * For now only: Apple ignores the key in an app built for iOS 27 or later, so a build with Xcode 27 shows the pill again.
 * https://developer.apple.com/documentation/bundleresources/information-property-list/uidesignrequirescompatibility
 */
const configure = require('../../../app.config');

const originalSwitch = process.env.TGP_ANDROID_HEALTH_CONNECT;
const setSwitch = (value) => {
  if (value === undefined) delete process.env.TGP_ANDROID_HEALTH_CONNECT;
  else process.env.TGP_ANDROID_HEALTH_CONNECT = value;
};
afterEach(() => setSwitch(originalSwitch));

test.each([undefined, '1'])(
  'the iPhone build asks for the plain bars, without the glass pill (TGP_ANDROID_HEALTH_CONNECT=%s)',
  (value) => {
    setSwitch(value);
    expect(configure().ios.infoPlist.UIDesignRequiresCompatibility).toBe(true);
  },
);
