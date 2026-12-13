import { Loader } from "@/components/ui/Loader";

export default function Loading() {
  return (
    <div className="min-h-dvh w-full flex-1 flex items-center justify-center p-8 bg-[var(--surface-canvas)]">
      <Loader size="lg" label="Loading…" />
    </div>
  );
}
