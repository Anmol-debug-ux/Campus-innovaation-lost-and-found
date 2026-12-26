'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Bell,
  Compass,
  Home,
  LayoutGrid,
  PackageCheck,
  Search,
  SearchX,
  User,
  UserCircle2,
  X,
} from 'lucide-react';

const NAV_LINKS = [
  { href: '/', label: 'Overview', mobileLabel: 'Home', icon: Home },
  { href: '/explore', label: 'Explore', mobileLabel: 'Explore', icon: Compass },
  { href: '/report/lost', label: 'Lost', mobileLabel: 'Lost', icon: SearchX },
  { href: '/report/found', label: 'Found', mobileLabel: 'Found', icon: PackageCheck },
  { href: '/dashboard', label: 'Dashboard', mobileLabel: 'Dash', icon: UserCircle2 },
] as const;

export function Nav() {
  const pathname = usePathname();
  const router = useRouter();
  const [searchTerm, setSearchTerm] = useState('');
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  useEffect(() => {
    setPendingHref(null);
    setMobileSearchOpen(false);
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
    setMobileSearchOpen(false);
    if (pathname !== '/explore') setPendingHref('/explore');
    router.push(target);
  }

  const effectivePath = pendingHref ?? pathname;

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-navy/[0.05] bg-paper/90 backdrop-blur-md">
        {pendingHref && (
          <div aria-hidden="true" className="h-0.5 w-full overflow-hidden bg-amber-100">
            <div className="h-full w-1/2 animate-pulse rounded-full bg-gradient-to-r from-amber-400 via-orange-500 to-amber-400" />
          </div>
        )}
        <nav
          aria-label="Primary navigation"
          className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3.5 py-2.5 sm:px-6 md:py-3"
        >
          {/* Brand mark */}
          <Link
            href="/"
            prefetch={true}
            onClick={() => handleNavClick('/')}
            className="inline-flex shrink-0 items-center gap-2 font-display text-base font-extrabold tracking-tight text-navy sm:text-lg"
          >
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-xl bg-navy text-white shadow-sm">
              <LayoutGrid size={14} className="text-amber-400" />
            </span>
            <span>
              lost<span className="text-amber-500">link</span>
            </span>
          </Link>

          {/* Desktop floating pill navigation */}
          <div className="hidden items-center justify-center gap-1 rounded-full border border-navy/[0.06] bg-white p-1 shadow-pill md:flex">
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
                  className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${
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
          <div className="flex items-center gap-1.5 sm:gap-2">
            {/* Desktop inline search */}
            <form
              onSubmit={onSearch}
              className="hidden items-center gap-2 rounded-full border border-navy/[0.06] bg-white px-3 py-1.5 shadow-pill lg:flex"
            >
              <Search size={14} className="text-slate-400" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search items…"
                aria-label="Search campus items"
                className="w-28 bg-transparent text-xs text-navy placeholder:text-slate-400 outline-none transition-all focus:w-40"
              />
            </form>

            {/* Mobile/tablet expandable search trigger */}
            <button
              type="button"
              onClick={() => setMobileSearchOpen((v) => !v)}
              aria-label={mobileSearchOpen ? 'Close search' : 'Search campus items'}
              aria-expanded={mobileSearchOpen}
              className="inline-flex h-10 w-10 touch-manipulation items-center justify-center rounded-full border border-navy/[0.06] bg-white text-slate-600 shadow-pill transition active:scale-95 hover:border-amber-500/40 hover:text-amber-600 lg:hidden"
            >
              {mobileSearchOpen ? <X size={16} /> : <Search size={16} />}
            </button>

            <Link
              href="/notifications"
              prefetch={true}
              onClick={() => handleNavClick('/notifications')}
              aria-label="Notification Centre"
              className="inline-flex h-10 w-10 touch-manipulation items-center justify-center rounded-full border border-navy/[0.06] bg-white text-slate-600 shadow-pill transition active:scale-95 hover:border-amber-500/40 hover:text-amber-600 md:h-9 md:w-9"
            >
              <Bell size={16} />
            </Link>

            <Link
              href="/login/student"
              prefetch={true}
              onClick={() => handleNavClick('/login/student')}
              aria-label="Account and Login"
              className="inline-flex h-10 touch-manipulation items-center gap-1.5 rounded-full border border-navy/[0.06] bg-white px-2.5 text-xs font-semibold text-navy shadow-pill transition active:scale-95 hover:border-amber-500/40 md:h-9 md:px-3"
            >
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-amber-100 text-amber-700 md:h-5 md:w-5">
                <User size={13} />
              </span>
              <span className="hidden sm:inline">Account</span>
            </Link>
          </div>
        </nav>

        {/* Mobile expandable search panel */}
        {mobileSearchOpen && (
          <div className="border-t border-navy/[0.05] bg-paper/95 px-3.5 py-2.5 lg:hidden">
            <form onSubmit={onSearch} className="mx-auto flex max-w-6xl items-center gap-2">
              <div className="relative flex-1">
                <Search
                  size={15}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="search"
                  autoFocus
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search lost or found items…"
                  aria-label="Search campus items"
                  className="field min-h-[42px] py-2 pl-9 pr-3 text-base sm:text-sm"
                />
              </div>
              <button type="submit" className="btn min-h-[42px] shrink-0 px-4 py-2 text-xs">
                Go
              </button>
            </form>
          </div>
        )}
      </header>

      {/* Native-app-style floating Bottom Tab Bar (mobile only) */}
      <nav
        aria-label="Mobile navigation"
        style={{ paddingBottom: 'max(0.35rem, env(safe-area-inset-bottom))' }}
        className="fixed inset-x-2.5 bottom-2 z-40 rounded-3xl border border-navy/[0.08] bg-white/95 px-1.5 pt-1.5 shadow-lift backdrop-blur-lg md:hidden"
      >
        <div className="grid grid-cols-5 items-center gap-0.5">
          {NAV_LINKS.map((link) => {
            const Icon = link.icon;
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
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-[48px] touch-manipulation flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-1.5 text-[10px] font-semibold transition active:scale-95 ${
                  active
                    ? 'bg-navy text-white shadow-sm'
                    : 'text-slate-500 hover:bg-paper hover:text-navy'
                }`}
              >
                <Icon size={17} strokeWidth={active ? 2.2 : 1.9} />
                <span className="truncate">{link.mobileLabel}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
