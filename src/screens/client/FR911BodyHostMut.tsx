import React from 'react';
import OneToOneChat from '../../components/community/space-chat/one-to-one/OneToOneChat';

export default function FR911BodyHostMut(): React.ReactElement {
  return (
    <OneToOneChat chatKey="dm:t" messages={[]} pending={{ texts: [] }} viewer={{ id: 'me', name: 'Me', isCoach: false }} onSend={() => undefined} place="dm"
      list={{ hasNextPage: false, isFetchingNextPage: false, pageCount: 1, fetchNextPage: () => undefined }} />
  );
}
