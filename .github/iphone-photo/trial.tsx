// Throwaway, never merged. A tiny page that runs every call between the picker and the upload alone, with a time limit, and writes what came back.
import 'react-native-get-random-values';
import { registerRootComponent } from 'expo';
import React, { useEffect, useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import * as fs from 'expo-file-system/legacy';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { makeSmall, pickFromLibrary, pickSquare, writeAnew } from '../src/services/chatPhotos';

const DIR = `${fs.documentDirectory}trial/`;
const PICKED = `${fs.cacheDirectory}ImagePicker/`;
type Plan = { phase: string; rounds: number; budget: number; limit: number; files: string[]; busy?: boolean; picker?: boolean };
let lines: string[] = [];
let dirty = false;
let phase = '';
const at = () => new Date().toISOString().slice(11, 23);
const say = (...x: unknown[]) => { const l = `${at()} ${phase} ${x.join(' ')}`; lines.push(l); dirty = true; console.log('TRIAL ' + l); };
const flush = async () => { for (;;) { if (dirty) { dirty = false; await fs.writeAsStringAsync(`${DIR}${phase || 'start'}.log`, lines.join('\n') + '\n').catch((e) => console.log('TRIAL log not written ' + e)); } await new Promise((r) => setTimeout(r, 500)); } };
const NO = new Error('no answer');
let limit = 20000;
let waitingFor = '';

async function timed<T>(name: string, f: () => T | Promise<T>, show: (x: T) => string = () => ''): Promise<T> {
  const t = performance.now();
  let end: ReturnType<typeof setTimeout> | undefined;
  waitingFor = name;
  const slow = setTimeout(() => say('WAITING', name), 4000);
  try {
    const r = await Promise.race([Promise.resolve().then(f), new Promise<never>((_, no) => { end = setTimeout(() => no(NO), limit); })]);
    say('STEP', name, 'answered in', Math.round(performance.now() - t), 'ms', show(r));
    return r;
  } catch (e) {
    if (e === NO) say('STEP', name, 'NO ANSWER in', limit, 'ms');
    else say('STEP', name, 'error after', Math.round(performance.now() - t), 'ms:', String((e as Error)?.message ?? e).replace(/\s+/g, ' ').slice(0, 240));
    throw e;
  } finally { clearTimeout(slow); clearTimeout(end); }
}
const size = (x: { width: number; height: number }) => `${x.width}x${x.height}`;
let n = 0;
async function asPicked(file: string): Promise<string> {
  const to = `${PICKED}${Date.now()}-${(n += 1)}.${file.split('.').pop()}`;
  await fs.makeDirectoryAsync(PICKED, { intermediates: true }).catch(() => undefined);
  await fs.copyAsync({ from: DIR + file, to });
  return to;
}
async function chain(file: string) {
  const open: Array<{ release: () => void }> = [];
  const use = <T extends { release: () => void }>(x: T) => { open.push(x); return x; };
  try {
    const from = await timed(`${file} copyAsync-in`, () => asPicked(file));
    await timed(`${file} getInfoAsync`, () => fs.getInfoAsync(from), (i) => `${i.exists}`);
    const work = use(await timed(`${file} manipulate`, () => ImageManipulator.manipulate(from)));
    const one = use(await timed(`${file} renderAsync`, () => work.renderAsync(), size));
    const side = Math.min(one.width, one.height);
    const two = use(await timed(`${file} crop+renderAsync`, () => work.crop({ originX: Math.floor((one.width - side) / 2), originY: Math.floor((one.height - side) / 2), width: side, height: side }).renderAsync(), size));
    const three = use(await timed(`${file} resize+renderAsync`, () => work.resize({ width: 800 }).renderAsync(), size));
    const made = await timed(`${file} saveAsync`, () => three.saveAsync({ compress: 0.75, format: SaveFormat.JPEG }), size);
    await timed(`${file} copyAsync-out`, () => fs.copyAsync({ from: made.uri, to: `${fs.cacheDirectory}out.jpg` }));
    await fs.deleteAsync(`${fs.cacheDirectory}out.jpg`, { idempotent: true }); await fs.deleteAsync(made.uri, { idempotent: true }); await fs.deleteAsync(from, { idempotent: true });
    void two;
  } finally { open.forEach((x) => x.release()); }
}
async function run(plan: Plan) {
  phase = plan.phase; limit = plan.limit;
  const over = Date.now() + plan.budget;
  say('BEGIN', JSON.stringify(plan));
  if (plan.busy) setInterval(() => { const t = performance.now(); while (performance.now() - t < 12); }, 16);
  for (let r = 1; r <= plan.rounds && Date.now() < over; r += 1) {
    for (const file of plan.files) {
      if (Date.now() > over) break;
      await chain(file).catch(() => undefined);
      await timed(`${file} writeAnew`, async () => writeAnew(await asPicked(file), 800, true), (x) => (x ? size(x) : 'null: this picture cannot be used')).catch(() => undefined);
      await timed(`${file} makeSmall`, async () => makeSmall('trial', await asPicked(file)), (x) => (x ? `${size(x)} ${x.size} bytes` : 'null: this picture cannot be used')).catch(() => undefined);
    }
    say('ROUND', r);
  }
  say('DONE');
}

function Page() {
  const [text, setText] = useState('ready');
  useEffect(() => {
    void flush();
    fs.readAsStringAsync(`${DIR}plan.json`).then(JSON.parse).then((plan: Plan) => { if (plan.picker) { phase = plan.phase; limit = plan.limit; say('BEGIN picker'); } else void run(plan); }).catch((e) => say('no plan', e));
    const t = setInterval(() => { if (!/^RESULT/.test(lines.at(-1) ?? '')) setText(lines.at(-1)?.slice(0, 200) ?? ''); }, 500);
    return () => clearInterval(t);
  }, []);
  const pick = (what: 'profile' | 'chat') => async () => {
    setText('picking');
    try {
      const from = what === 'profile' ? await pickSquare() : (await pickFromLibrary(1))[0];
      if (!from) { say('PICKED', what, 'nothing'); setText('RESULT nothing'); return; }
      const info = await fs.getInfoAsync(from);
      say('PICKED', what, from.slice(from.indexOf('/Caches')), info.exists ? info.size : 'gone');
      const made = await timed(`picked ${what}`, () => (what === 'profile' ? writeAnew(from, 800, true) : makeSmall('trial', from)), (x) => (x ? size(x) : 'null: this picture cannot be used'));
      setText(`RESULT ${what} ${made ? size(made) : 'null'}`);
    } catch (e) { say('PICKED', what, 'failed', e); setText(`RESULT ${what} ${e}`); }
  };
  return (
    <ScrollView contentContainerStyle={{ paddingTop: 120, padding: 24, gap: 24 }}>
      <Text testID="state" accessibilityLabel={`state ${text}`}>{text}</Text>
      {(['profile', 'chat'] as const).map((what) => <TouchableOpacity key={what} testID={`pick-${what}`} accessibilityRole="button" accessibilityLabel={`pick-${what}`} onPress={pick(what)} style={{ padding: 20, backgroundColor: '#dde' }}><Text>{what}</Text></TouchableOpacity>)}
      <View />
    </ScrollView>
  );
}
registerRootComponent(Page);
