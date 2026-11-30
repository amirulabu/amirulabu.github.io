import { useEffect, useState } from "preact/hooks";
import {
  STORAGE_KEY,
  emptyStore,
  normaliseStore,
  type CarModel,
  type Settings,
  type Store,
  type Variant,
} from "../../lib/sa";

async function loadStore(): Promise<Store> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return normaliseStore(JSON.parse(raw)) ?? emptyStore();
  } catch {
    // Corrupt JSON or blocked storage: start clean.
  }
  return emptyStore();
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the textarea path.
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.top = "-1000px";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

const numberFrom = (raw: string, fallback = 0) => {
  const parsed = Number.parseFloat(raw.replace(/[,\s]/g, ""));
  return Number.isFinite(parsed) ? parsed : fallback;
};

/**
 * Shared store for both /sa islands: load once, autosave every change, and
 * hand out the same patch helpers so the two pages cannot drift.
 */
export function useSaStore() {
  const [store, setStore] = useState<Store | null>(null);
  const [storeEpoch, setStoreEpoch] = useState(0);
  const [status, setStatus] = useState("");

  // Load the saved store once.
  useEffect(() => {
    void loadStore().then(setStore);
  }, []);

  // Restored from the back/forward cache (e.g. quote page → editor → Back):
  // re-read storage so the island never shows stale cars or a stale draft.
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      void loadStore().then((fresh) => {
        setStore(fresh);
        setStoreEpoch((epoch) => epoch + 1);
      });
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  // Autosave every change.
  useEffect(() => {
    if (!store) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch {
      setStatus("Could not save: this browser's storage is full.");
    }
  }, [store]);

  useEffect(() => {
    if (!status) return;
    const timer = window.setTimeout(() => setStatus(""), 5000);
    return () => window.clearTimeout(timer);
  }, [status]);

  // Offline shell: only /sa pages are cached, the rest of the site is untouched.
  useEffect(() => {
    if (!import.meta.env.PROD) return;
    if (!("serviceWorker" in navigator)) return;
    void navigator.serviceWorker.register("/sa/sw.js").catch(() => {});
  }, []);

  const patchStore = (fn: (current: Store) => Store) =>
    setStore((current) => (current ? fn(current) : current));

  const patchModel = (modelId: string, fn: (model: CarModel) => CarModel) =>
    patchStore((current) => ({
      ...current,
      cars: current.cars.map((model) =>
        model.id === modelId
          ? { ...fn(model), updatedAt: new Date().toISOString() }
          : model,
      ),
    }));

  const patchVariant = (
    modelId: string,
    variantId: string,
    fn: (variant: Variant) => Variant,
  ) =>
    patchModel(modelId, (model) => ({
      ...model,
      variants: model.variants.map((variant) =>
        variant.id === variantId ? fn(variant) : variant,
      ),
    }));

  const patchSettings = (patch: Partial<Settings>) =>
    patchStore((current) => ({
      ...current,
      settings: { ...current.settings, ...patch },
    }));

  return {
    store,
    /** Bumped whenever the store is re-read from storage (bfcache restore). */
    storeEpoch,
    setStore,
    patchStore,
    patchModel,
    patchVariant,
    patchSettings,
    status,
    setStatus,
  };
}

export { copyText, numberFrom };
