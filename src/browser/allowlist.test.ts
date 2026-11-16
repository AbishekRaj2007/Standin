import { describe, expect, it } from 'vitest';
import { isAllowedUrl } from './allowlist.js';

describe('allowlist', () => {
  it('allows localhost by default', () => {
    expect(isAllowedUrl('http://localhost:4100/x')).toBe(true);
    expect(isAllowedUrl('http://127.0.0.1:3000')).toBe(true);
    expect(isAllowedUrl('http://[::1]:3000')).toBe(true);
    expect(isAllowedUrl('http://app.localhost')).toBe(true);
  });
  it('blocks other hosts by default', () => {
    expect(isAllowedUrl('https://example.com/')).toBe(false);
    expect(isAllowedUrl('file:///etc/passwd')).toBe(false);
    expect(isAllowedUrl('not a url')).toBe(false);
  });
  it('allows hosts and origins named in config', () => {
    expect(isAllowedUrl('https://staging.example.com/a', ['staging.example.com'])).toBe(true);
    expect(isAllowedUrl('https://staging.example.com/a', ['https://staging.example.com'])).toBe(
      true,
    );
    expect(isAllowedUrl('http://staging.example.com/a', ['https://staging.example.com'])).toBe(
      false,
    );
    expect(isAllowedUrl('https://evil.com', ['staging.example.com'])).toBe(false);
  });
});
