import { useCallback, useDeferredValue, useEffect, useState } from "react";
import type { CatalogState } from "@/components/CatalogSection";
import { commerceApi, type Product } from "@/lib/commerce-api";
import { useContent } from "@/lib/content-context";
import {
  dataStringArray,
  dataStringAt,
  dataStringFrom,
  errorMessage as resolveErrorMessage,
} from "@/lib/content-schema";

export function useStoreCatalog() {
  const { model, t } = useContent();
  const [products, setProducts] = useState<Product[]>([]);
  const [catalogState, setCatalogState] = useState<CatalogState>("loading");
  const [catalogError, setCatalogError] = useState("");
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState("ALL");
  const [sortOrder, setSortOrder] = useState("featured");
  const deferredQuery = useDeferredValue(query.trim().toLowerCase());

  const loadProducts = useCallback(
    (signal?: AbortSignal) => {
      commerceApi
        .products(signal)
        .then(({ products: loadedProducts }) => {
          setProducts(loadedProducts);
          setCatalogState("ready");
        })
        .catch((error: unknown) => {
          if (signal?.aborted) return;
          setCatalogError(resolveErrorMessage(model, t, error));
          setCatalogState("error");
        });
    },
    [model, t],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadProducts(controller.signal);
    return () => controller.abort();
  }, [loadProducts]);

  const categoryIds = dataStringArray(model, "categoryOrder");
  const categoryOptions = [
    { id: "ALL", label: t("catalog.allGoods") },
    ...categoryIds.map((id) => ({ id, label: dataStringFrom(model, "categoryNames", id) })),
  ];
  const visibleProducts = products
    .filter((product) => {
      const localizedValues = [
        dataStringAt(model, "products", product.slug, "name"),
        dataStringAt(model, "products", product.slug, "subtitle"),
        dataStringAt(model, "products", product.slug, "description"),
        dataStringFrom(model, "categoryNames", product.category),
      ];
      const matchesText = localizedValues.some((value) => value.toLowerCase().includes(deferredQuery));
      const matchesCategory = activeCategory === "ALL" || product.category === activeCategory;
      return matchesText && matchesCategory;
    })
    .sort((left, right) => {
      if (sortOrder === "price-low") return left.priceMinor - right.priceMinor;
      if (sortOrder === "price-high") return right.priceMinor - left.priceMinor;
      if (left.featured !== right.featured) return Number(right.featured) - Number(left.featured);
      return dataStringAt(model, "products", left.slug, "name").localeCompare(
        dataStringAt(model, "products", right.slug, "name"),
      );
    });

  return {
    products,
    catalogState,
    catalogError,
    query,
    setQuery,
    activeCategory,
    setActiveCategory,
    sortOrder,
    setSortOrder,
    categoryOptions,
    visibleProducts,
    loadProducts,
  };
}
