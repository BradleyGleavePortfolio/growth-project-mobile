/** SPEED-13: a full page of a chat is drawn in one go, so it opens on the newest message and does not run there from the oldest. */
import React, { useRef } from 'react';
import { FlatList, Text } from 'react-native';
import { render } from '@testing-library/react-native';
import { THREAD_PAGE } from '../../../components/messaging/threadPage';
import { useNewestInView } from '../keepInView';

const page = Array.from({ length: THREAD_PAGE }, (_, i) => `message ${i + 1}`);

function Chat() {
  const list = useRef<FlatList<string>>(null);
  const { keepPlace } = useNewestInView(list, true);
  return <FlatList ref={list} {...keepPlace} data={page} keyExtractor={(m) => m} renderItem={({ item }) => <Text>{item}</Text>} />;
}

it('the newest message is there in the first drawing', async () => {
  const r = await render(<Chat />);
  expect(r.getByText(`message ${THREAD_PAGE}`)).toBeTruthy();
});
