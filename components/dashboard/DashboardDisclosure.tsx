import { useState, type ReactNode } from "react";
import { Collapsible, CollapsibleContent } from "@/components/ui/shadcn/collapsible";

/** Keep the grid track mounted so transitions-dev can animate both directions. */
export function DashboardDisclosure({ children, content }: {
  children: ReactNode;
  content: ReactNode;
}) {
  const [expanded, setExpanded] = useState<boolean | null>(null);
  const open = expanded === true;
  return (
    <Collapsible className="t-acc" open={open} onOpenChange={setExpanded} data-open={open}>
      {children}
      <CollapsibleContent forceMount inert={!open}>
        <div className="t-acc-panel">
          <div className="t-acc-panel-inner">
            {expanded !== null && content}
          </div>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
