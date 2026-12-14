import "./dashboard.css";
import { Loader } from "@/components/ui/Loader";

export default function DashboardLoading() {
  return (
    <div className="team-dashboard grid flex-1 place-items-center p-4 sm:p-6">
      <Loader size="lg" label="Loading team results…" />
    </div>
  );
}
