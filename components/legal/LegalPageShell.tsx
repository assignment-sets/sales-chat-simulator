import React from "react";
import {
  StickyDocShell,
  type DocNavGroup,
} from "@/components/public/StickyDocShell";
import type { DocSectionAnchor } from "@/components/public/DocTocNav";

interface LegalPageShellProps {
  title: string;
  subtitle: string;
  lastUpdated?: string;
  sections?: DocSectionAnchor[];
  navGroup?: DocNavGroup;
  currentPath?: string;
  children: React.ReactNode;
}

export function LegalPageShell({
  title,
  subtitle,
  lastUpdated,
  sections,
  navGroup = "legal",
  currentPath,
  children,
}: LegalPageShellProps) {
  return (
    <StickyDocShell
      title={title}
      subtitle={subtitle}
      lastUpdated={lastUpdated}
      sections={sections}
      navGroup={navGroup}
      currentPath={currentPath}
    >
      {children}
    </StickyDocShell>
  );
}
