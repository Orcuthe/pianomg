import { describe, expect, it } from 'vitest';
import { addPlayer, emptySave, parseSave } from '../src/index.js';

describe('armour left out of the sets', () => {
  it('becomes the nearest piece in the same tier, renamed', () => {
    const save = emptySave();
    const p = addPlayer(save, 'Ada');
    p.inventory.push({ id: 'x', blueprint: 'pauldrons', metal: 'bronze', quality: 'fine', edge: null, power: 9, made: 1, name: 'Fine Bronze pauldrons' } as never);
    const back = parseSave(JSON.parse(JSON.stringify(save)));
    expect(back.players[0]!.inventory.find((i) => i.id === 'x')).toMatchObject({ blueprint: 'breastplate', name: 'Fine Bronze breastplate' });
  });
});
