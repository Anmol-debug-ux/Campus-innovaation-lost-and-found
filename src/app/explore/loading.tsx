export default function ExploreLoading() {
  return (
    <div className="wrap space-y-6 animate-pulse">
      <div className="h-24 rounded-3xl bg-white shadow-bento" />
      <div className="h-28 rounded-3xl bg-white shadow-bento" />
      <div className="grid gap-4 sm:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-32 rounded-3xl bg-white shadow-bento" />
        ))}
      </div>
    </div>
  );
}
