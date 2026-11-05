import { shareOut } from './shareOut';

const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);

describe('shareOut', () => {
  it('makes the parts add up to the total the score really goes up by', () => {
    // 5.5 + 4 = 9.5: the score goes up by 9 or 10, never by the 6 + 4 that rounding each part gives
    const raw = { A6: 5.5, A8: 4 };
    expect(sum(shareOut(raw, 10))).toBe(10);
    expect(sum(shareOut(raw, 9))).toBe(9);
  });

  it('keeps whole parts as they are and gives the extra points to the largest remainders', () => {
    expect(shareOut({ A9: 5, A10: 4, A6: 5.5, A8: 4.4 }, 19)).toEqual({ A9: 5, A10: 4, A6: 6, A8: 4 });
    expect(shareOut({ A9: 5, A10: 4 }, 9)).toEqual({ A9: 5, A10: 4 });
  });

  it('never adds to a part that has nothing to round', () => {
    expect(shareOut({ A1: 0, A2: 2.5 }, 5)).toEqual({ A1: 0, A2: 3 });
  });
});
