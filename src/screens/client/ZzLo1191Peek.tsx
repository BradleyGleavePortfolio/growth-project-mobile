import React from 'react';
import { TextInput } from 'react-native';
import { communityApi } from '../../api/communityApi';
export const Peek = () => <TextInput onSubmitEditing={() => communityApi.createPost('x' as never, {} as never)} onLayout={() => communityApi.listPosts('x' as never)} />;
