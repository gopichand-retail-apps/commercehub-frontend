import { useState } from "react";
import { CommerceApiError, commerceApi, type OrderReceipt } from "@/lib/commerce-api";
import { useContent } from "@/lib/content-context";
import { errorMessage as resolveErrorMessage } from "@/lib/content-schema";

export function useOrderReceipt(sessionToken: string | null, onSessionExpired: () => void) {
  const { model, t } = useContent();
  const [ownedReceipt, setOwnedReceipt] = useState<{ order: OrderReceipt; token: string } | null>(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const activeReceipt = ownedReceipt?.token === sessionToken ? ownedReceipt : null;

  async function refresh() {
    if (!activeReceipt) return;
    setOpen(true);
    setLoading(true);
    setError("");
    try {
      const result = await commerceApi.order(activeReceipt.order.orderId, null, activeReceipt.token);
      setOwnedReceipt({ order: result.order, token: activeReceipt.token });
    } catch (failure) {
      if (failure instanceof CommerceApiError && failure.status === 401) {
        onSessionExpired();
      } else {
        setError(resolveErrorMessage(model, t, failure));
      }
    } finally {
      setLoading(false);
    }
  }

  return {
    current: activeReceipt?.order ?? null,
    available: Boolean(activeReceipt),
    open: open && Boolean(activeReceipt),
    loading,
    error,
    refresh,
    show(order: OrderReceipt, token: string) {
      setOwnedReceipt({ order, token });
      setError("");
      setOpen(true);
    },
    clear() {
      setOwnedReceipt(null);
      setOpen(false);
    },
    clearError: () => setError(""),
    close: () => setOpen(false),
  };
}
