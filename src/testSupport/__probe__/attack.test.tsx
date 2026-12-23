import React from 'react';
import { FlatList, Image, ScrollView, Text, TextInput, View } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { Ionicons } from '@expo/vector-icons';
import { Skeleton } from '../../ui/skeletons/Skeleton';
import { onPhone, type Part } from '../phoneScreen';

jest.setTimeout(120000);
const P = { width: 390, height: 844, fontScale: 1 };
const say = (name: string, f: () => unknown) => { let out: unknown; try { out = f(); } catch (e) { out = `STOP ${(e as Error).message.split('\n')[0]}`; } require('fs').writeSync(2, `\nATK ${name}: ${JSON.stringify(out)}\n`); };
const raw = (tree: Part[], phone: object = {}) => onPhone(tree, { ...P, ...phone }).slice(1).map((p) => [p.part.type, p.x, p.y, p.width, p.height]);
const draw = async (page: React.ReactElement) => { const s = await render(page); const t = screen.toJSON() as unknown as Part; await s.unmount(); return t; };
const T = { fontFamily: 'Inter_400Regular', fontSize: 20.48, lineHeight: 20 };
const box = (h: number) => <View style={{ height: h }} />;

it('attacks', async () => {
  const pages: Array<[string, React.ReactElement, object?]> = [
    ['skeleton 200x16 then a box', <View><Skeleton width={200} height={16} />{box(5)}</View>],
    ['image from the net, source in a list with both sizes', <View style={{ alignItems: 'flex-start' }}><Image source={[{ uri: 'https://example.com/a.png', width: 40, height: 30 }]} />{box(5)}</View>],
    ['image by src', <View><Image src="https://example.com/a.png" />{box(5)}</View>],
    ['twenty rows of a FlatList', <FlatList data={Array.from({ length: 20 }, (_, i) => i)} keyExtractor={String} renderItem={() => box(50)} ListFooterComponent={box(7)} />],
    ['one letter in a font that is not there', <View style={{ alignItems: 'flex-start' }}><Text style={{ ...T, fontFamily: 'Inter-SemiBold' }}>1</Text></View>],
    ['icon 24', <View style={{ alignItems: 'flex-start' }}><Ionicons name="close" size={24} /></View>],
    ['large word, then a new line with small words, no lineHeight', <View><Text style={{ fontFamily: 'Inter_400Regular', fontSize: 40 }}>mm{'\n'}<Text style={{ fontSize: 10 }}>mm mm{'\n'}mm</Text></Text></View>],
    ['empty field without words', <View style={{ flexDirection: 'row' }}><TextInput style={T} value="" />{box(5)}</View>],
    ['value empty, defaultValue given', <View style={{ flexDirection: 'row' }}><TextInput style={T} value="" defaultValue="mm mm" placeholder="m" /></View>],
    ['capitals inside a capitalized word', <View style={{ flexDirection: 'row' }}><Text style={{ ...T, textTransform: 'capitalize' }}>TGP</Text></View>],
    ['lowercase', <View style={{ flexDirection: 'row' }}><Text style={{ ...T, textTransform: 'lowercase' }}>MM</Text></View>],
    ['scroll with sticky head', <ScrollView stickyHeaderIndices={[0]} contentContainerStyle={{ padding: 10 }}>{box(5)}{box(6)}</ScrollView>],
    ['tab', <View style={{ flexDirection: 'row' }}><Text style={T}>{'m\tm'}</Text></View>],
    ['zero width space', <View style={{ flexDirection: 'row' }}><Text style={T}>{'m\u200Bm'}</Text></View>],
    ['NaN width', <View style={{ width: NaN, height: 5 }} />],
    ['minus gap', <View style={{ marginTop: -5, height: 5 }} />],
    ['hidden second line, held to one', <View style={{ flexDirection: 'row' }}><Text numberOfLines={1} style={T}>{'mm\nmm mm mm mm mm mm mm mm mm mm mm mm'}</Text></View>],
  ];
  for (const [name, page] of pages) { const tree = await draw(page); say(name, () => raw([tree])); }
  const txt: Part = { type: 'Text', props: { style: T }, children: ['mm'] };
  say('a ScrollView of the suite with a Text right in it: its padding', () => raw([{ type: 'RCTScrollView', props: { contentContainerStyle: { padding: 16 } }, children: [txt] }]));
  say('a ScrollView of the suite with two boxes right in it: its gap', () => raw([{ type: 'ScrollView', props: { contentContainerStyle: { gap: 16 } }, children: [{ type: 'View', props: { style: { height: 5 } }, children: null }, { type: 'View', props: { style: { height: 5 } }, children: null }] }]));
  say('a tree in a list', () => raw([[txt, txt] as unknown as Part]));
  say('View with width and height props', () => raw([{ type: 'View', props: { width: 200, height: 16 }, children: null }]));
});
