/**
 * DM-PARITY-CC-KINDS-M (owner 203-D67, #ALM-E56: "make it exactly like its laready made in other spaces"): the coaching
 * chat names a photo with no caption the way space chat does, "Photo" (PHOTO_WORD, SpaceReplyQuote.tsx), in the three
 * places it shows a message as one line: the inbox (client and coach), a reply quote and a pin. The server half
 * (DM-PARITY-CC-PHOTO-BE, plan section 3) keeps kind 'text' on a photo and adds an optional `has_image: true` to the
 * inbox's last message and to a reply quote, and an optional `image {url, width, height, expires_at}` to a thread
 * message. The enums are not widened, so a build installed today never meets a kind it cannot read. Every new field is
 * optional: a payload without it parses as before, and today's build (the frozen copy of main's schemas below) parses
 * a payload with it.
 */
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
  },
}));
jest.mock('../../../tutorial/tutorialEvents', () => ({
  emitTutorialSignal: jest.fn(),
}));
jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({
    colors: new Proxy({}, { get: () => '#000000' }),
    semanticColors: jest.requireActual('../../../theme/tokens').lightTokens,
  }),
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

import React from 'react';
import { render } from '@testing-library/react-native';
import { z } from 'zod';
import api from '../../../services/api';
import {
  InboxResponseSchema,
  PinsResponseSchema,
  ThreadMessageSchema,
  messagingV2Api,
  type InboxLastMessage,
  type ReplyPreview,
  type ThreadMessage,
} from '../../../api/messagingV2Api';
import { bubbleV2Fields, inboxLine, readThreadV2Fields, replyQuoteText } from '../threadV2';
import { PinnedBar, pinPreview } from '../ThreadV2Parts';
import { PHOTO_WORD } from '../../community/space-chat/SpaceReplyQuote';

const http = api as unknown as Record<'get' | 'post' | 'put' | 'patch' | 'delete', jest.Mock>;
const coach = { role: 'coach' as const, clientId: 'client-1' };
const client = { role: 'client' as const };

const IMAGE = {
  url: 'https://signed.example/p.jpg',
  width: 1200,
  height: 900,
  expires_at: '2026-12-03T10:15:00.000Z',
};
const last = (o: Partial<InboxLastMessage> & Record<string, unknown> = {}): InboxLastMessage => ({
  id: 'm1',
  sender_id: 'client-1',
  is_mine: false,
  kind: 'text',
  preview: '',
  created_at: '2026-12-03T10:00:00.000Z',
  edited: false,
  ...o,
});
const quote = (o: Partial<ReplyPreview> & Record<string, unknown> = {}): ReplyPreview => ({
  id: 'm0',
  sender_id: 'coach-1',
  kind: 'text',
  preview: '',
  ...o,
});
/** A full backend thread row, as messaging.service.ts serializeMessage sends it (with fields mobile does not read). */
const row = (o: Record<string, unknown> = {}) => ({
  id: 'm2',
  coach_id: 'coach-1',
  client_id: 'client-1',
  sender_id: 'client-1',
  body: null,
  voice_url: null,
  created_at: '2026-12-03T10:00:00.000Z',
  read_at: null,
  edited_at: null,
  pinned_at: '2026-12-03T10:05:00.000Z',
  client_message_id: null,
  reply_to_id: null,
  reply_to: null,
  deleted: false,
  deleted_at: null,
  welcome_job_id: null,
  ...o,
});
const inboxPayload = (lastMessage: Record<string, unknown>) => ({
  items: [
    {
      thread_id: 'coach-1:client-1',
      kind: 'coach_client',
      coach_id: 'coach-1',
      client_id: 'client-1',
      counterpart: { user_id: 'client-1', display_name: 'Ana Ruiz' },
      last_message: lastMessage,
      unread_count: 1,
      muted: false,
      muted_until: null,
      pinned: false,
      blocked_by_me: false,
      last_activity_at: '2026-12-03T10:00:00.000Z',
    },
  ],
  next_cursor: null,
  total_unread: 1,
});

beforeEach(() => Object.values(http).forEach((m) => m.mockReset()));

describe("the word is space chat's", () => {
  it('PHOTO_WORD is "Photo" (one copy, imported from the space kit, never retyped)', () => {
    expect(PHOTO_WORD).toBe('Photo');
  });
});

describe('inbox line (client Messages tab and coach inbox)', () => {
  it('a photo with no caption reads "Photo"', () => {
    expect(inboxLine(last({ has_image: true }))).toBe(PHOTO_WORD);
  });
  it('a photo with a caption reads its caption, as space does', () => {
    expect(inboxLine(last({ has_image: true, preview: 'Morning walk' }))).toBe('Morning walk');
  });
  it('a text message, a voice note, a deleted one and an empty one read as before', () => {
    expect(inboxLine(last({ preview: 'See you Monday' }))).toBe('See you Monday');
    expect(inboxLine(last())).toBe('Message');
    expect(inboxLine(last({ has_image: false }))).toBe('Message');
    expect(inboxLine(last({ kind: 'voice' }))).toBe('Voice note');
    expect(inboxLine(last({ kind: 'deleted', has_image: true }))).toBe('Message deleted');
  });
  it('from the wire: both inboxes keep has_image and read "Photo"', async () => {
    http.get.mockResolvedValue({
      data: inboxPayload({ ...last(), has_image: true }),
    });
    const coachInbox = await messagingV2Api.getCoachInbox();
    expect(coachInbox.items[0].last_message?.has_image).toBe(true);
    expect(inboxLine(coachInbox.items[0].last_message!)).toBe(PHOTO_WORD);
    const clientInbox = await messagingV2Api.getClientInbox();
    expect(inboxLine(clientInbox.items[0].last_message!)).toBe(PHOTO_WORD);
  });
});

