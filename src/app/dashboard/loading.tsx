export default function DashboardLoading() {
  return (
    <div className="wrap space-y-6 animate-pulse">
      <div className="h-28 rounded-3xl bg-white shadow-bento" />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="h-28 rounded-3xl bg-white shadow-bento" />
        <div className="h-28 rounded-3xl bg-white shadow-bento" />
        <div className="h-28 rounded-3xl bg-white shadow-bento" />
      </div>
      <div className="h-44 rounded-3xl bg-white shadow-bento" />
    </div>
  );
}
