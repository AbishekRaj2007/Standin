'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { getJson, type Meta } from '@/lib/client';

const LINKS = [
  { href: '/', label: 'Sessions' },
  { href: '/new', label: 'New run' },
  { href: '/setup', label: 'Setup' },
];

export function Nav() {
  const pathname = usePathname();
  const [running, setRunning] = useState<Meta['running']>(null);

  useEffect(() => {
    let alive = true;
    const poll = () =>
      getJson<Meta>('/api/meta')
        .then((m) => alive && setRunning(m.running))
        .catch(() => {});
    poll();
    const t = setInterval(poll, 5000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [pathname]);

  return (
    <header className="bar">
      <Link className="brand" href="/">
        <span className="logo" aria-hidden="true" />
        Standin
      </Link>
      <nav>
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} aria-current={pathname === l.href ? 'page' : undefined}>
            {l.label}
          </Link>
        ))}
      </nav>
      {running && !pathname.startsWith('/runs/') && (
        <Link className="live-pill" href={`/runs/${running.id}`}>
          Run in progress
        </Link>
      )}
    </header>
  );
}
