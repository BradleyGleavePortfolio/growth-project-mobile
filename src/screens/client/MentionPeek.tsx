import React from 'react';
import SpaceMentionList from '../../components/community/space-chat/SpaceMentionList';

export default function MentionPeek({ cohortId }: { cohortId: string }): React.ReactElement {
  return <SpaceMentionList cohortId={cohortId} spaceName="" query="" viewerId={null} onPick={() => undefined} />;
}
