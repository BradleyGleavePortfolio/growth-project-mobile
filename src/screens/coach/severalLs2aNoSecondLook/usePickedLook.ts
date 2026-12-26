/**
 * SEVERAL-PICK-M: the look before a send: how many of the audience get it, and who of the picked does not. For picked
 * clients it is taken again at the press, before the question. Whom it leaves out anew, or a number that moved, the page
 * shows first and the coach presses again; so the number that is asked about is the number the line after sending says.
 */
import { useRef, useState } from 'react';
import { AccessibilityInfo, type ScrollView } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { broadcastsApi, type BroadcastPreview, type BroadcastSegment } from '../../../api/broadcastsApi';
import { clientsWord, closedLine, goneLine, usePickedNames } from './several';

const closedOf = (p?: BroadcastPreview) => p?.blocked_client_ids ?? [];
const goneOf = (p?: BroadcastPreview) => p?.not_on_list_ids ?? [];

export function usePickedLook(segment: BroadcastSegment, picked: string[] | undefined, enabled = true) {
  const qc = useQueryClient();
  const nameOf = usePickedNames(picked ?? []);
  const page = useRef<ScrollView>(null);
  const busy = useRef(false);
  const [looking, setLooking] = useState(false);
  const look = { queryKey: ['broadcasts', 'preview', JSON.stringify(segment)], queryFn: () => broadcastsApi.preview(segment) };
  // Picked: anew each time the page opens, and without a connection it fails and says so in place of waiting for one.
  const preview = useQuery({ ...look, enabled, ...(picked ? { staleTime: 0, networkMode: 'always' as const } : null) });
  // A look that failed leaves no number, also when an older one is there.
  const count = picked && preview.isError ? undefined : preview.data?.recipient_count;

  /** At the press. The number to ask about (none when the look failed), or null: the page has something to show first. */
  const lookAgain = async (): Promise<{ count?: number } | null> => {
    if (preview.data || preview.isError) return { count };
    if (busy.current) return null;
    busy.current = true;
    setLooking(true);
    const shown = new Set([...closedOf(preview.data), ...goneOf(preview.data)]);
    const now = await qc.fetchQuery({ ...look, staleTime: 0, retry: false, networkMode: 'always' }).catch(() => undefined);
    busy.current = false;
    setLooking(false);
    if (!now) return {};
    const [closed, gone] = [closedOf(now), goneOf(now)];
    const news = [...closed, ...gone].some((id) => !shown.has(id));
    if (!news && now.recipient_count > 0 && (count === undefined || count === now.recipient_count)) return { count: now.recipient_count };
    page.current?.scrollTo({ y: 0, animated: false }); // the names stand at the top, the button that was pressed at the foot
    AccessibilityInfo.announceForAccessibility([
      ...(closed.length ? [closedLine(nameOf(closed), closed.length)] : []), ...(gone.length ? [goneLine(nameOf(gone), gone.length)] : []), clientsWord(now.recipient_count),
    ].join(' '));
    return null;
  };
  return { preview, count, looking, lookAgain, page };
}
