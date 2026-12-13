import { Loader } from "@/components/ui/Loader";

export default function PricingLoading() {
  return (
    <div className="flex-1 min-h-[60dvh] w-full flex items-center justify-center p-8 bg-[var(--surface-canvas)]">
      <Loader size="md" label="Loading plans & usage…" />
    </div>
  );
}
