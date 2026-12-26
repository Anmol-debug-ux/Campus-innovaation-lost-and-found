export default function Loading() {
  return (
    <div className="wrap space-y-6 animate-pulse">
      <div className="h-64 rounded-[2rem] bg-white shadow-bento" />
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="h-60 rounded-3xl bg-white shadow-bento lg:col-span-5" />
        <div className="grid gap-5 lg:col-span-3">
          <div className="h-28 rounded-3xl bg-white shadow-bento" />
          <div className="h-28 rounded-3xl bg-white shadow-bento" />
        </div>
        <div className="h-60 rounded-3xl bg-white shadow-bento lg:col-span-4" />
      </div>
    </div>
  );
}
