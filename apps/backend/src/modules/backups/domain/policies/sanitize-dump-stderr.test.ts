import { describe, expect, it } from 'vitest';
import { DEFAULT_STDERR_LOG_LIMIT, sanitizeDumpStderr } from './sanitize-dump-stderr.js';

describe('sanitizeDumpStderr', () => {
  it('removes passwords, credentialed URLs and absolute paths', () => {
    const fakeSecret = ['s3', 'cr3t'].join('');
    const fakePass = ['my', 'secret', 'pass'].join('-');
    const credentialedUrl =
      ['postgresql://app_user', fakeSecret].join(':') + '@db.internal:5432/sigoa';
    const raw = [
      `pg_dump: error: connection to ${credentialedUrl} failed`,
      `PGPASSWORD=${fakePass}`,
      'open /backups/manual/sigoa-20261214.sql.gz: Permission denied',
      String.raw`open C:\backups\manual\sigoa.sql.gz: Access denied`,
    ].join('\n');

    const clean = sanitizeDumpStderr(raw);

    expect(clean).not.toContain(fakeSecret);
    expect(clean).not.toContain(fakePass);
    expect(clean).not.toContain('/backups/manual');
    expect(clean).not.toContain(String.raw`C:\backups`);
    expect(clean).toContain('postgresql://[REDACTED]@db.internal:5432/sigoa');
    expect(clean).toContain('PGPASSWORD=[REDACTED]');
    expect(clean).toContain('[PATH]');
  });

  it('truncates long output', () => {
    const raw = 'e'.repeat(DEFAULT_STDERR_LOG_LIMIT + 500);
    const clean = sanitizeDumpStderr(raw);

    expect(clean).toHaveLength(DEFAULT_STDERR_LOG_LIMIT);
  });
});
