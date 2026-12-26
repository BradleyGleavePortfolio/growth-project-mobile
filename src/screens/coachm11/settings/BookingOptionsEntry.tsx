import React from 'react';
import { bookingOptionsUnavailable, useBookingOptions } from '../../../hooks/useCalendar';
import { StyleCRow } from '../../../ui/layout/StyleCYouPage';

/**
 * S-AVAIL-122 Settings row for coach booking options, next to Availability.
 * Hidden when the backend does not offer the endpoint (bare 404 before
 * backend #735 ships) or the account is not a coach (403).
 */
export function BookingOptionsEntry({ onOpen }: { onOpen: () => void }) {
  const q = useBookingOptions();
  if (q.isError && bookingOptionsUnavailable(q.error)) return null;
  return <StyleCRow icon="options-outline" label="Booking options" testID="settings-booking-options" onPress={onOpen} />;
}
