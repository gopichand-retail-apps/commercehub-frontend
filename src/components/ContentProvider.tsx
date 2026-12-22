"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import bundledPayload from "../../public/commercehub-model.json";
import { ContentContext } from "@/lib/content-context";
import type { ContentContextValue } from "@/lib/content-context";
import { contentModelSchema, type ContentModel } from "@/lib/content-schema";

interface ContentProviderProps {
  appId: string;
  modelUrl: string;
  children: ReactNode;
}

function validateModel(payload: unknown, expectedApp: string): ContentModel {
  const model = contentModelSchema.parse(payload);
  if (model.appId !== expectedApp) throw new Error("CONTENT_MODEL_INVALID");
  if (!model.messages["meta.title"] || !model.messages["meta.description"]) {
    throw new Error("CONTENT_MODEL_METADATA_MISSING");
  }
  return model;
}

const bundledModel = validateModel(bundledPayload, "commercehub");

export function ContentProvider({ appId, modelUrl, children }: ContentProviderProps) {
  const [model, setModel] = useState<ContentModel | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void fetch(modelUrl, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("CONTENT_MODEL_REQUEST_FAILED");
        const payload: unknown = await response.json();
        return validateModel(payload, appId);
      })
      .catch(() => {
        if (controller.signal.aborted) return null;
        setLoadFailed(true);
        return bundledModel.appId === appId ? bundledModel : null;
      })
      .then((contentModel) => {
        if (!contentModel || controller.signal.aborted) return;
        if (contentModel !== bundledModel) setLoadFailed(false);
        document.documentElement.lang = contentModel.locale;
        document.title = contentModel.messages["meta.title"];
        const description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
        if (description) description.content = contentModel.messages["meta.description"];
        setModel(contentModel);
      })
      .finally(() => {
        if (!controller.signal.aborted) setRetrying(false);
      });
    return () => controller.abort();
  }, [appId, modelUrl, retryCount]);

  const value = useMemo<ContentContextValue | null>(() => {
    if (!model) return null;
    return {
      model,
      t: (key, values = {}) => {
        const template = model.messages[key];
        if (template === undefined) throw new Error(`CONTENT_KEY_MISSING:${key}`);
        return template.replace(/\{\{([A-Za-z0-9_]+)\}\}/g, (_match, name: string) => {
          const replacement = values[name];
          if (replacement === undefined) throw new Error(`CONTENT_VALUE_MISSING:${name}`);
          return String(replacement);
        });
      },
    };
  }, [model]);

  if (!value) {
    return <main className="content-model-state" role={loadFailed ? "alert" : "status"} aria-busy={!loadFailed} />;
  }

  return (
    <ContentContext.Provider value={value}>
      {loadFailed && (
        <div className="content-model-banner">
          <p role="status">{value.t("content.fallback")}</p>
          <button
            className="outline-button"
            type="button"
            disabled={retrying}
            onClick={() => {
              setRetrying(true);
              setRetryCount((count) => count + 1);
            }}
          >
            {value.t("content.retry")}
          </button>
        </div>
      )}
      {children}
    </ContentContext.Provider>
  );
}