describe('reply quote (both thread screens)', () => {
  it('a quoted photo with no caption reads "Photo"; with a caption, its caption', () => {
    expect(replyQuoteText(quote({ has_image: true }))).toBe(PHOTO_WORD);
    expect(replyQuoteText(quote({ has_image: true, preview: 'Morning walk' }))).toBe('Morning walk');
  });
  it('a quoted text, voice note, deleted or unavailable message reads as before', () => {
    expect(replyQuoteText(quote({ preview: 'see you' }))).toBe('see you');
    expect(replyQuoteText(quote())).toBe('Message');
    expect(replyQuoteText(quote({ kind: 'voice' }))).toBe('Voice note');
    expect(replyQuoteText(quote({ kind: 'deleted', has_image: true }))).toBe('Message deleted');
    expect(replyQuoteText(quote({ kind: 'unavailable', has_image: true }))).toBe('Message unavailable');
  });
  it("the screens' row path (readThreadV2Fields, then bubbleV2Fields) carries the flag into the quote", () => {
    const v2 = readThreadV2Fields(
      row({
        body: 'Looks great',
        reply_to_id: 'm0',
        reply_to: { ...quote(), has_image: true },
      }),
    );
    expect(v2.reply_to).toEqual({ ...quote(), has_image: true });
    expect(bubbleV2Fields(v2, 'client-1', null).parent?.body).toBe(PHOTO_WORD);
  });
  it('a text quote comes through exactly as before (no new key)', () => {
    const v2 = readThreadV2Fields(row({ body: 'ok', reply_to: quote({ preview: 'hi' }) }));
    expect(v2.reply_to).toStrictEqual(quote({ preview: 'hi' }));
    expect(bubbleV2Fields(v2, 'client-1', null).parent?.body).toBe('hi');
  });
  it("from the wire: a thread message keeps its quote's flag", () => {
    const parsed = ThreadMessageSchema.parse(row({ body: 'ok', reply_to: { ...quote(), has_image: true } }));
    expect(parsed.reply_to?.has_image).toBe(true);
    expect(replyQuoteText(parsed.reply_to!)).toBe(PHOTO_WORD);
  });
});

describe('pin (the pinned bar over both threads)', () => {
  const msg = (o: Record<string, unknown> = {}) => ThreadMessageSchema.parse(row(o));
  it('a pinned photo with no caption reads "Photo"', () => {
    expect(pinPreview(msg({ image: IMAGE }))).toBe(PHOTO_WORD);
    expect(pinPreview(msg({ body: '', image: IMAGE }))).toBe(PHOTO_WORD);
  });
  it('a pinned photo with a caption reads its caption', () => {
    expect(pinPreview(msg({ body: 'Morning  walk\n', image: IMAGE }))).toBe('Morning walk');
  });
  it('a pinned text, voice note or empty message reads as before', () => {
    expect(pinPreview(msg({ body: 'Leg day' }))).toBe('Leg day');
    expect(pinPreview(msg({ voice_url: 'https://signed.example/v.m4a' }))).toBe('Voice note');
    expect(pinPreview(msg())).toBe('Message');
    expect(pinPreview(msg({ image: null }))).toBe('Message');
  });
  it('the viewer the server gives no link (url null) still reads "Photo"', () => {
    expect(pinPreview(msg({ image: { ...IMAGE, url: null, expires_at: null } }))).toBe(PHOTO_WORD);
  });
  it('the bar shows and speaks "Photo"', async () => {
    http.get.mockResolvedValue({ data: { items: [row({ image: IMAGE })] } });
    const pins = await messagingV2Api.listPins(coach);
    const r = await render(<PinnedBar pins={pins.items} onOpen={jest.fn()} />);
    expect(r.getByText(PHOTO_WORD)).toBeTruthy();
    expect(r.getByLabelText('Pinned: Photo. Tap to show it in the conversation.')).toBeTruthy();
  });
});

