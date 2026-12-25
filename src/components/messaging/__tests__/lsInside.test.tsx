/** Which cases of the suite fall when the button stands in the words: the reason, not only the count. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
it('inside', () => {
  const f = 'src/components/messaging/StyleBThread.tsx'; const was = readFileSync(f, 'utf8');
  const now = was.replace("{message.body}</Text>}\n    </Pressable>", "{message.body}</Text>}\n      {checkIn ? <CheckInGround color={c.theirs} inset={0} marked={false} onCheckIn={checkIn}>{null}</CheckInGround> : null}\n    </Pressable>").replace('marked={marked} onCheckIn={checkIn}>{bubble}', 'marked={marked} onCheckIn={undefined}>{bubble}');
  expect(now).not.toBe(was);
  writeFileSync(f, now);
  let out = '';
  try { const r = spawnSync('npx', ['jest', '--ci', 'src/components/messaging/__tests__/checkInButton.test.tsx', '-t', '22:'], { encoding: 'utf8', maxBuffer: 1 << 28 }); out = r.stdout + r.stderr; } finally { writeFileSync(f, was); }
  process.stderr.write(`\nLS-INSIDE ${[...new Set(out.split('\n').filter((l) => /^\s+● /.test(l)))].join(' || ')}\n${out.split('\n').filter((l) => /^\s+[-+] /.test(l)).map((l) => `LS-INSIDE ${l}`).slice(0, 12).join('\n')}\n`);
}, 300_000);
