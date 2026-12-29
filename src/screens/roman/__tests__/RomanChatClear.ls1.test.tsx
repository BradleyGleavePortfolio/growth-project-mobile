/**
 * ROMAN-CHAT-CLEAR-M. The owner (#DYN-E90, point 3): "The in app roman chat - the suggested chats dont go away, and
 * while roman thinks the text box stays full of the message sent and freezes".
 *
 * At the wire, as RomanSendOnce and RomanQuoteKeyReopen: the real screen, hook and sendMessage; only fetch and the
 * session reads are stubbed. The fake server keeps one turn per key and its list shows what it stored, so a message
 * that is lost or stored twice shows here. A restart is the device copy alone (chatDrafts' memory is emptied).
 */
import React from "react";
import { AccessibilityInfo, Platform, View } from "react-native";
import {
  act,
  fireEvent,
  render,
  waitFor,
  within,
} from "@testing-library/react-native";

const mockDisk = new Map<string, string>();
let mockSyncRead = false;
jest.mock("../../../storage/mmkv", () => ({
  ...jest.requireActual("../../../storage/mmkv"),
  cacheStorage: {
    getString: (k: string) => (mockSyncRead ? mockDisk.get(k) : undefined),
    getStringAsync: async (k: string) => mockDisk.get(k),
    set: async (k: string, v: string) => {
      mockDisk.set(k, v);
    },
    delete: async (k: string) => {
      mockDisk.delete(k);
    },
    getAllKeys: async () => [...mockDisk.keys()],
  },
}));
jest.mock("../../../services/secureStorage", () => ({
  secureStorage: { getItem: jest.fn(async () => "test-token") },
}));
jest.mock("../../../services/api", () => ({ __esModule: true, default: {} }));
jest.mock("../../../services/accountBinding", () => ({
  ...jest.requireActual("../../../services/accountBinding"),
  captureAccountBinding: async () => null,
}));
const mockList = jest.fn();
let mockSessionId = "sess-1";
jest.mock("../../../api/romanApi", () => ({
  ...jest.requireActual("../../../api/romanApi"),
  openOrResumeSession: async (surface: string) => ({
    id: mockSessionId,
    surface,
    messageCount: 0,
  }),
  listMessages: (...a: unknown[]) => mockList(...a),
  deleteSession: jest.fn(),
}));
jest.mock("../../../utils/logger", () => ({
  logger: {
    warn: jest.fn(),
    info: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  },
}));
jest.mock("../../../services/sentry", () => ({
  captureError: jest.fn(),
  setSentryUser: jest.fn(),
}));
let mockUser: { id: string; firstName: string } = {
  id: "client-1",
  firstName: "Maya",
};
jest.mock("../../../hooks/useCurrentUser", () => ({
  useCurrentUser: () => mockUser,
}));
jest.mock("../../../hooks/useCoachlessClient", () => ({
  useCoachlessClient: () => false,
}));
jest.mock("@react-navigation/native", () => ({
  NavigationContext: jest
    .requireActual("react")
    .createContext({ goBack: jest.fn(), navigate: jest.fn() }),
}));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
jest.mock("../../../components/roman/RomanAvatar", () => () => null);
jest.mock("../../../components/ai/useOpenSupport", () => ({
  useOpenSupport: () => jest.fn(),
}));
jest.mock(
  "../../../components/roman/RomanConsentGate",
  () =>
    ({ children }: { children: React.ReactNode }) =>
      children,
);

const RomanChatScreen = require("../RomanChatScreen").default;
const { authEvents } = require("../../../utils/authEvents");
const { romanChatsEvents } = require("../../settings/romanChatsEvents");
const { CHAT_DRAFT_KEY_PREFIX } = require("../../../lib/chatDrafts");
const {
  ROMAN_HELD_NO_ANSWER,
  ROMAN_HELD_NOT_READY,
  ROMAN_QUICK_STARTS,
  ROMAN_ROOM_FOOTER,
} = require("../../../components/roman/romanVoice");
const { withRomanQuote } = require("../../../components/roman/romanReply");

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const DRAFT = `${CHAT_DRAFT_KEY_PREFIX}client-1:roman`;
const BACK_IN_BOX = "That did not go through. Your words are still in the box.";
const TAP_AGAIN = "That did not go through. Tap Send again.";
const FIRST = "How should I warm up?";
const NEXT = "And what about my knee?";
const REPLY =
  "Keep Thursday easy: a 30-minute ride at a pace you could talk through.";
