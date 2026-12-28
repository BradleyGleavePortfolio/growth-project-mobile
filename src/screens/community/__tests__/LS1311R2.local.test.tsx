/**
 * Review seat LS on mobile#1311 at a0056de8, round 1. The real page, the real useAddClient; the stubs are CSAMAccess's.
 * What the server does was read on a live database first (server main 7295c412; the same files at 127222cc): a client
 * who bought the package and left the space is kept by POST .../members, is still not on the list, and GET .../left
 * names them.
 */
import React from "react";
import { AccessibilityInfo, Alert, ScrollView } from "react-native";
import {
  NavigationContainer,
  createNavigationContainerRef,
  type ParamListBase,
} from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import {
  act,
  fireEvent,
  render,
  waitFor,
  within,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mockGet = jest.fn();
const mockPost = jest.fn();
const mockDelete = jest.fn();
const mockClients = jest.fn();
jest.mock("../../../services/api", () => ({
  __esModule: true,
  default: {
    get: (...a: unknown[]) => mockGet(...a),
    post: (...a: unknown[]) => mockPost(...a),
    patch: (...a: unknown[]) => mockPost(...a),
    put: (...a: unknown[]) => mockPost(...a),
    delete: (...a: unknown[]) => mockDelete(...a),
  },
  coachApi: { getClients: (...a: unknown[]) => mockClients(...a) },
}));
const mockFlags: Record<string, unknown> = {};
jest.mock("../../../config/featureFlags", () => {
  const actual = jest.requireActual("../../../config/featureFlags");
  for (const [k, v] of Object.entries(actual.featureFlags))
    mockFlags[k] = typeof v === "boolean" ? true : v;
  return { ...actual, featureFlags: mockFlags };
});
const mockTheme = () => {
  const tokens = jest.requireActual("../../../theme/tokens");
  return {
    colors: jest.requireActual("../../../constants/colors").default,
    tokens: tokens.default,
    semanticColors: tokens.lightTokens,
    colorScheme: "light",
    isDark: false,
  };
};
jest.mock("../../../theme/useTheme", () => ({ useTheme: () => mockTheme() }));
jest.mock("../../../theme/ThemeProvider", () => ({
  useTheme: () => mockTheme(),
  LightTheme: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock(
  "react-native/Libraries/Modal/Modal",
  () => jest.requireActual("../../../testSupport/phoneWindows").MODAL_THAT_SAYS,
);
jest.mock(
  "react-native-safe-area-context",
  () => require("react-native-safe-area-context/jest/mock").default,
);
jest.mock("@expo/vector-icons", () => {
  const R = require("react");
  const Icon = (p: Record<string, unknown>) => R.createElement("Icon", p);
  return { Ionicons: Icon, MaterialIcons: Icon, Feather: Icon };
});
jest.mock("../../../storage/mmkv", () => {
  const disk = new Map<string, string>();
  return {
    cacheStorage: {
      getString: (k: string) => disk.get(k),
      getStringAsync: async (k: string) => disk.get(k),
      set: async (k: string, v: string) => {
        disk.set(k, v);
      },
      delete: async (k: string) => {
        disk.delete(k);
      },
      getAllKeys: async () => [...disk.keys()],
    },
    prefsStorage: {
      getString: () => undefined,
      set: async () => undefined,
      delete: async () => undefined,
    },
  };
});
jest.mock("../../../hooks/useCurrentUser", () => ({
  ...jest.requireActual("../../../hooks/useCurrentUser"),
  useCurrentUser: () => ({
    id: "coach-sam",
    role: "coach",
    name: "Sam Rivera",
    firstName: "Sam",
    coach_id: null,
  }),
}));
const mockHaptics = {
  selection: jest.fn(),
  success: jest.fn(),
  error: jest.fn(),
  warning: jest.fn(),
  softImpact: jest.fn(),
  mediumImpact: jest.fn(),
  heavyImpact: jest.fn(),
  lightImpact: jest.fn(),
};
jest.mock("../../../ui/haptics/haptics.service", () => ({
  HapticService: mockHaptics,
}));
jest.mock("../../../components/community/CommunityTermsGate", () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}));
{
  const fs = jest.requireActual("fs");
  const path = jest.requireActual("path");
  const source: string = fs.readFileSync(
    path.join(
      __dirname,
      "..",
      "..",
      "..",
      "navigation",
      "CoachCommunityNavigator.tsx",
    ),
    "utf8",
  );
  for (const match of source.matchAll(
    /^import (?!type\b)[^;]*? from '\.\.\/(screens\/[^']+)'/gm,
  )) {
    const modulePath = match[1] as string;
    if (
      /\/(CoachSpacesHomeScreen|CoachNewSpaceScreen|CoachSpaceAccessScreen)$/.test(
        modulePath,
      )
    )
      continue;
    const label = modulePath.split("/").pop() as string;
    const keep = modulePath.endsWith("/CoachCommunityInboxScreen")
      ? `../../../${modulePath}`
      : null;
    jest.doMock(`../../../${modulePath}`, () => ({
      ...(keep ? jest.requireActual(keep) : {}),
      __esModule: true,
      default: function Screen() {
        return require("react").createElement(
          require("react-native").Text,
          null,
          label,
        );
      },
    }));
  }
}

