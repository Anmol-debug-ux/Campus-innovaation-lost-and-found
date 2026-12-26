import Link from 'next/link';

const NAV_LINKS = [
  { href: '/explore', label: 'Explore' },
  { href: '/report/lost', label: 'Report lost' },
  { href: '/report/found', label: 'Report found' },
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/login/student', label: 'Log in' },
] as const;

export function Nav() {
  return (
    <header className="bg-navy text-white">
      <nav
        aria-label="Primary navigation"
        className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-4"
      >
        <Link href="/" className="mr-auto font-display text-xl font-extrabold tracking-tight">
          Lost<span className="text-cyan">Link</span>
        </Link>
        {NAV_LINKS.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className="text-sm font-medium text-white/90 transition hover:text-cyan"
          >
            {link.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
