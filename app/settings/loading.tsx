import { Loader } from "@/components/ui/Loader";

export default function SettingsLoading() {
  return (
    <div className="flex-1 w-full flex items-center justify-center min-h-[50dvh]">
      <Loader size="md" label="Loading settings…" />
    </div>
  );
}
