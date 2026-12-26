export default function ItemDetailLoading() {
  return (
    <div className="wrap space-y-6 animate-pulse">
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="h-80 rounded-3xl bg-white shadow-bento lg:col-span-5" />
        <div className="h-80 rounded-3xl bg-white shadow-bento lg:col-span-7" />
      </div>
      <div className="h-44 rounded-3xl bg-white shadow-bento" />
    </div>
  );
}
