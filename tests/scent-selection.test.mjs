import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectScents } from '../lib/scent-selection.ts';

test('maps the four memory stages to four numbered channels', () => {
  assert.deepEqual(selectScents({season:'Autumn',place:'garden',scent:'wet soil',details:'evening light'}).channels, [3,6,7,10]);
  assert.deepEqual(selectScents({season:'Spring',place:'室内厨房',scent:'塑料',details:'白天'}).channels, [1,5,8,9]);
});
test('unclear and conflicting descriptions remain unresolved until selected', () => {
  const memory = {season:'Winter',place:'somewhere',scent:'rain and plastic',details:''};
  assert.deepEqual(selectScents(memory).channels, [4,null,null,null]);
  assert.deepEqual(selectScents(memory,{place:'second',scent:'first',time:'second'}).channels, [4,6,7,10]);
});