const REPLY_B = "Saturday can take the hills once your legs are fresh.";
const QUOTED = withRomanQuote(REPLY, FIRST);

const realOS = Platform.OS;
beforeAll(() =>
  Object.defineProperty(Platform, "OS", {
    configurable: true,
    get: () => "android",
  }),
);
afterAll(() =>
  Object.defineProperty(Platform, "OS", {
    configurable: true,
    get: () => realOS,
  }),
);

// ---- The fake server: one turn per key; its list shows every turn it stored. ----
type Row = {
  id: string;
  role: "user" | "assistant";
  content: string;
  interrupted: boolean;
  createdAt: string;
};
/**
 * How a send is met: answered; "not ready yet"; stored without an answer (the key is spent); no connection (nothing
 * stored); refused as wrong (400, the key is spent); asked to wait (429); still on its way (`way`: nothing stored
 * yet; `thinking`: stored, Roman has not answered).
 */
type How =
  | "answer"
  | "pending"
  | "spent"
  | "offline"
  | "bad"
  | "wait"
  | "way"
  | "thinking";
/** How a held send ends: answered; no connection; refused as wrong (400, only before it is stored). */
type End = "answer" | "lost" | "bad";
let rows: Row[] = [];
let plan: How[] = [];
let release: ((end: End) => void) | null = null;
const turns = new Map<string, { content: string; answered: boolean }>();
const row = (role: Row["role"], content: string): void => {
  rows.push({
    id: `${role === "user" ? "u" : "r"}-${rows.length + 1}`,
    role,
    content,
    interrupted: false,
    createdAt: "2026-11-06T10:00:00Z",
  });
};
const ANSWER = "Five easy minutes first.";
const DONE = `data: {"type":"delta","text":"${ANSWER}"}\n\ndata: {"type":"done","text":"${ANSWER}","messageId":"m-9","interrupted":false}\n\n`;
const frame = (code: string) =>
  `event: error\ndata: {"code":"${code}","message":"Roman is not available right now."}\n\n`;
const respond = (status: number, body: string | Promise<string>): Response =>
  ({
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    text: () => Promise.resolve(body),
  }) as unknown as Response;
const REFUSED = '{"message":"content must be a string"}';
const LOST = () => new TypeError("Network request failed");

const realFetch = global.fetch;
const fetchMock = jest.fn(
  async (_url: string, init: RequestInit): Promise<Response> => {
    const key = (init.headers as Record<string, string>)["Idempotency-Key"];
    const content = (JSON.parse(String(init.body)) as { content: string })
      .content;
    const how = plan.shift() ?? "answer";
    const store = (answered: boolean) => {
      const kept = turns.get(key);
      if (kept && kept.content !== content)
        throw new Error(`other words under a kept key: ${content}`);
      if (!kept) row("user", content);
      if (answered && !kept?.answered) row("assistant", ANSWER);
      turns.set(key, {
        content,
        answered: answered || kept?.answered === true,
      });
    };
    if (how === "offline") throw LOST();
    if (how === "bad") return respond(400, REFUSED);
    if (how === "wait") return respond(429, '{"message":"Too many requests"}');
    if (how === "way") {
      return new Promise<Response>((resolve, reject) => {
        release = (end) => {
          if (end === "lost") {
            reject(LOST());
            return;
          }
          if (end === "bad") {
            resolve(respond(400, REFUSED));
            return;
          }
          store(true);
          resolve(respond(200, DONE));
        };
      });
    }
    if (how === "thinking") {
      store(false);
      const body = new Promise<string>((resolve, reject) => {
        release = (end) => {
          if (end === "lost") {
            reject(LOST());
            return;
          }
          store(true);
          resolve(DONE);
        };
      });
      body.catch(() => undefined);
      return respond(200, body);
    }
    store(how === "answer");
    if (how === "pending") return respond(200, frame("ROMAN_REPLY_PENDING"));
    if (how === "spent") return respond(200, frame("ROMAN_UNAVAILABLE"));
    return respond(200, DONE);
  },
);