describe('contract: every new field is optional and never fails a read', () => {
  it("a payload from today's server (no new keys) parses unchanged on both sides", async () => {
    const plain = inboxPayload(last({ preview: 'See you Monday' }));
    http.get.mockResolvedValue({ data: plain });
    await expect(messagingV2Api.getClientInbox()).resolves.toStrictEqual(plain);
    const thread = row({ body: 'ok', reply_to: quote({ preview: 'hi' }) });
    const parsed = ThreadMessageSchema.parse(thread);
    expect(parsed).not.toHaveProperty('image');
    expect(parsed.reply_to).toStrictEqual(quote({ preview: 'hi' }));
    expect(InboxResponseSchema.parse(plain).items[0].last_message).not.toHaveProperty('has_image');
  });
  it('a picture shape this build cannot read is no picture, never a failed pins list or send', async () => {
    http.get.mockResolvedValue({
      data: {
        items: [row({ image: { url: 7 } }), row({ id: 'm3', body: 'Leg day' })],
      },
    });
    const pins = await messagingV2Api.listPins(client);
    expect(pins.items.map((m) => m.id)).toEqual(['m2', 'm3']);
    expect(pins.items[0].image).toBeNull();
    http.post.mockResolvedValue({ data: row({ image: 'not a picture' }) });
    await expect(messagingV2Api.sendMessage(client, { body: '', clientMessageId: 'k1' })).resolves.toMatchObject({ id: 'm2', image: null });
  });
  it('a has_image that is not true or false is dropped, never a failed inbox', async () => {
    http.get.mockResolvedValue({
      data: inboxPayload({ ...last(), has_image: null }),
    });
    const res = await messagingV2Api.getCoachInbox();
    expect(inboxLine(res.items[0].last_message!)).toBe('Message');
    expect(
      PinsResponseSchema.safeParse({
        items: [row({ reply_to: { ...quote(), has_image: 'yes' } })],
      }).success,
    ).toBe(true);
  });
});

/**
 * Today's build: main 990e3cc1's schemas (messagingV2Api.ts:52-62, :65-80, :83-89, :99-104, :108-128, :131), frozen
 * here. A phone already in people's hands must read the server's new payload without a contract error; the new keys
 * are dropped there, so it shows what it shows today ("Message", or an empty text row) and nothing breaks.
 */
describe('installed builds (main 990e3cc1 schemas) read the new payload', () => {
  const iso = z.string().min(1);
  const OldLast = z.object({
    id: z.string(),
    sender_id: z.string().nullable(),
    is_mine: z.boolean(),
    kind: z.enum(['text', 'voice', 'deleted']),
    preview: z.string(),
    created_at: iso,
    edited: z.boolean(),
    card_type: z.string().optional(),
  });
  const OldInbox = z.object({
    items: z.array(
      z.object({
        thread_id: z.string(),
        kind: z.literal('coach_client'),
        coach_id: z.string(),
        client_id: z.string(),
        counterpart: z.object({
          user_id: z.string(),
          display_name: z.string(),
        }),
        last_message: OldLast.nullable(),
        unread_count: z.number().int().nonnegative(),
        muted: z.boolean(),
        muted_until: iso.nullable(),
        pinned: z.boolean(),
        blocked_by_me: z.boolean(),
        closed: z.boolean().optional(),
        last_activity_at: iso.nullable(),
      }),
    ),
    next_cursor: z.string().nullable(),
    total_unread: z.number().int().nonnegative(),
    closed_client_ids: z.array(z.string()).optional(),
  });
  const OldReply = z.object({
    id: z.string(),
    sender_id: z.string().nullable(),
    kind: z.enum(['text', 'voice', 'deleted', 'unavailable']),
    preview: z.string(),
  });
  const OldMessage = z.object({
    id: z.string(),
    coach_id: z.string().nullable(),
    client_id: z.string().nullable(),
    sender_id: z.string().nullable(),
    sender_role: z.enum(['coach', 'client']).optional(),
    body: z.string().nullable(),
    voice_url: z.string().nullable().optional(),
    voice_duration_sec: z.number().nullable().optional(),
    created_at: iso,
    read_at: iso.nullable().optional(),
    edited_at: iso.nullable().optional(),
    pinned_at: iso.nullable().optional(),
    client_message_id: z.string().nullable().optional(),
    ai_draft_id: z.string().nullable().optional(),
    reply_to_id: z.string().nullable().optional(),
    reply_to: OldReply.nullable().optional(),
    deleted: z.boolean().optional(),
    card: z.unknown().optional(),
  });
  const OldPins = z.object({ items: z.array(OldMessage) });

  it('the inbox with a photo last message parses; the old build drops the flag', () => {
    const read = OldInbox.safeParse(inboxPayload({ ...last(), has_image: true }));
    expect(read.success).toBe(true);
    expect(read.success && read.data.items[0].last_message).not.toHaveProperty('has_image');
  });
  it('a thread message with a picture and a quoted photo parses, alone and in the pins list', () => {
    const photo = row({
      image: IMAGE,
      reply_to_id: 'm0',
      reply_to: { ...quote(), has_image: true },
    });
    expect(OldMessage.safeParse(photo).success).toBe(true);
    expect(
      OldPins.safeParse({
        items: [photo, row({ id: 'm3', image: { ...IMAGE, url: null, expires_at: null } })],
      }).success,
    ).toBe(true);
  });
  it("the new schemas accept everything the old ones accept for today's payloads (type check of the copy)", () => {
    const today: ThreadMessage = ThreadMessageSchema.parse(row({ body: 'ok' }));
    expect(OldMessage.parse(row({ body: 'ok' }))).toStrictEqual(today);
  });
});
