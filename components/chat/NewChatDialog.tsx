"use client";

import React, { useState, useEffect } from "react";
import { MessageSquarePlus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { Modal } from "@/components/ui/Modal";
import { notify } from "@/lib/toast";

export interface NewChatDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: {
    productName: string;
    productDescription: string;
  }) => Promise<void>;
  initialProductName?: string;
  initialProductDescription?: string;
}

const NEW_CHAT_FORM_ID = "new-chat-dialog-form";

export function NewChatDialog({
  isOpen,
  onClose,
  onSubmit,
  initialProductName = "",
  initialProductDescription = "",
}: NewChatDialogProps) {
  const [productName, setProductName] = useState(initialProductName);
  const [productDescription, setProductDescription] = useState(
    initialProductDescription
  );
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setProductName(initialProductName);
      setProductDescription(initialProductDescription);
    }
  }, [isOpen, initialProductName, initialProductDescription]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productName.trim() || !productDescription.trim()) {
      notify.error("Please enter both product name and context");
      return;
    }

    try {
      setIsLoading(true);
      await onSubmit({
        productName: productName.trim(),
        productDescription: productDescription.trim(),
      });
      setProductName("");
      setProductDescription("");
      onClose();
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : "Failed to create simulation"
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="md"
      title="New Simulation"
      titleId="new-chat-dialog-title"
      description="Enter what you are pitching to start the practice session."
      icon={
        <MessageSquarePlus size={18} strokeWidth={1.75} absoluteStrokeWidth />
      }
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
            form={NEW_CHAT_FORM_ID}
            size="sm"
            isLoading={isLoading}
            className="!bg-[var(--accent-solid)] hover:!bg-[var(--accent-solid-hover)] !text-[var(--accent-on-solid)] active:scale-[0.985]"
          >
            Start Simulation
          </Button>
        </>
      }
    >
      <form
        id={NEW_CHAT_FORM_ID}
        onSubmit={handleSubmit}
        className="flex flex-col gap-4"
      >
        <Input
          label="Product or Service"
          placeholder="e.g. Acme CRM"
          value={productName}
          onChange={(e) => setProductName(e.target.value)}
          maxLength={120}
          required
        />

        <Textarea
          label="Context & Common Objections"
          placeholder="e.g. $99/mo B2B CRM. Common objections: pricing and migration time."
          value={productDescription}
          onChange={(e) => setProductDescription(e.target.value)}
          maxLength={2000}
          rows={4}
          required
        />
      </form>
    </Modal>
  );
}