/** Send `n` at the wire: its words and its key (a v4 uuid header, never missing). */
const sent = (n: number): { content: string; key: string } => {
  const init = fetchMock.mock.calls[n][1];
  const headers = init.headers as Record<string, string>;
  expect(headers["Idempotency-Key"]).toEqual(expect.stringMatching(UUID));
  return {
    content: (JSON.parse(String(init.body)) as { content: string }).content,
    key: headers["Idempotency-Key"],
  };
};
/** How many times the server stored these words. */
const stored = (words: string): number =>
  rows.filter((r) => r.role === "user" && r.content === words).length;

/** Lets what was asked end: the send, its device writes and the list read after it. */
const quiet = async () => {
  for (let i = 0; i < 6; i += 1)
    await act(async () => {
      await new Promise<void>((done) => {
        setImmediate(done);
      });
    });
};
const answerNow = async (end: End = "answer") => {
  await act(async () => {
    release?.(end);
  });
  release = null;
  await quiet();
};

beforeEach(async () => {
  turns.clear();
  rows = [];
  plan = [];
  release = null;
  mockSyncRead = false;
  mockSessionId = "sess-1";
  mockUser = { id: "client-1", firstName: "Maya" };
  fetchMock.mockClear();
  global.fetch = fetchMock as unknown as typeof fetch;
  mockList
    .mockReset()
    .mockImplementation(async () => ({
      messages: [...rows].reverse(),
      nextCursor: null,
    }));
  jest
    .spyOn(AccessibilityInfo, "isReduceMotionEnabled")
    .mockResolvedValue(false);
  jest
    .spyOn(AccessibilityInfo, "announceForAccessibility")
    .mockImplementation(() => undefined);
  authEvents.emit("logout");
  await waitFor(() => expect([...mockDisk.keys()]).toEqual([]));
});
afterEach(async () => {
  await answerNow("lost");
  global.fetch = realFetch;
  jest.restoreAllMocks();
});

const INPUT = "roman-composer-input";
const open = async (surface: "client" | "coach" = "client") => {
  const r = await render(<RomanChatScreen surface={surface} />);
  await waitFor(() => expect(r.getByTestId(INPUT)).toBeTruthy());
  await quiet();
  return r;
};
type R = Awaited<ReturnType<typeof open>>;
const box = (r: R): string => r.getByTestId(INPUT).props.value;
/** The bubbles of the client with these words (a quoted one shows its own words under the quote). */
const bubbles = (r: R, words = FIRST): number => r.queryAllByText(words).length;
const chips = (r: R): number =>
  ROMAN_QUICK_STARTS.filter(
    (_: string, i: number) => r.queryByTestId(`roman-quick-start-${i}`) != null,
  ).length;
const card = (r: R): string | null =>
  r.queryByTestId("roman-send-error-line")?.props.children ?? null;
const quoting = (r: R): boolean => r.queryByText("Replying to Roman") != null;
const type = async (r: R, text: string) => {
  await fireEvent.changeText(r.getByTestId(INPUT), text);
};
const press = async (r: R, id: string) => {
  await act(async () => {
    fireEvent.press(r.getByTestId(id));
  });
  await quiet();
};
const tapSend = (r: R) => press(r, "roman-composer-send");
const say = async (r: R, words: string) => {
  await type(r, words);
  await tapSend(r);
};
const sendOff = (r: R): boolean =>
  r.getByTestId("roman-composer-send").props.accessibilityState.disabled;
