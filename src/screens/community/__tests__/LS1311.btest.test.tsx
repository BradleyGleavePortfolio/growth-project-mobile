/**
 * Review seat LS on mobile#1311 at a0056de8, round 1. The real page, the real useAddClient; the stubs are CSAMAccess's.
 * What the server does was read on a live database first (server main 7295c412; the same files at 127222cc): a client
 * who bought the package and left the space is kept by POST .../members, is still not on the list, and GET .../left
 * names them.
 */
import React from "react";
import { Alert, ScrollView } from "react-native";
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
    const value = typeof a === "function" ? (a as () => unknown)() : a;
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
async function openAccess(): Promise<View> {
  const qc = new QueryClient({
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

describe("LS on mobile#1311", () => {
  it("B1: Riley bought the package and left the space; after Add the page does not tell the coach to open the paid space to all clients", async () => {
    serve({
      [ROSTER_URL]: roster(others),
      [LEFT_URL]: {
        cohort_id: SPACE,
        left: [
          {
            user_id: RILEY,
            name: "Riley",
            left_at: "2026-12-20T10:00:00.000Z",
          },
        ],
      },
    });
    kept(others);
    const view = await openAccess();
    await loaded(view);
    await addRiley(view);
    await waitFor(() =>
      expect(view.getByTestId("space-access-said")).toBeTruthy(),
    );
    const line = String(view.getByTestId("space-access-said").props.children);
    expect(line).toMatch(/Join/); // the one thing that brings them back
    expect(line).not.toMatch(/Change visibility opens it to all clients/);
  });

  // 24 people do not fit on a phone: the coach has scrolled to the foot of the list to reach Add a client, and what is
  // written under it after the tap begins at or below the page's edge (412 x 915: 915 to 939; 393 x 852: 852 to 876).
  it("B2: what came of the add is brought into sight: outside the scrolling list, or the list is moved to it", async () => {
    const moved: string[] = [];
    for (const m of ["scrollToEnd", "scrollTo"] as const) {
      const own = (
        ScrollView as unknown as { prototype?: Record<string, unknown> }
      ).prototype;
      if (own && typeof own[m] === "function")
        jest
          .spyOn(own as Record<string, () => void>, m)
          .mockImplementation(() => {
            moved.push(m);
          });
    }
    const many = Array.from({ length: 24 }, (_, i) =>
      asClient(uuid(200 + i), `Client ${i + 1}`),
    );
    serve({ [COHORT_URL]: cohort("clients"), [ROSTER_URL]: roster(many) });
    kept([...many, asClient(RILEY, "Riley")]);
    const view = await openAccess();
    await loaded(view);
    await addRiley(view);
    await waitFor(() =>
      expect(view.getByText("Riley Hart is in Program chat.")).toBeTruthy(),
    );
    const inList =
      within(view.getByTestId("coach-space-access-scroll")).queryByText(
        "Riley Hart is in Program chat.",
      ) !== null;
    expect(inList && moved.length === 0).toBe(false);
  });
});
