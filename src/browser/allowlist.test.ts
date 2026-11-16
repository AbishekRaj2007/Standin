import { describe, expect, it } from 'vitest';
import { isAllowedNavigation, isAllowedResource, isAllowedUrl } from './allowlist.js';

describe('navigation policy', () => {
  it('always allows localhost', () => {
    expect(isAllowedNavigation('http://localhost:4100/x')).toBe(true);
    expect(isAllowedNavigation('http://127.0.0.1:3000')).toBe(true);
    expect(isAllowedNavigation('http://[::1]:3000')).toBe(true);
    expect(isAllowedNavigation('http://app.localhost')).toBe(true);
  });

  it('allows the target site, its www twin and its own subdomains', () => {
    const target = 'https://gremlo.vercel.app/';
    expect(isAllowedNavigation('https://gremlo.vercel.app/signup', { target })).toBe(true);
    expect(isAllowedNavigation('https://www.gremlo.vercel.app/', { target })).toBe(true);
    expect(isAllowedNavigation('https://api.gremlo.vercel.app/x', { target })).toBe(true);
    const www = 'https://www.example.com';
    expect(isAllowedNavigation('https://example.com/a', { target: www })).toBe(true);
  });

  it('never allows a whole shared domain or another site', () => {
    const target = 'https://gremlo.vercel.app/';
    expect(isAllowedNavigation('https://someone-else.vercel.app/', { target })).toBe(false);
    expect(isAllowedNavigation('https://example.com/', { target })).toBe(false);
    expect(isAllowedNavigation('https://gremlo.vercel.app.evil.com/', { target })).toBe(false);
  });

  it('allows hosts and origins named in config', () => {
    const allowed = ['accounts.example.com', 'https://pay.example.com'];
    expect(isAllowedNavigation('https://accounts.example.com/login', { allowed })).toBe(true);
    expect(isAllowedNavigation('https://pay.example.com/x', { allowed })).toBe(true);
    expect(isAllowedNavigation('http://pay.example.com/x', { allowed })).toBe(false);
  });

  it('refuses other schemes', () => {
    expect(isAllowedNavigation('file:///etc/passwd', { target: 'file:///etc' })).toBe(false);
    expect(isAllowedNavigation('not a url')).toBe(false);
  });

  it('isAllowedUrl keeps the no-target behaviour', () => {
    expect(isAllowedUrl('https://example.com/')).toBe(false);
    expect(isAllowedUrl('https://example.com/', ['example.com'])).toBe(true);
  });
});

describe('resource policy', () => {
  it('lets pages load scripts, fonts and API calls from any http(s) host', () => {
    expect(isAllowedResource('https://cdn.jsdelivr.net/npm/x.js')).toBe(true);
    expect(isAllowedResource('https://fonts.gstatic.com/a.woff2')).toBe(true);
    expect(isAllowedResource('data:image/png;base64,AAAA')).toBe(true);
    expect(isAllowedResource('file:///etc/passwd')).toBe(false);
  });
});