/* eslint-disable @typescript-eslint/no-var-requires */
const CoachCommunityNavigator =
  require("../../../navigation/CoachCommunityNavigator").default;
const { describeCommunityFailure } = require("../../../api/communityErrors");
const { useBlockedUsersStore } = require("../../../store/blockedUsersStore");
/* eslint-enable @typescript-eslint/no-var-requires */

const uuid = (n: number) =>
  `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;
const WS = uuid(1);
const SPACE = uuid(20);
const JORDAN = uuid(31);
const RILEY = uuid(32);
const AVERY = uuid(33);
const COACH = uuid(39);
const ME = {
  feature_flag_state: "enabled",
  workspace_id: WS,
  membership: null,
  unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
  flags: {
    community_api: true,
    community_dm: true,
    community_realtime: false,
    community_push: true,
    community_telemetry: false,
  },
};
const SPACES = [
  {
    id: SPACE,
    workspace_id: WS,
    name: "Program chat",
    member_count: 4,
    kind: "chat",
    visibility: "package",
    unread_count: 0,
  },
];
const pkg = (
  id: string,
  name: string,
  extra: Record<string, unknown> = {},
) => ({
  id,
  name,
  status: "active",
  archived_at: null,
  published_at: "2026-10-01T00:00:00.000Z",
  amount_cents: 9900,
  currency: "usd",
  billing_interval: "month",
  billing_interval_count: 1,
  subscriber_count: 24,
  monthly_revenue_cents: 237600,
  ...extra,
});
const PACKAGES = [
  pkg("pkg-spring", "Spring 8-week plan"),
  pkg("pkg-strength", "Strength 1:1"),
  pkg("pkg-checkin", "Check-in coaching"),
];
const cohort = (visibility: string, packageIds: string[] = []) => ({
  feature_flag_state: "enabled",
  id: SPACE,
  workspace_id: WS,
  name: "Program chat",
  is_default: false,
  kind: "chat",
  posting_policy: "all",
  visibility,
  description: null,
  package_ids: packageIds,
  member_count: 4,
  created_at: "2026-11-01T00:00:00.000Z",
  my_membership: null,
});
type Access = {
  reason: string;
  package_id: string | null;
  until: string | null;
};
const member = (
  userId: string,
  name: string,
  access: Access,
  extra: Record<string, unknown> = {},
) => ({
  id: uuid(Number(userId.slice(0, 8)) + 100),
  user_id: userId,
  display_name: name,
  role: "student",
  status: "active",
  email: null,
  joined_at: "2026-11-02T00:00:00.000Z",
  access,
  ...extra,
});
const sale = (until: string | null): Access => ({
  reason: "package",
  package_id: "pkg-spring",
  until,
});
const PACKAGE_ROSTER = [
  member(
    COACH,
    "Sam Rivera",
    { reason: "coach", package_id: null, until: null },
    { role: "coach" },
  ),
  member(JORDAN, "Jordan", sale("2026-12-09T12:00:00.000Z")),
  member(RILEY, "Riley", sale(null)),
  // In by the rule, never opened the space: no membership row, so nothing the server can remove.
  member(AVERY, "Avery", sale("2026-12-09T12:00:00.000Z"), {
    id: null,
    status: null,
  }),
];
/** GET /coach/clients?status=all: Drew has archived, the last one has no name yet. */
const DREW = uuid(34);
const client = (id: string, name: string, archived = false) => ({
  id,
  name,
  archived_at: archived ? "2026-10-01T00:00:00.000Z" : null,
});
const CLIENTS = [
  client(RILEY, "Riley Hart"),
  client(AVERY, "Avery Stone"),
  client(JORDAN, "Jordan Blake"),
  client(DREW, "Drew Park", true),
  client(uuid(35), " "),
];
const asClient = (id: string, name: string) =>
  member(id, name, { reason: "client", package_id: null, until: null });
const roster = (members: unknown[]) => ({ members, next_cursor: null });
const axiosErr = (status: number) =>
  Object.assign(new Error(`HTTP ${status}`), {
    isAxiosError: true,
    response: { status, data: {} },
  });
const PENDING = Symbol("pending");
type Answer = unknown | (() => unknown);
let http: Record<string, Answer> = {};
const COHORT_URL = `/community/cohorts/${SPACE}`;
const ROSTER_URL = `/community/cohorts/${SPACE}/members`;
function serve(extra: Record<string, Answer> = {}) {
  http = {
    "/community/me": ME,
    [`/community/workspaces/${WS}/dms`]: { threads: [] },
    "/community/cohorts": { cohorts: SPACES },
    "/v1/coach/packages": { packages: PACKAGES },
    [COHORT_URL]: cohort("package", ["pkg-spring"]),
    [ROSTER_URL]: roster(PACKAGE_ROSTER),
    ...extra,
  };
  mockGet.mockImplementation(async (url: string) => {
    const key = url.split("?")[0];
    if (!(key in http)) throw axiosErr(404);
    const a = http[key];
    const value = await (typeof a === "function" ? (a as () => unknown)() : a);
    if (value instanceof Error) throw value;
    if (value === PENDING) return new Promise(() => undefined);
    return { data: value, headers: {} };
  });
}
const reads = (url: string) =>
  mockGet.mock.calls.filter(([u]) => u === url).length;

const Root = createNativeStackNavigator();
const ref = createNavigationContainerRef<ParamListBase>();
type View = Awaited<ReturnType<typeof render>>;
let theQc: QueryClient;
const qcOf = () => theQc;
async function openAccess(): Promise<View> {
  const qc = theQc = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: 0, gcTime: Infinity },
      mutations: { retry: false },
    },
  });
  const view = await render(
    <QueryClientProvider client={qc}>
      <NavigationContainer ref={ref}>
        <Root.Navigator screenOptions={{ headerShown: false }}>
          <Root.Screen
            name="CommunityStack"
            component={CoachCommunityNavigator}
          />
        </Root.Navigator>
      </NavigationContainer>
    </QueryClientProvider>,
  );
  await waitFor(() =>
    expect(view.getByTestId("coach-home-new-space")).toBeTruthy(),
  );
  await act(async () => {
    ref.navigate("CommunityStack", {
      screen: "CoachSpaceAccess",
      params: { cohortId: SPACE, cohortName: "Program chat" },
    });
  });
  await waitFor(() =>
    expect(ref.getCurrentRoute()?.name).toBe("CoachSpaceAccess"),
  );
  return view;
}
const press = (view: View, id: string) =>
  act(async () => {
    fireEvent.press(view.getByTestId(id));
  });
const loaded = (view: View) =>
  waitFor(() => expect(view.getByTestId("space-access-choice")).toBeTruthy());

beforeEach(() => {
  for (const k of Object.keys(mockFlags))
    if (typeof mockFlags[k] === "boolean") mockFlags[k] = true;
  mockGet.mockReset();
  mockPost.mockReset();
  mockDelete
    .mockReset()
    .mockImplementation(async () => ({ data: { member: {} } }));
  mockClients.mockReset().mockImplementation(async () => ({ data: CLIENTS }));
  Object.values(mockHaptics).forEach((f) => f.mockReset());
  jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

const LEFT_URL = `${COHORT_URL}/left`;
const kept = (now: unknown[]) =>
  mockPost.mockImplementation(async () => {
    http[ROSTER_URL] = roster(now);
    return {
      data: {
        member: {
          id: uuid(900),
          user_id: RILEY,
          role: "student",
          status: "active",
        },
      },
    };
  });
const others = PACKAGE_ROSTER.filter((m) => m.user_id !== RILEY);
async function addRiley(view: View) {
  await press(view, "space-access-add");
  await waitFor(() =>
    expect(view.getByTestId(`add-client-row-${RILEY}`)).toBeTruthy(),
  );
  await press(view, `add-client-row-${RILEY}`);
}


const ALL = { [COHORT_URL]: cohort("clients"), [ROSTER_URL]: roster([asClient(JORDAN, "Jordan")]) };
const said = (v: View) => v.queryByTestId("space-access-said", { includeHiddenElements: true })?.props.children as string | undefined;
const later = <T,>() => { let ok!: (x: T) => void; const p = new Promise<T>((r) => { ok = r; }); return { p, ok }; };
const spyEnd = () => { const f = jest.spyOn((ScrollView as unknown as { prototype: { scrollToEnd: () => void } }).prototype, "scrollToEnd").mockImplementation(() => undefined); f.mockClear(); return f; };
const frames = () => act(async () => { await new Promise((r) => setTimeout(r, 60)); });
const openSheet = async (v: View, id = RILEY) => { await press(v, "space-access-add"); await waitFor(() => expect(v.getByTestId(`add-client-row-${id}`)).toBeTruthy()); };
const leftRow = (id: string) => ({ user_id: id, name: "Riley", left_at: "2026-12-20T10:00:00.000Z" });
const block = (blocked: unknown[]) => act(async () => { useBlockedUsersStore.setState({ blocked }); });

describe("LS step look on mobile#1311 at 10022e66", () => {
  it("H1 no signal: the add fails and the second read of the list fails too: the list stays, one alert, the sheet stays", async () => {
    serve(ALL);
    mockPost.mockImplementation(async () => { http[ROSTER_URL] = axiosErr(503); http[COHORT_URL] = axiosErr(503); throw Object.assign(new Error("Network Error"), { isAxiosError: true }); });
    const v = await openAccess(); await loaded(v);
    await addRiley(v);
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
    await frames();
    expect(v.getByTestId("add-client-sheet")).toBeTruthy();
    expect(v.getByTestId(`space-access-member-${JORDAN}`, { includeHiddenElements: true })).toBeTruthy();
    expect(v.queryByTestId("space-access-error", { includeHiddenElements: true })).toBeNull();
    expect(Alert.alert).toHaveBeenCalledTimes(1);
  });

  it("H2 only the second half of the list comes back after the add: nobody is named in or out", async () => {
    serve(ALL);
    mockPost.mockImplementation(async () => { http[COHORT_URL] = axiosErr(500); http[ROSTER_URL] = roster([asClient(JORDAN, "Jordan"), asClient(RILEY, "Riley")]); return { data: { member: {} } }; });
    const v = await openAccess(); await loaded(v);
    await addRiley(v);
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
    expect(said(v)).toBeUndefined();
  });

  it("L1 who left comes late: until then no line and one request; closed meanwhile, the line still comes, once", async () => {
    const left = later<unknown>(); const end = spyEnd();
    serve({ [ROSTER_URL]: roster(others), [LEFT_URL]: () => left.p });
    kept(others);
    const v = await openAccess(); await loaded(v);
    await addRiley(v);
    await waitFor(() => expect(reads(LEFT_URL)).toBe(1));
    expect(said(v)).toBeUndefined();
    await act(async () => { fireEvent.press(v.getByTestId(`add-client-row-${RILEY}`)); });
    expect(mockPost).toHaveBeenCalledTimes(1);
    await act(async () => { fireEvent(v.getByTestId("add-client-modal"), "requestClose"); });
    await act(async () => { left.ok({ cohort_id: SPACE, left: [leftRow(RILEY)] }); });
    await waitFor(() => expect(said(v)).toBe("Riley Hart left Program chat. Ask them to tap Join to come back."));
    await frames();
    expect(end).toHaveBeenCalledTimes(1);
    expect(reads(LEFT_URL)).toBe(1);
  });

  it("L2 who left comes late and the client has joined meanwhile: no untrue line", async () => {
    const left = later<unknown>();
    serve({ [ROSTER_URL]: roster(others), [LEFT_URL]: () => left.p });
    kept(others);
    const v = await openAccess(); await loaded(v);
    await addRiley(v);
    await waitFor(() => expect(reads(LEFT_URL)).toBe(1));
    http[ROSTER_URL] = roster(PACKAGE_ROSTER);
    await act(async () => { await qcOf().refetchQueries(); });
    await act(async () => { left.ok({ cohort_id: SPACE, left: [leftRow(RILEY)] }); });
    await frames();
    expect(v.getByTestId(`space-access-member-${RILEY}`, { includeHiddenElements: true })).toBeTruthy();
    expect(said(v)).toBeUndefined();
  });

  it("L3 a second client goes in while the first one's list of who left is under way: the last line on the page is true and names one of the two", async () => {
    const left = later<unknown>();
    const none = PACKAGE_ROSTER.filter((m) => m.user_id !== RILEY && m.user_id !== AVERY);
    serve({ [ROSTER_URL]: roster(none), [LEFT_URL]: () => left.p });
    kept(none);
    const v = await openAccess(); await loaded(v);
    await addRiley(v);
    await waitFor(() => expect(reads(LEFT_URL)).toBe(1));
    await act(async () => { fireEvent(v.getByTestId("add-client-modal"), "requestClose"); });
    await openSheet(v, AVERY);
    kept([...none, PACKAGE_ROSTER[3]]);
    await press(v, `add-client-row-${AVERY}`);
    await waitFor(() => expect(said(v)).toBe("Avery Stone is in Program chat."));
    await act(async () => { left.ok({ cohort_id: SPACE, left: [] }); });
    await frames();
    console.warn("L3 LINE:", said(v));
    expect(said(v)).toMatch(/^(Avery Stone is in Program chat\.|Riley Hart is not in yet\. Program chat opens with its package\.)$/);
  });

  it.each([
    ["an empty answer", undefined], ["a list in another shape", { left: null }], ["404, a server without it", axiosErr(404)], ["nobody has left", { cohort_id: SPACE, left: [] }],
    ["the client stands in it twice", { cohort_id: SPACE, left: [leftRow(RILEY), leftRow(RILEY)] }],
  ])("L4 who left, %s: one true line, no alert", async (what, left) => {
    serve({ [ROSTER_URL]: roster(others), [LEFT_URL]: () => left });
    kept(others);
    const v = await openAccess(); await loaded(v);
    await addRiley(v);
    const want = /twice/.test(what) ? "Riley Hart left Program chat. Ask them to tap Join to come back." : /nobody/.test(what) ? "Riley Hart is not in yet. Program chat opens with its package." : "Riley Hart is not in yet.";
    await waitFor(() => expect(said(v)).toBe(want));
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  it("V1 the space became a package space on another phone: the fresh list decides, and who left is asked", async () => {
    serve(ALL);
    mockPost.mockImplementation(async () => { http[COHORT_URL] = cohort("package", ["pkg-spring"]); http[LEFT_URL] = { cohort_id: SPACE, left: [] }; return { data: { member: {} } }; });
    const v = await openAccess(); await loaded(v);
    await addRiley(v);
    await waitFor(() => expect(said(v)).toBe("Riley Hart is not in yet. Program chat opens with its package."));
    expect(reads(LEFT_URL)).toBe(1);
  });

  it("P1 a package space nobody has bought: 0 members, Add stands, the package sentence", async () => {
    serve({ [ROSTER_URL]: roster([PACKAGE_ROSTER[0]]), [LEFT_URL]: { cohort_id: SPACE, left: [] } });
    kept([PACKAGE_ROSTER[0]]);
    const v = await openAccess(); await loaded(v);
    expect(v.getByText("0 members")).toBeTruthy();
    await addRiley(v);
    await waitFor(() => expect(said(v)).toBe("Riley Hart is not in yet. Program chat opens with its package."));
  });

  it("N1 the same name twice: both rows stand, each sends its own id, the menu removes the right one", async () => {
    const TWO = uuid(36);
    mockClients.mockImplementation(async () => ({ data: [...CLIENTS, client(TWO, "Riley Hart")] }));
    serve({ [COHORT_URL]: cohort("clients"), [ROSTER_URL]: roster([asClient(RILEY, "Riley Hart"), asClient(JORDAN, "Jordan")]) });
    mockPost.mockImplementation(async () => { http[ROSTER_URL] = roster([asClient(TWO, "Riley Hart"), asClient(RILEY, "Riley Hart"), asClient(JORDAN, "Jordan")]); return { data: { member: {} } }; });
    const v = await openAccess(); await loaded(v);
    await openSheet(v, TWO);
    expect(v.queryByTestId(`add-client-row-${RILEY}`)).toBeNull();
    await press(v, `add-client-row-${TWO}`);
    await waitFor(() => expect(said(v)).toBe("Riley Hart is in Program chat."));
    expect(mockPost.mock.calls[0][1]).toEqual({ user_id: TWO, role: "student" });
    await press(v, `space-access-options-${TWO}`); await press(v, "space-access-remove");
    http[ROSTER_URL] = roster([asClient(RILEY, "Riley Hart"), asClient(JORDAN, "Jordan")]);
    await press(v, "space-access-remove-confirm-confirm");
    await waitFor(() => expect(v.queryByTestId(`space-access-member-${TWO}`)).toBeNull());
    expect(mockDelete.mock.calls[0][0]).toContain(TWO);
    expect(v.getByTestId(`space-access-member-${RILEY}`)).toBeTruthy();
    expect(said(v)).toBeUndefined();
  });

  it("S1 a removal the server refuses, of the client just added: does the page jump to its end again?", async () => {
    const end = spyEnd();
    serve(ALL); kept([asClient(JORDAN, "Jordan"), asClient(RILEY, "Riley")]);
    mockDelete.mockReset().mockImplementation(async () => { await new Promise((ok) => setTimeout(ok, 120)); throw axiosErr(503); });
    const v = await openAccess(); await loaded(v);
    await addRiley(v);
    await waitFor(() => expect(said(v)).toBeTruthy()); await frames();
    const before = end.mock.calls.length;
    await press(v, `space-access-options-${RILEY}`); await press(v, "space-access-remove"); await press(v, "space-access-remove-confirm-confirm");
    await waitFor(() => expect(Alert.alert).toHaveBeenCalled(), { timeout: 3000 }); await frames(); await frames();
    console.warn("S1 scrolls before", before, "after", end.mock.calls.length);
    expect(said(v)).toBe("Riley Hart is in Program chat.");
    expect(before).toBe(1);
  });

  it("S2 the same list read again does not move the page; less motion moves it without the glide", async () => {
    const end = spyEnd();
    const less = jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
    serve(ALL); kept([asClient(JORDAN, "Jordan"), asClient(RILEY, "Riley")]);
    const v = await openAccess(); await loaded(v);
    await addRiley(v);
    await waitFor(() => expect(said(v)).toBeTruthy()); await frames();
    expect(end.mock.calls).toEqual([[{ animated: false }]]);
    await act(async () => { await qcOf().refetchQueries(); }); await frames();
    expect(end).toHaveBeenCalledTimes(1);
    less.mockResolvedValue(false);
  });

  it("U1 a public space: the question before Remove, Cancel removes nobody, Remove sends one DELETE", async () => {
    serve({ [COHORT_URL]: cohort("public"), [ROSTER_URL]: roster([asClient(JORDAN, "Jordan"), asClient(RILEY, "Riley")]) });
    const v = await openAccess(); await loaded(v);
    await press(v, `space-access-options-${RILEY}`); await press(v, "space-access-remove");
    await waitFor(() => expect(v.getByText("Remove Riley from Program chat? They leave Program chat. The link still lets anyone join.")).toBeTruthy());
    expect(v.queryByText(/no longer open/)).toBeNull();
    await press(v, "space-access-remove-confirm-cancel");
    expect(mockDelete).not.toHaveBeenCalled();
    await press(v, `space-access-options-${RILEY}`); await press(v, "space-access-remove");
    mockDelete.mockImplementation(async () => { await new Promise((ok) => setTimeout(ok, 150)); return { data: { member: {} } }; });
    await press(v, "space-access-remove-confirm-confirm"); await frames(); await press(v, "space-access-remove-confirm-confirm"); await frames(); await frames(); await frames();
    expect(mockDelete).toHaveBeenCalledTimes(1);
  });

  it("O1 300 people in no order, small letters and accents: by name, all there", async () => {
    const names = Array.from({ length: 300 }, (_, i) => `Client ${String((i * 137) % 300).padStart(3, "0")}`);
    const all = [...names.map((n, i) => asClient(uuid(400 + i), n)), asClient(uuid(900), "\u00c9lodie"), asClient(uuid(901), "eve"), asClient(uuid(902), "Zed")];
    serve({ [COHORT_URL]: cohort("clients"), [ROSTER_URL]: roster(all) });
    const v = await openAccess(); await loaded(v);
    const seen = v.getAllByTestId(/^space-access-member-/).map((r) => (r.props.testID as string).slice("space-access-member-".length));
    expect(seen.length).toBe(303);
    const order = seen.map((id) => (all as { user_id: string; display_name: string }[]).find((m) => m.user_id === id)!.display_name);
    expect(order.slice(0, 3)).toEqual(["Client 000", "Client 001", "Client 002"]);
    expect(order.slice(-3)).toEqual(["\u00c9lodie", "eve", "Zed"]);
  });

  it("K1 blocked while who left is still being asked: no line about them", async () => {
    const left = later<unknown>();
    serve({ [ROSTER_URL]: roster(others), [LEFT_URL]: () => left.p }); kept(others);
    const v = await openAccess(); await loaded(v);
    await addRiley(v);
    await waitFor(() => expect(reads(LEFT_URL)).toBe(1));
    try {
      await block([{ id: RILEY, displayName: "Riley", blockedAt: "2026-12-01T00:00:00Z" }]);
      await act(async () => { left.ok({ cohort_id: SPACE, left: [leftRow(RILEY)] }); }); await frames();
      expect(said(v)).toBeUndefined();
    } finally { await block([]); }
  });
});
