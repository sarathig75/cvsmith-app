import { beforeEach, describe, expect, it } from 'vitest';
import { uploadCv } from './cvService';
import { mockHttp } from '../test/mockHttp';

describe('uploadCv', () => {
  beforeEach(() => sessionStorage.clear());

  it('forgets what the guide kept for the old file (Done, the starting score), but not anything else', async () => {
    mockHttp(() => ({ status: 201, data: { id: 'cv1' } }));
    sessionStorage.setItem('cvsmith-guide-done:cv1', JSON.stringify([{ id: 'jobs', title: 'Rewrite' }]));
    sessionStorage.setItem('cvsmith-score-start:cv1', '70');
    sessionStorage.setItem('unrelated', 'x');
    await uploadCv(new File(['%PDF-1.4'], 'new.pdf', { type: 'application/pdf' }));
    expect(sessionStorage.getItem('cvsmith-guide-done:cv1')).toBeNull();
    expect(sessionStorage.getItem('cvsmith-score-start:cv1')).toBeNull();
    expect(sessionStorage.getItem('unrelated')).toBe('x');
  });

  it('keeps it when the upload fails (the old CV is still the CV)', async () => {
    mockHttp(() => ({ status: 415, data: { error: { code: 'UNSUPPORTED_FILE_TYPE', message: 'no' } } }));
    sessionStorage.setItem('cvsmith-guide-done:cv1', '[]');
    await expect(uploadCv(new File(['x'], 'a.txt'))).rejects.toBeTruthy();
    expect(sessionStorage.getItem('cvsmith-guide-done:cv1')).toBe('[]');
  });
});
