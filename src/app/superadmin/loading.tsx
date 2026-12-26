export default function SuperAdminLoading() {
  return (
    <div className="wrap space-y-6 animate-pulse">
      <div className="h-28 rounded-3xl bg-white shadow-bento" />
      <div className="flex gap-2">
        <div className="h-9 w-28 rounded-full bg-white shadow-pill" />
        <div className="h-9 w-28 rounded-full bg-white shadow-pill" />
        <div className="h-9 w-28 rounded-full bg-white shadow-pill" />
      </div>
      <div className="h-72 rounded-3xl bg-white shadow-bento" />
    </div>
  );
}