const pick = async (r: R, n = 1) => {
  await act(async () => {
    fireEvent(r.getByTestId(`roman-message-r-${n}-reply`), "longPress");
  });
  await act(async () => {
    fireEvent.press(r.getByLabelText("Reply"));
  });
  expect(quoting(r)).toBe(true);
};
/** A restart: chatDrafts' memory goes (its sign-out sweep) and only the device copy is left. */
const restart = async (r: R) => {
  await quiet();
  await r.unmount();
  const kept = new Map(mockDisk);
  authEvents.emit("logout");
  await waitFor(() => expect([...mockDisk.keys()]).toEqual([]));
  kept.forEach((v, k) => mockDisk.set(k, v));
};

/**
 * LS round 1, growth-project-mobile#1355. Roman's card may only say that the words are in the box when the box holds
 * them, and its Send again may only send the words it stands for: never what a person has half typed meanwhile.
 */
const cardThenTap = async (r: R) => {
  const before = fetchMock.mock.calls.length;
  const line = card(r);
  if (r.queryByTestId("roman-send-retry")) await press(r, "roman-send-retry");
  const went = fetchMock.mock.calls
    .slice(before)
    .map((c) => (JSON.parse(String(c[1].body)) as { content: string }).content);
  return {
    saysTheBoxHasThem: line === BACK_IN_BOX,
    sentTheHalfTyped: went.includes(NEXT),
    box: box(r),
  };
};
const RIGHT = { saysTheBoxHasThem: false, sentTheHalfTyped: false, box: NEXT };

it('LS1 a: "not ready yet", the next words typed, Send again finds no connection: Send again never sends the half-typed words', async () => {
  plan = ["pending", "offline"];
  const r = await open();
  await say(r, FIRST);
  expect(card(r)).toBe(ROMAN_HELD_NOT_READY);
  await type(r, NEXT);
  await press(r, "roman-send-retry");
  expect(sent(1)).toEqual(sent(0));
  expect(await cardThenTap(r)).toEqual(RIGHT);
});

it("LS1 b: Back while Roman thinks, Send again in the reopened room finds no connection, then the first send is answered: the same", async () => {
  plan = ["way", "offline"];
  const r = await open();
  await say(r, FIRST);
  await type(r, NEXT);
  await r.unmount();
  const again = await open();
  expect([box(again), card(again)]).toEqual([NEXT, TAP_AGAIN]);
  await press(again, "roman-send-retry");
  expect(card(again)).toBe(TAP_AGAIN);
  await answerNow(); // the send of the closed room
  expect(stored(FIRST)).toBe(1);
  expect(await cardThenTap(again)).toEqual(RIGHT);
});

it("LS1 c: older messages come in while the card keeps words: the same short words of long ago are not taken for them", async () => {
  row("user", "Yes");
  row("assistant", ANSWER);
  for (let i = 0; i < 15; i += 1) {
    row("user", `Question ${i}`);
    row("assistant", `Answer ${i}`);
  }
  mockList.mockImplementation(async (_id: string, o: { cursor?: string }) => {
    const from = Number(o.cursor ?? 0);
    const all = [...rows].reverse();
    return {
      messages: all.slice(from, from + 30),
      nextCursor: from + 30 < all.length ? String(from + 30) : null,
    };
  });
  plan = ["way"];
  const r = await open();
  await say(r, "Yes");
  await type(r, NEXT);
  await answerNow("lost");
  expect([card(r), stored("Yes")]).toEqual([TAP_AGAIN, 1]);
  await act(async () => {
    r.getByTestId("roman-message-list").props.onEndReached({
      distanceFromEnd: 0,
    });
  });
  await quiet();
  expect(bubbles(r, "Yes")).toBe(1); // the one of long ago
  // Never stored, so the phone still has them, and the card still sends them.
  expect(mockDisk.get(DRAFT) ?? "").toContain('"Yes"');
  await press(r, "roman-send-retry");
  expect([stored("Yes"), stored(NEXT), box(r)]).toEqual([2, 0, NEXT]);
});
