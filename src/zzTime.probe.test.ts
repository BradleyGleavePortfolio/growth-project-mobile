import { matchLoggedFoods } from './utils/log/quickLog';
jest.mock('./services/api', () => ({ __esModule: true, default: {}, logApi: {}, foodApi: {} }));
it('time', () => {
  const many = Array.from({ length: 900 }, (_, i) => ({ id: i % 3 ? `f${i}` : `off_${i}`, name: `Food ${i}`, calories: 100 + i, protein: 10.5, carbs: 5, fat: 5 }));
  const took = ['food', 'food 89'].map((words) => { const from = performance.now(); matchLoggedFoods(words, many, [...many].reverse()); return (performance.now() - from).toFixed(0); });
  process.stderr.write(`TIME ${took.join(' and ')} ms\n`);
});
