import React from 'react';
import { Text } from 'react-native';
import { useSpaceMembers } from '../../components/community/space-chat/spaceMembers';

export default function MembersPeek({ cohortId }: { cohortId: string }): React.ReactElement {
  const q = useSpaceMembers(cohortId, true);
  return <Text>{(q.data?.pages ?? []).flatMap((p) => p.members).map((m) => m.display_name).join(', ')}</Text>;
}
