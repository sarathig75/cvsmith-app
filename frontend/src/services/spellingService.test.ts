import { beforeEach, describe, expect, it } from 'vitest';
import { checkSpelling, fixWord, keepWord } from './spellingService';
import { apiError, mockHttp } from '../test/mockHttp';

beforeEach(() => sessionStorage.clear());

describe('fixWord', () => {
  it('replaces a whole word everywhere in the text, and nothing inside another word', () => {
    expect(fixWord('Managment and managment, Managments', 'Managment', 'Management')).toBe('Management and managment, Managments');
    expect(fixWord('Recieved it. Recieved again', 'Recieved', 'Received')).toBe('Received it. Received again');
    expect(fixWord('C++ and a.b', 'a.b', 'x.y')).toBe('C++ and x.y');
  });
});

describe('checkSpelling', () => {
  it('sends the filled texts in batches of 40 and gathers the issues', async () => {
    const calls = mockHttp((req) => ({ status: 200, data: { issues: [{ id: (req.data as { items: { id: string }[] }).items[0].id, wrong: 'a', right: 'b' }] } }));
    const items = Array.from({ length: 85 }, (_, i) => ({ id: `i${i}`, text: i === 3 ? '   ' : `text ${i}` }));
    const issues = await checkSpelling(items);
    expect(calls.filter((c) => c.url === '/api/spelling/check').map((c) => (c.data as { items: unknown[] }).items.length)).toEqual([40, 40, 4]);
    expect(issues).toHaveLength(3);
  });

  it('gives no issues when the check fails, so a save is never blocked', async () => {
    mockHttp(() => apiError(503, 'SPELLING_UNAVAILABLE'));
    expect(await checkSpelling([{ id: 'a', text: 'Managment' }])).toEqual([]);
  });

  it('does not ask again about a word the user chose to keep as typed (case does not matter)', async () => {
    mockHttp(() => ({ status: 200, data: { issues: [{ id: 'a', wrong: 'Pega', right: 'Pager' }, { id: 'a', wrong: 'Managment', right: 'Management' }] } }));
    expect((await checkSpelling([{ id: 'a', text: 'Pega Managment' }])).map((i) => i.wrong)).toEqual(['Pega', 'Managment']);
    keepWord('PEGA');
    expect((await checkSpelling([{ id: 'a', text: 'Pega Managment' }])).map((i) => i.wrong)).toEqual(['Managment']);
  });
});
