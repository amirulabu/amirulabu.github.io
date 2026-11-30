import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  LINK_PARAM,
  MAX_LINK_LENGTH,
  STORAGE_KEY,
  buildQuoteText,
  decodeStore,
  emptyStore,
  encodeStore,
  newId,
  newModel,
  newVariant,
  normaliseStore,
  parseStoreJson,
  storeJson,
  storeLink,
  type CarModel,
  type Extra,
  type Lang,
  type Rebate,
  type Settings,
  type Spec,
  type Store,
  type Variant,
} from "../lib/sa";
import ModelList from "./sa/ModelList";
import VariantView from "./sa/VariantView";
import ImportDialog from "./sa/ImportDialog";

type View =
  { kind: "list" } | { kind: "variant"; modelId: string; variantId: string };

interface PendingImport {
  store: Store;
  source: "link" | "file";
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

export default function CarSalesAdvisor() {
  const [store, setStore] = useState<Store | null>(null);
  const [view, setView] = useState<View>({ kind: "list" });
  const [present, setPresent] = useState(false);
  const [lang, setLang] = useState<Lang>("bm");
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState<PendingImport | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  // Load once, then pick up a share link if the URL carries one.
  useEffect(() => {
    let saved: Store | null = null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) saved = normaliseStore(JSON.parse(raw));
    } catch {
      saved = null;
    }
    setStore(saved ?? emptyStore());

    let payload: string | null = null;
    try {
      payload = new URLSearchParams(window.location.search).get(LINK_PARAM);
    } catch {
      payload = null;
    }
    if (!payload) return;

    const url = new URL(window.location.href);
    url.searchParams.delete(LINK_PARAM);
    window.history.replaceState({}, "", url.toString());

    void decodeStore(payload).then((incoming) => {
      if (!incoming) {
        setStatus("That share link could not be read.");
        return;
      }
      setPending({ store: incoming, source: "link" });
    });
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

  // Hide site chrome while presenting.
  useEffect(() => {
    if (present) {
      document.body.classList.add("sa-present-active");
    } else {
      document.body.classList.remove("sa-present-active");
    }
    return () => document.body.classList.remove("sa-present-active");
  }, [present]);

  // Offline shell: only /sa is cached, the rest of the site is untouched.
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

  const selected = useMemo(() => {
    if (!store || view.kind !== "variant") return null;
    const model = store.cars.find((entry) => entry.id === view.modelId);
    const variant = model?.variants.find(
      (entry) => entry.id === view.variantId,
    );
    return model && variant ? { model, variant } : null;
  }, [store, view]);

  const openVariant = (modelId: string, variantId: string) => {
    setPresent(false);
    setView({ kind: "variant", modelId, variantId });
  };

  const addModel = () => {
    const model = newModel("");
    const variant = newVariant("");
    model.variants = [variant];
    patchStore((current) => ({ ...current, cars: [...current.cars, model] }));
    openVariant(model.id, variant.id);
  };

  const addVariant = (modelId: string) => {
    const variant = newVariant("");
    patchModel(modelId, (model) => ({
      ...model,
      variants: [...model.variants, variant],
    }));
    openVariant(modelId, variant.id);
  };

  const duplicateVariant = () => {
    if (!selected) return;
    const source = selected.variant;
    const copy: Variant = {
      ...source,
      id: newId(),
      name: `${source.name.trim() || "Variant"} copy`,
      rebates: source.rebates.map((rebate) => ({ ...rebate, id: newId() })),
      spec: { ...source.spec },
    };
    patchModel(selected.model.id, (model) => ({
      ...model,
      variants: [...model.variants, copy],
    }));
    openVariant(selected.model.id, copy.id);
  };

  const deleteVariant = () => {
    if (!selected) return;
    const label = selected.variant.name.trim() || "this variant";
    if (!window.confirm(`Delete "${label}"? This cannot be undone.`)) return;
    patchModel(selected.model.id, (model) => ({
      ...model,
      variants: model.variants.filter(
        (variant) => variant.id !== selected.variant.id,
      ),
    }));
    setPresent(false);
    setView({ kind: "list" });
  };

  const deleteModel = (model: CarModel) => {
    const label = model.name.trim() || "Untitled model";
    const count = model.variants.length;
    if (
      !window.confirm(
        `Delete "${label}" and its ${count} ${count === 1 ? "variant" : "variants"}?`,
      )
    ) {
      return;
    }
    patchStore((current) => ({
      ...current,
      cars: current.cars.filter((entry) => entry.id !== model.id),
    }));
    setPresent(false);
    setView({ kind: "list" });
  };

  const copyQuote = async () => {
    if (!selected || !store) return;
    const text = buildQuoteText({
      model: selected.model,
      variant: selected.variant,
      settings: store.settings,
      lang,
    });
    const ok = await copyText(text);
    setStatus(
      ok ? "Quote copied to the clipboard." : "Could not copy the text.",
    );
  };

  const exportFile = () => {
    if (!store) return;
    const blob = new Blob([storeJson(store)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `car-sales-advisor-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    setStatus("Exported a backup file.");
  };

  const onFileChange = async (event: Event) => {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    const incoming = parseStoreJson(await file.text());
    if (!incoming) {
      setStatus("That file is not a Car Sales Advisor export.");
      return;
    }
    setPending({ store: incoming, source: "file" });
  };

  const shareLink = async () => {
    if (!store) return;
    const payload = await encodeStore(store);
    const link = storeLink(window.location.origin, payload);
    if (link.length > MAX_LINK_LENGTH) {
      setStatus(
        `Link would be ${link.length.toLocaleString()} characters — too long to paste. Use Export file instead.`,
      );
      return;
    }
    const ok = await copyText(link);
    setStatus(
      ok
        ? `Share link copied (${link.length.toLocaleString()} characters).`
        : "Could not copy the link.",
    );
  };

  const confirmImport = () => {
    if (!pending) return;
    setStore(pending.store);
    setPending(null);
    setPresent(false);
    setView({ kind: "list" });
    setStatus(`Imported ${pending.store.cars.length} car(s).`);
  };

  if (!store) {
    return (
      <div class="sa-shell">
        <p class="sa-loading">Loading your cars…</p>
      </div>
    );
  }

  return (
    <div class="sa-shell">
      {status && (
        <p class="sa-status" role="status">
          {status}
        </p>
      )}

      {selected ? (
        <VariantView
          key={selected.variant.id}
          model={selected.model}
          variant={selected.variant}
          settings={store.settings}
          lang={lang}
          present={present}
          onBack={() => {
            setPresent(false);
            setView({ kind: "list" });
          }}
          onTogglePresent={() => setPresent(!present)}
          onCopy={() => void copyQuote()}
          onLangChange={setLang}
          onUpdateVariant={(patch: Partial<Variant>) =>
            patchVariant(selected.model.id, selected.variant.id, (variant) => ({
              ...variant,
              ...patch,
            }))
          }
          onUpdateSpec={(patch: Partial<Spec>) =>
            patchVariant(selected.model.id, selected.variant.id, (variant) => ({
              ...variant,
              spec: { ...variant.spec, ...patch },
            }))
          }
          onAddRebate={() =>
            patchVariant(selected.model.id, selected.variant.id, (variant) => ({
              ...variant,
              rebates: [
                ...variant.rebates,
                { id: newId(), label: "", amount: 0 },
              ],
            }))
          }
          onUpdateRebate={(id: string, patch: Partial<Rebate>) =>
            patchVariant(selected.model.id, selected.variant.id, (variant) => ({
              ...variant,
              rebates: variant.rebates.map((rebate) =>
                rebate.id === id ? { ...rebate, ...patch } : rebate,
              ),
            }))
          }
          onRemoveRebate={(id: string) =>
            patchVariant(selected.model.id, selected.variant.id, (variant) => ({
              ...variant,
              rebates: variant.rebates.filter((rebate) => rebate.id !== id),
            }))
          }
          onUpdateSettings={patchSettings}
          onAddExtra={() =>
            patchSettings({
              extras: [
                ...store.settings.extras,
                { id: newId(), label: "", amount: 0 },
              ],
            })
          }
          onUpdateExtra={(id: string, patch: Partial<Extra>) =>
            patchSettings({
              extras: store.settings.extras.map((extra) =>
                extra.id === id ? { ...extra, ...patch } : extra,
              ),
            })
          }
          onRemoveExtra={(id: string) =>
            patchSettings({
              extras: store.settings.extras.filter((extra) => extra.id !== id),
            })
          }
          onDuplicate={duplicateVariant}
          onDelete={deleteVariant}
        />
      ) : (
        <ModelList
          cars={store.cars}
          settings={store.settings}
          onOpenVariant={openVariant}
          onAddModel={addModel}
          onAddVariant={addVariant}
          onDeleteModel={deleteModel}
          onUpdateModel={(modelId, patch) =>
            patchModel(modelId, (model) => ({ ...model, ...patch }))
          }
          onExport={exportFile}
          onImport={() => fileInput.current?.click()}
          onShare={() => void shareLink()}
        />
      )}

      <input
        ref={fileInput}
        class="sa-hidden"
        type="file"
        accept="application/json,.json"
        onChange={(event) => void onFileChange(event)}
      />

      {pending && (
        <ImportDialog
          source={pending.source}
          incomingCars={pending.store.cars.length}
          incomingVariants={pending.store.cars.reduce(
            (total, model) => total + model.variants.length,
            0,
          )}
          currentCars={store.cars.length}
          onCancel={() => setPending(null)}
          onConfirm={confirmImport}
        />
      )}
    </div>
  );
}
