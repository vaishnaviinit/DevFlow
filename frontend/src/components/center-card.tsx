import { Logo } from "./ui";

// A single card in the middle of a dark page, for the small account screens.
export function CenterCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-8 bg-night p-5">
      <Logo light />
      <div className="w-full max-w-md rounded-2xl bg-card p-8">
        <h1 className="mb-4 font-display text-2xl font-semibold">{title}</h1>
        {children}
      </div>
    </main>
  );
}
