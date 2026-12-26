'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Bell, LayoutGrid, Search, User } from 'lucide-react';

const NAV_LINKS = [
  { href: '/', label: 'Overview' },
  { href: '/explore', label: 'Explore' },
  { href: '/report/lost', label: 'Lost' },
  { href: '/report/found', label: 'Found' },
  { href: '/dashboard', label: 'Dashboard' },
] as const;

export function Nav() {
  const pathname = usePathname();
  const router = useRouter();
  const [searchTerm, setSearchTerm] = useState('');
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  useEffect(() => {
    if (!pendingHref) return;
    const t = setTimeout(() => setPendingHref(null), 6000);
    return () => clearTimeout(t);
  }, [pendingHref]);

  function handleNavClick(href: string) {
    if (href !== pathname) setPendingHref(href);
  }

  function onSearch(e: FormEvent) {
    e.preventDefault();
    const q = searchTerm.trim();
    const target = q ? `/explore?q=${encodeURIComponent(q)}` : '/explore';
    if (pathname !== '/explore') setPendingHref('/explore');
    router.push(target);
  }

  const effectivePath = pendingHref ?? pathname;

  return (
    <header className="sticky top-0 z-40 border-b border-navy/[0.05] bg-paper/85 backdrop-blur-md">
      {pendingHref && (
        <div
          aria-hidden="true"
          className="h-0.5 w-full overflow-hidden bg-amber-100"
        >
          <div className="h-full w-1/2 animate-pulse rounded-full bg-gradient-to-r from-amber-400 via-orange-500 to-amber-400" />
        </div>
      )}
      <nav
        aria-label="Primary navigation"
        className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6"
      >
        {/* Brand mark */}
        <Link
          href="/"
          prefetch={true}
          onClick={() => handleNavClick('/')}
          className="inline-flex items-center gap-2 font-display text-lg font-extrabold tracking-tight text-navy"
        >
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-xl bg-navy text-white shadow-sm">
            <LayoutGrid size={14} className="text-amber-400" />
          </span>
          <span>
            lost<span className="text-amber-500">link</span>
          </span>
        </Link>

        {/* Floating pill navigation (center) */}
        <div className="order-3 flex w-full items-center justify-center gap-1 overflow-x-auto rounded-full border border-navy/[0.06] bg-white p-1 shadow-pill sm:order-2 sm:w-auto">
          {NAV_LINKS.map((link) => {
            const active =
              link.href === '/'
                ? effectivePath === '/'
                : effectivePath === link.href || effectivePath.startsWith(`${link.href}/`);
            return (
              <Link
                key={link.href}
                href={link.href}
                prefetch={true}
                onClick={() => handleNavClick(link.href)}
                className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition sm:text-sm ${
                  active
                    ? 'bg-navy text-white shadow-sm'
                    : 'text-slate-600 hover:bg-paper hover:text-navy'
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </div>

        {/* Right utility cluster */}
        <div className="order-2 flex items-center gap-2 sm:order-3">
          <form
            onSubmit={onSearch}
            className="hidden items-center gap-2 rounded-full border border-navy/[0.06] bg-white px-3 py-1.5 shadow-pill md:flex"
          >
            <Search size={14} className="text-slate-400" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search items…"
              aria-label="Search campus items"
              className="w-28 bg-transparent text-xs text-navy placeholder:text-slate-400 outline-none focus:w-40 transition-all"
            />
          </form>

          <Link
            href="/notifications"
            prefetch={true}
            onClick={() => handleNavClick('/notifications')}
            aria-label="Notification Centre"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-navy/[0.06] bg-white text-slate-600 shadow-pill transition hover:border-amber-500/40 hover:text-amber-600"
          >
            <Bell size={15} />
          </Link>

          <Link
            href="/login/student"
            prefetch={true}
            onClick={() => handleNavClick('/login/student')}
            aria-label="Account and Login"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-navy/[0.06] bg-white px-3 text-xs font-semibold text-navy shadow-pill transition hover:border-amber-500/40"
          >
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-amber-100 text-amber-700">
              <User size={12} />
            </span>
            <span className="hidden sm:inline">Account</span>
          </Link>
        </div>
      </nav>
    </header>
  );
}
