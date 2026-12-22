import { useEffect, useState } from "react";
import { z } from "zod";
import {
  cartItemRequestSchema,
  commerceApi,
  type CartItemRequest,
  type OrderQuote,
  type OrderRequest,
} from "@/lib/commerce-api";
import { useContent } from "@/lib/content-context";
import { errorMessage as resolveErrorMessage } from "@/lib/content-schema";

type QuoteState = "idle" | "loading" | "ready" | "error";
type QuoteResult =
  { fingerprint: string; state: "ready"; quote: OrderQuote } | { fingerprint: string; state: "error"; message: string };

interface OrderQuoteOptions {
  cartRequestItems: CartItemRequest[];
  promoCode: string | null;
  sessionToken: string | null;
  clearQuoteErrors: () => void;
}

export function useOrderQuote({ cartRequestItems, promoCode, sessionToken, clearQuoteErrors }: OrderQuoteOptions) {
  const { model, t } = useContent();
  const [quoteResult, setQuoteResult] = useState<QuoteResult | null>(null);
  const [quoteNonce, setQuoteNonce] = useState(0);
  const cartRequestJson = JSON.stringify(cartRequestItems);
  const quoteFetchKey = `${cartRequestJson}|${promoCode ?? ""}|${sessionToken ?? ""}|${quoteNonce}`;
  const activeQuoteResult = quoteResult?.fingerprint === quoteFetchKey ? quoteResult : null;
  const quoteState: QuoteState = cartRequestItems.length === 0 ? "idle" : (activeQuoteResult?.state ?? "loading");
  const quote = activeQuoteResult?.state === "ready" ? activeQuoteResult.quote : null;
  const quoteError = activeQuoteResult?.state === "error" ? activeQuoteResult.message : "";

  useEffect(() => {
    if (cartRequestJson === "[]") return;
    const controller = new AbortController();
    const payload: unknown = JSON.parse(cartRequestJson);
    const parsedItems = z.array(cartItemRequestSchema).safeParse(payload);
    if (!parsedItems.success) return () => controller.abort();

    const requestBody: OrderRequest = {
      items: parsedItems.data,
      ...(promoCode ? { promoCode } : {}),
    };
    commerceApi
      .quote(requestBody, controller.signal, sessionToken)
      .then(({ quote: serverQuote }) => {
        if (controller.signal.aborted) return;
        setQuoteResult({ fingerprint: quoteFetchKey, state: "ready", quote: serverQuote });
        clearQuoteErrors();
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setQuoteResult({
          fingerprint: quoteFetchKey,
          state: "error",
          message: resolveErrorMessage(model, t, error),
        });
      });
    return () => controller.abort();
  }, [cartRequestJson, clearQuoteErrors, model, promoCode, quoteFetchKey, sessionToken, t]);

  return {
    quote,
    quoteState,
    quoteError,
    quoteFetchKey,
    replaceQuote: (refreshed: OrderQuote) =>
      setQuoteResult({ fingerprint: quoteFetchKey, state: "ready", quote: refreshed }),
    refetchQuote: () => setQuoteNonce((current) => current + 1),
  };
}
