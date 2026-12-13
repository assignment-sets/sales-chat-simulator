"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Building2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { notify } from "@/lib/toast";
import { Organization } from "@/lib/tenant";

export interface CreateOrgDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated?: (org: Organization) => void;
}

const CREATE_ORG_FORM_ID = "create-org-dialog-form";

export function CreateOrgDialog({
  isOpen,
  onClose,
  onCreated,
}: CreateOrgDialogProps) {
  const [name, setName] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      notify.error("Please enter an organization name");
      return;
    }

    try {
      setIsLoading(true);
      const res = await fetch("/api/organizations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: cleanName }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to create organization");
      }

      const { organization } = await res.json();
      notify.success(`Created "${cleanName}"`);
      setName("");
      onClose();
      if (onCreated) {
        onCreated(organization);
      } else {
        router.refresh();
      }
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : "Failed to create organization"
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="sm"
      title="New Organization"
      titleId="create-org-dialog-title"
      description="Create a shared workspace to collaborate with your sales team."
      icon={<Building2 size={18} strokeWidth={1.75} absoluteStrokeWidth />}
      showEscHint
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            disabled={isLoading}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form={CREATE_ORG_FORM_ID}
            size="sm"
            isLoading={isLoading}
          >
            Create Workspace
          </Button>
        </>
      }
    >
      <form
        id={CREATE_ORG_FORM_ID}
        onSubmit={handleSubmit}
        className="flex flex-col gap-4"
      >
        <Input
          label="Organization Name"
          placeholder="e.g. Acme Sales Team"
          value={name}
          onChange={(e) => setName(e.target.value)}
          disabled={isLoading}
          required
          autoFocus
        />
      </form>
    </Modal>
  );
}
