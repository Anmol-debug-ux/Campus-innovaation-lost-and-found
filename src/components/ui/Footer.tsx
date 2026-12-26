import Link from 'next/link';

export function Footer() {
  return (
    <footer className="mt-10 border-t border-navy/[0.06] bg-white/70 px-4 pt-8 pb-28 text-center text-xs text-slate-500 backdrop-blur-sm md:pb-8">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 sm:flex-row sm:text-left">
        <div>
          <p className="font-semibold text-navy">
            lost<span className="text-amber-500">link</span> — MMMUT Gorakhpur
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Madan Mohan Malaviya University of Technology · Private marks and exact residence spots are never published publicly.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-4 text-[11px] font-medium">
          <Link href="/explore" className="hover:text-navy">Explore</Link>
          <Link href="/report/lost" className="hover:text-navy">Report lost</Link>
          <Link href="/report/found" className="hover:text-navy">Report found</Link>
          <Link href="/login/admin" className="hover:text-navy">Admin</Link>
          <Link href="/login/superadmin" className="hover:text-navy">Super Admin</Link>
        </div>
      </div>
    </footer>
  );
}
