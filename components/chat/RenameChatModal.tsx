"use client";

import React, { useState, useEffect } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { Modal } from "@/components/ui/Modal";
import { notify } from "@/lib/toast";

export interface RenameChatModalProps {
  isOpen: boolean;
  onClose: () => void;
  chatId: string;
  initialProductName: string;
  initialProductDescription?: string;
  onSuccess?: (updated: {
    productName: string;
    productDescription?: string;
  }) => void;
}

const RENAME_CHAT_FORM_ID = "rename-chat-dialog-form";

export function RenameChatModal({
  isOpen,
  onClose,
  chatId,
  initialProductName,
  initialProductDescription = "",
  onSuccess,
}: RenameChatModalProps) {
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
    const trimmedName = productName.trim();
    if (!trimmedName) {
      notify.error("Product name cannot be empty");
      return;
    }
    if (trimmedName.length > 120) {
      notify.error("Product name must be 120 characters or fewer");
      return;
    }
    if (productDescription.length > 2000) {
      notify.error("Pitch context must be 2000 characters or fewer");
      return;
    }

    try {
      setIsLoading(true);
      const res = await fetch(`/api/chats/${chatId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          product_name: trimmedName,
          product_description: productDescription.trim() || undefined,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to update simulation");
      }

      const json = await res.json();
      notify.success("Simulation updated");
      onSuccess?.({
        productName: json.chat?.product_name || trimmedName,
        productDescription:
          json.chat?.product_description || productDescription.trim(),
      });
      onClose();
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : "Failed to update simulation"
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
      title="Edit Simulation"
      titleId="rename-chat-dialog-title"
      description="Update the product name or pitch policies for this practice session."
      icon={<Pencil size={18} strokeWidth={1.75} absoluteStrokeWidth />}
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
            form={RENAME_CHAT_FORM_ID}
            size="sm"
            isLoading={isLoading}
          >
            Save Changes
          </Button>
        </>
      }
    >
      <form
        id={RENAME_CHAT_FORM_ID}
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
          autoFocus
        />

        <Textarea
          label="Pitch, Pricing & Context"
          placeholder="e.g. $99/mo B2B CRM. Common objections: pricing and migration time."
          value={productDescription}
          onChange={(e) => setProductDescription(e.target.value)}
          maxLength={2000}
          rows={5}
        />
      </form>
    </Modal>
  );
}
