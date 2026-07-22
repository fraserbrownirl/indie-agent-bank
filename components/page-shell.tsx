type PageShellProps = {
  title: string;
  description: string;
  children?: React.ReactNode;
};

export function PageShell({ title, description, children }: PageShellProps) {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10">
      <div className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight text-neutral-100">
          {title}
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-neutral-400">{description}</p>
      </div>
      {children ?? (
        <div className="rounded-xl border border-dashed border-neutral-800 bg-neutral-900/40 px-6 py-12 text-center text-sm text-neutral-500">
          Coming soon — this section will be wired to Dakota and Supabase.
        </div>
      )}
    </div>
  );
}
