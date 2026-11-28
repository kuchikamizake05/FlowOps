const bar = "rounded bg-surface-container motion-safe:animate-pulse";

export default function ExceptionDetailLoading() {
  return (
    <div
      role="status"
      aria-busy="true"
      className="mx-auto flex w-full max-w-[1440px] flex-col gap-space-lg"
    >
      <span className="sr-only">Memuat detail exception...</span>
      <div className={`h-5 w-48 ${bar}`} />

      <div className="flex flex-col gap-4 rounded-xl bg-surface-container-lowest p-space-lg shadow-sm">
        <div className="flex gap-2">
          <div className={`h-6 w-28 rounded-full ${bar}`} />
          <div className={`h-6 w-24 rounded-full ${bar}`} />
        </div>
        <div className={`h-8 w-72 max-w-full ${bar}`} />
        <div className={`h-4 w-96 max-w-full ${bar}`} />
        <div className="grid grid-cols-2 gap-4 border-t border-surface-container pt-4 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="flex flex-col gap-2">
              <div className={`h-3 w-24 ${bar}`} />
              <div className={`h-4 w-36 ${bar}`} />
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-space-lg lg:grid-cols-12">
        <div className="flex flex-col gap-space-lg lg:col-span-8">
          <div className="flex h-56 flex-col gap-3 rounded-xl bg-surface-container-lowest p-space-lg shadow-sm">
            <div className={`h-6 w-52 ${bar}`} />
            <div className={`h-4 w-80 max-w-full ${bar}`} />
            <div className={`h-16 w-full ${bar}`} />
          </div>
          <div className="flex h-48 flex-col gap-3 rounded-xl bg-surface-container-lowest p-space-lg shadow-sm">
            <div className={`h-6 w-44 ${bar}`} />
            <div className={`h-12 w-full ${bar}`} />
          </div>
        </div>
        <div className="flex h-72 flex-col gap-3 rounded-xl bg-surface-container-lowest p-space-lg shadow-sm lg:col-span-4">
          <div className={`h-6 w-44 ${bar}`} />
          <div className={`h-24 w-full ${bar}`} />
          <div className={`h-10 w-full ${bar}`} />
        </div>
      </div>
    </div>
  );
}
