import React from 'react';
import { StyleCSection } from '../../../ui/layout/StyleCYouPage';

/** A visible group of white cards, never a disclosure control or another navigation step. */
export default function SettingsSection({
  title, id, children,
}: { title: React.ReactNode; id: string; children: React.ReactNode }) {
  return <StyleCSection title={title} testID={`settings-section-${id}`}>{children}</StyleCSection>;
}
