import { useEffect, useRef, useState } from "preact/hooks";
import {
  LINK_PARAM,
  MAX_LINK_LENGTH,
  RATE_MAX,
  YEARS_MAX,
  decodeStore,
  encodeStore,
  findVariant,
  formatRM,
  isVariantComplete,
  modelHeading,
  newId,
  newModel,
  newVariant,
  parseStoreJson,
  saQuote,
  storeJson,
  storeLink,
  type CarModel,
  type Extra,
  type Settings,
  type Spec,
  type Store,
  type Variant,
} from "../../lib/sa";
import ImportDialog from "./ImportDialog";
import { copyText, numberFrom, useSaStore } from "./useStore";

interface PendingImport {
  store: Store;
  source: "link" | "file" | "catalog";
}

/** An entry from the generated /sa/catalogs/index.json manifest. */
interface CatalogEntry {
  file: string;
  label: string;
  cars: number;
  variants: number;
}

const readVariantParam = (): string | null => {
  try {
    return new URLSearchParams(window.location.search).get("v");
  } catch {
    return null;
  }
};

export default function EditApp() {
  const {
    store,
    setStore,
    patchModel,
    patchVariant,
    patchSettings,
    status,
    setStatus,
  } = useSaStore();
  const [openVariantId, setOpenVariantId] = useState<string | null>(() =>
    readVariantParam(),
  );
  const [pending, setPending] = useState<PendingImport | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  // Catalogs shipped with the site, listed by the build-time manifest.
  const [catalogs, setCatalogs] = useState<CatalogEntry[]>([]);
  const [catalogChoice, setCatalogChoice] = useState("");
  const [catalogBusy, setCatalogBusy] = useState(false);
  // The variant the editor was opened with (?v=…), for the return-to-quote strip.
  const [returnVariantId] = useState<string | null>(() => readVariantParam());
  // Freshly added model/variant: opens their fields in guided order.
  const [fresh, setFresh] = useState<{
    modelId: string;
    variantId: string;
  } | null>(null);

  // Share links land here: the editor owns every import.
  useEffect(() => {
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

  // Open and scroll to the variant named in the URL once the store is in.
  const scrolled = useRef(false);
  useEffect(() => {
    if (!store || scrolled.current || !openVariantId) return;
    if (!findVariant(store, openVariantId)) return;
    const target = document.getElementById(`sa-variant-${openVariantId}`);
    if (target) {
      target.scrollIntoView();
      scrolled.current = true;
    }
  }, [store, openVariantId]);

  const addModel = () => {
    const model = newModel("");
    const variant = newVariant("");
    model.variants = [variant];
    setStore((current) =>
      current ? { ...current, cars: [...current.cars, model] } : current,
    );
    setFresh({ modelId: model.id, variantId: variant.id });
    setOpenVariantId(variant.id);
  };

  const addVariant = (modelId: string) => {
    const variant = newVariant("");
    patchModel(modelId, (model) => ({
      ...model,
      variants: [...model.variants, variant],
    }));
    setFresh({ modelId: "", variantId: variant.id });
    setOpenVariantId(variant.id);
  };

  const toggleVariant = (variantId: string) =>
    setOpenVariantId((current) => (current === variantId ? null : variantId));

  const duplicateVariant = (modelId: string, variantId: string) => {
    if (!store) return;
    const source = findVariant(store, variantId)?.variant;
    if (!source) return;
    const copy: Variant = {
      ...source,
      id: newId(),
      name: `${source.name.trim() || "Variant"} copy`,
      insurance: { ...source.insurance },
      rebates: source.rebates.map((rebate) => ({ ...rebate, id: newId() })),
      extras: source.extras.map((extra) => ({ ...extra, id: newId() })),
      spec: { ...source.spec },
    };
    patchModel(modelId, (model) => ({
      ...model,
      variants: [...model.variants, copy],
    }));
    setOpenVariantId(copy.id);
  };

  const deleteVariant = (modelId: string, variantId: string) => {
    if (!store) return;
    const variant = findVariant(store, variantId)?.variant;
    const label = variant?.name.trim() || "this variant";
    if (!window.confirm(`Delete "${label}"? This cannot be undone.`)) return;
    patchModel(modelId, (model) => ({
      ...model,
      variants: model.variants.filter((entry) => entry.id !== variantId),
    }));
    setOpenVariantId((current) => (current === variantId ? null : current));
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
    setStore((current) =>
      current
        ? {
            ...current,
            cars: current.cars.filter((entry) => entry.id !== model.id),
          }
        : current,
    );
    setOpenVariantId(null);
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
        ? `Catalog link copied (${link.length.toLocaleString()} characters).`
        : "Could not copy the link.",
    );
  };

  // The manifest is generated at build time, so a missing one simply hides the
  // ready-made picker instead of breaking the editor.
  useEffect(() => {
    let cancelled = false;
    void fetch("/sa/catalogs/index.json")
      .then((response) =>
        response.ok
          ? response.json()
          : Promise.reject(new Error(String(response.status))),
      )
      .then((payload: unknown) => {
        if (cancelled) return;
        const list = (payload as { catalogs?: unknown })?.catalogs;
        if (!Array.isArray(list)) return;
        setCatalogs(
          list.filter(
            (entry): entry is CatalogEntry =>
              typeof entry === "object" &&
              entry !== null &&
              typeof (entry as CatalogEntry).file === "string" &&
              typeof (entry as CatalogEntry).label === "string" &&
              typeof (entry as CatalogEntry).cars === "number" &&
              typeof (entry as CatalogEntry).variants === "number",
          ),
        );
      })
      .catch(() => {
        // Offline or not generated: keep the manual import paths.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const loadReadyCatalog = async () => {
    if (!catalogChoice || catalogBusy) return;
    setCatalogBusy(true);
    try {
      const response = await fetch(
        `/sa/catalogs/${encodeURIComponent(catalogChoice)}`,
      );
      if (!response.ok) throw new Error(String(response.status));
      const incoming = parseStoreJson(await response.text());
      if (!incoming) {
        setStatus("That catalog could not be read.");
        return;
      }
      setPending({ store: incoming, source: "catalog" });
    } catch {
      setStatus("Could not load that catalog.");
    } finally {
      setCatalogBusy(false);
    }
  };

  const confirmImport = () => {
    if (!pending) return;
    setStore(pending.store);
    setPending(null);
    setOpenVariantId(null);
    setStatus(`Imported ${pending.store.cars.length} car(s).`);
  };

  if (!store) {
    return (
      <div class="sa-shell">
        <p class="sa-loading">Loading your cars…</p>
      </div>
    );
  }

  const returnVariant =
    store && returnVariantId ? findVariant(store, returnVariantId) : null;

  return (
    <div class="sa-shell">
      {status && (
        <p class="sa-status" role="status">
          {status}
        </p>
      )}

      {returnVariant && (
        <div class="sa-return-strip">
          <span>
            Editing{" "}
            <strong>
              {[
                modelHeading(returnVariant.model),
                returnVariant.variant.name.trim() || "untitled variant",
              ]
                .filter(Boolean)
                .join(" · ")}
            </strong>
          </span>
          <a class="sa-btn sm" href={`/sa/?v=${returnVariant.variant.id}`}>
            Back to quote
          </a>
        </div>
      )}

      {store.cars.length === 0 && (
        <div class="sa-empty">
          <p>No cars in the catalog</p>
          <p>Add a car model and set a variant price to start quoting.</p>
          <div class="sa-empty-actions">
            <button class="sa-btn primary" type="button" onClick={addModel}>
              Add first car
            </button>
            <button
              class="sa-btn"
              type="button"
              onClick={() => fileInput.current?.click()}
            >
              Import file
            </button>
          </div>
        </div>
      )}

      {store.cars.map((model) => (
        <ModelEditor
          key={model.id}
          model={model}
          settings={store.settings}
          openVariantId={openVariantId}
          freshModel={fresh?.modelId === model.id}
          freshVariantId={fresh?.variantId ?? null}
          onToggleVariant={toggleVariant}
          onAddVariant={addVariant}
          onDeleteModel={deleteModel}
          onDuplicateVariant={duplicateVariant}
          onDeleteVariant={deleteVariant}
          patchModel={patchModel}
          patchVariant={patchVariant}
        />
      ))}

      {store.cars.length > 0 && (
        <div class="sa-toolbar">
          <button class="sa-btn primary" type="button" onClick={addModel}>
            Add model
          </button>
        </div>
      )}

      <div class="sa-panel">
        <h2 class="sa-panel-title">Loan terms</h2>
        <label class="sa-field">
          <span>
            Interest rate (flat):{" "}
            <strong>{store.settings.rate.toFixed(2)}%</strong>
          </span>
          <input
            type="range"
            min={0}
            max={RATE_MAX}
            step={0.05}
            value={store.settings.rate}
            onInput={(event) =>
              patchSettings({
                rate: numberFrom(event.currentTarget.value),
              })
            }
          />
        </label>
        <label class="sa-field">
          <span>
            Default tenure (years): <strong>{store.settings.years}</strong>
          </span>
          <input
            type="range"
            min={1}
            max={YEARS_MAX}
            step={1}
            value={store.settings.years}
            onInput={(event) =>
              patchSettings({
                years: Math.round(numberFrom(event.currentTarget.value, 9)),
              })
            }
          />
        </label>
        <label class="sa-field">
          <span>Default deposit (RM)</span>
          <input
            type="number"
            min={0}
            step={500}
            value={store.settings.deposit}
            onInput={(event) =>
              patchSettings({
                deposit: Math.max(0, numberFrom(event.currentTarget.value)),
              })
            }
          />
        </label>
        <p class="sa-sub">
          These terms are shared by every car and pre-fill every quote.
          Negotiating on the quote page starts from them and never changes them.
        </p>
      </div>

      <details class="sa-backup">
        <summary>Backup &amp; transfer</summary>
        <div class="sa-file-actions">
          <button class="sa-btn sm" type="button" onClick={exportFile}>
            Export file
          </button>
          <button
            class="sa-btn sm"
            type="button"
            onClick={() => fileInput.current?.click()}
          >
            Import file
          </button>
          <button
            class="sa-btn sm"
            type="button"
            onClick={() => void shareLink()}
          >
            Copy catalog link
          </button>
        </div>
        {catalogs.length > 0 && (
          <div class="sa-catalog-picker">
            <label class="sa-field">
              <span>Ready-made catalogs</span>
              <select
                value={catalogChoice}
                onChange={(event) =>
                  setCatalogChoice(event.currentTarget.value)
                }
              >
                <option value="">Choose a catalog…</option>
                {catalogs.map((entry) => (
                  <option value={entry.file} key={entry.file}>
                    {`${entry.label} — ${entry.cars} ${entry.cars === 1 ? "car" : "cars"}, ${entry.variants} ${entry.variants === 1 ? "variant" : "variants"}`}
                  </option>
                ))}
              </select>
            </label>
            <button
              class="sa-btn sm"
              type="button"
              disabled={!catalogChoice || catalogBusy}
              onClick={() => void loadReadyCatalog()}
            >
              {catalogBusy ? "Loading…" : "Load catalog"}
            </button>
          </div>
        )}

        <p class="sa-sub">
          Export saves a JSON backup. The catalog link carries your whole
          catalog for another salesperson — importing it replaces what they
          have.
        </p>
      </details>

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

interface ModelEditorProps {
  model: CarModel;
  settings: Settings;
  openVariantId: string | null;
  /** Just added: open the model fields and lead with the name. */
  freshModel: boolean;
  /** Id of a just-added variant, for guided entry. */
  freshVariantId: string | null;
  onToggleVariant: (variantId: string) => void;
  onAddVariant: (modelId: string) => void;
  onDeleteModel: (model: CarModel) => void;
  onDuplicateVariant: (modelId: string, variantId: string) => void;
  onDeleteVariant: (modelId: string, variantId: string) => void;
  patchModel: (modelId: string, fn: (model: CarModel) => CarModel) => void;
  patchVariant: (
    modelId: string,
    variantId: string,
    fn: (variant: Variant) => Variant,
  ) => void;
}

function ModelEditor(props: ModelEditorProps) {
  const { model, settings } = props;
  const [editing, setEditing] = useState(() => props.freshModel);
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (props.freshModel) nameRef.current?.focus();
  }, [props.freshModel]);
  const variantLabel =
    model.variants.length === 1
      ? "1 variant"
      : `${model.variants.length} variants`;
  // A model created just now must be named before its variants can be
  // quoted. Imported catalogs may legitimately have unnamed models — those
  // keep working as before.
  const modelNamed = !props.freshModel || model.name.trim() !== "";

  return (
    <article class="sa-card">
      <header class="sa-card-head">
        <div>
          <h2 class="sa-model-name">{model.name.trim() || "Untitled model"}</h2>
          <p class="sa-model-meta">
            {[model.brand.trim(), variantLabel].filter(Boolean).join(" · ")}
          </p>
        </div>
        <div class="sa-card-actions">
          <button
            class="sa-btn sm"
            type="button"
            onClick={() => setEditing(!editing)}
          >
            {editing ? "Done" : "Edit"}
          </button>
          <button
            class="sa-btn sm danger"
            type="button"
            onClick={() => props.onDeleteModel(model)}
          >
            Delete
          </button>
        </div>
      </header>

      {editing && (
        <div class="sa-edit-block">
          <label class="sa-field">
            <span>Model name</span>
            <input
              ref={nameRef}
              type="text"
              value={model.name}
              placeholder="Proton X70 MC3"
              onInput={(event) =>
                props.patchModel(model.id, (current) => ({
                  ...current,
                  name: event.currentTarget.value,
                }))
              }
            />
          </label>
          <details class="sa-optional">
            <summary>Optional brand &amp; model notes</summary>
            <div class="sa-stack">
              <label class="sa-field">
                <span>Brand</span>
                <input
                  type="text"
                  value={model.brand}
                  placeholder="Proton"
                  onInput={(event) =>
                    props.patchModel(model.id, (current) => ({
                      ...current,
                      brand: event.currentTarget.value,
                    }))
                  }
                />
              </label>
              <label class="sa-field">
                <span>Model notes</span>
                <textarea
                  rows={2}
                  value={model.notes}
                  placeholder="Promo period, stock colour, trade-in rule…"
                  onInput={(event) =>
                    props.patchModel(model.id, (current) => ({
                      ...current,
                      notes: event.currentTarget.value,
                    }))
                  }
                />
              </label>
            </div>
          </details>
        </div>
      )}

      <ul class="sa-variant-rows">
        {model.variants.map((variant) => (
          <VariantEditor
            key={variant.id}
            variant={variant}
            settings={settings}
            open={props.openVariantId === variant.id}
            quoteReady={modelNamed && isVariantComplete(variant)}
            freshVariant={props.freshVariantId === variant.id}
            onToggle={() => props.onToggleVariant(variant.id)}
            onDuplicate={() => props.onDuplicateVariant(model.id, variant.id)}
            onDelete={() => props.onDeleteVariant(model.id, variant.id)}
            patchVariant={(fn) => props.patchVariant(model.id, variant.id, fn)}
          />
        ))}
        {model.variants.length === 0 && (
          <li class="sa-variant-empty">No variants yet.</li>
        )}
      </ul>

      <button
        class="sa-btn sm"
        type="button"
        onClick={() => props.onAddVariant(model.id)}
      >
        + Variant
      </button>
    </article>
  );
}

interface VariantEditorProps {
  variant: Variant;
  settings: Settings;
  open: boolean;
  /** Named + priced (and, for a new model, the model named too). */
  quoteReady: boolean;
  /** Just added: lead the user through name, then price. */
  freshVariant: boolean;
  onToggle: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  patchVariant: (fn: (variant: Variant) => Variant) => void;
}

function VariantEditor({
  variant,
  settings,
  open,
  quoteReady,
  freshVariant,
  onToggle,
  onDuplicate,
  onDelete,
  patchVariant,
}: VariantEditorProps) {
  const quote = saQuote(variant, settings);
  const complete = isVariantComplete(variant);
  const nameRef = useRef<HTMLInputElement>(null);
  const editExtras = (update: (extras: Extra[]) => Extra[]) =>
    patchVariant((current) => ({ ...current, extras: update(current.extras) }));
  const patchExtra = (id: string, patch: Partial<Extra>) =>
    editExtras((extras) =>
      extras.map((extra) => (extra.id === id ? { ...extra, ...patch } : extra)),
    );

  useEffect(() => {
    if (open && freshVariant) nameRef.current?.focus();
  }, [open, freshVariant]);

  return (
    <li class="sa-variant-row" id={`sa-variant-${variant.id}`}>
      <div class="sa-variant-line">
        <button
          class="sa-variant-open"
          type="button"
          aria-expanded={open}
          onClick={onToggle}
        >
          <span class="sa-variant-name">
            {variant.name.trim() || "Untitled variant"}
          </span>
          <span class="sa-variant-price">
            {variant.price > 0 ? formatRM(variant.price) : "—"}
          </span>
          <span
            class={
              complete ? "sa-variant-monthly" : "sa-variant-monthly incomplete"
            }
          >
            {complete ? `${formatRM(quote.monthlyRounded)}/mo` : "set price"}
          </span>
        </button>
        {/* One quote action per row: Preview when the editor is open, View
            when collapsed, nothing while the variant cannot be quoted. */}
        {!open && quoteReady && (
          <a class="sa-btn sm" href={`/sa/?v=${variant.id}`}>
            View quote
          </a>
        )}
      </div>

      {open && (
        <div class="sa-edit-block">
          <div class="sa-field-grid">
            <label class="sa-field">
              <span>Variant name</span>
              <input
                ref={nameRef}
                type="text"
                value={variant.name}
                placeholder="1.5 Premium"
                onInput={(event) =>
                  patchVariant((current) => ({
                    ...current,
                    name: event.currentTarget.value,
                  }))
                }
              />
            </label>
            <label class="sa-field">
              <span>List price (RM)</span>
              <input
                type="number"
                min={0}
                step={100}
                value={variant.price}
                onInput={(event) =>
                  patchVariant((current) => ({
                    ...current,
                    price: Math.max(0, numberFrom(event.currentTarget.value)),
                  }))
                }
              />
            </label>
          </div>

          <div>
            <p class="sa-field-label">Insurance &amp; cover</p>
            <div class="sa-field-grid">
              <label class="sa-field">
                <span>Basic premium (RM)</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={variant.insurance.premium}
                  onInput={(event) =>
                    patchVariant((current) => ({
                      ...current,
                      insurance: {
                        ...current.insurance,
                        premium: Math.max(
                          0,
                          numberFrom(event.currentTarget.value),
                        ),
                      },
                    }))
                  }
                />
              </label>
              <label class="sa-field">
                <span>Windscreen cover (RM)</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={variant.insurance.windscreen}
                  placeholder="450"
                  onInput={(event) =>
                    patchVariant((current) => ({
                      ...current,
                      insurance: {
                        ...current.insurance,
                        windscreen: Math.max(
                          0,
                          numberFrom(event.currentTarget.value),
                        ),
                      },
                    }))
                  }
                />
              </label>
              <label class="sa-field">
                <span>Special perils (RM)</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={variant.insurance.perils}
                  onInput={(event) =>
                    patchVariant((current) => ({
                      ...current,
                      insurance: {
                        ...current.insurance,
                        perils: Math.max(
                          0,
                          numberFrom(event.currentTarget.value),
                        ),
                      },
                    }))
                  }
                />
              </label>
            </div>
            <p class="sa-sub">
              Premiums are added to the OTR price. Windscreen and perils can be
              switched off per quote.
            </p>
          </div>

          {quoteReady && (
            <a class="sa-btn sm primary" href={`/sa/?v=${variant.id}`}>
              Preview quote
            </a>
          )}

          <div>
            <p class="sa-field-label">Rebates</p>
            {variant.rebates.map((rebate) => (
              <div class="sa-line-row" key={rebate.id}>
                <input
                  type="text"
                  value={rebate.label}
                  placeholder="Year-end discount"
                  onInput={(event) =>
                    patchVariant((current) => ({
                      ...current,
                      rebates: current.rebates.map((entry) =>
                        entry.id === rebate.id
                          ? { ...entry, label: event.currentTarget.value }
                          : entry,
                      ),
                    }))
                  }
                />
                <input
                  type="number"
                  min={0}
                  step={100}
                  value={rebate.amount}
                  onInput={(event) =>
                    patchVariant((current) => ({
                      ...current,
                      rebates: current.rebates.map((entry) =>
                        entry.id === rebate.id
                          ? {
                              ...entry,
                              amount: Math.max(
                                0,
                                numberFrom(event.currentTarget.value),
                              ),
                            }
                          : entry,
                      ),
                    }))
                  }
                />
                <button
                  class="sa-icon-btn"
                  type="button"
                  aria-label="Remove rebate"
                  onClick={() =>
                    patchVariant((current) => ({
                      ...current,
                      rebates: current.rebates.filter(
                        (entry) => entry.id !== rebate.id,
                      ),
                    }))
                  }
                >
                  ×
                </button>
              </div>
            ))}
            <button
              class="sa-btn sm"
              type="button"
              onClick={() =>
                patchVariant((current) => ({
                  ...current,
                  rebates: [
                    ...current.rebates,
                    { id: newId(), label: "", amount: 0 },
                  ],
                }))
              }
            >
              + Rebate
            </button>
          </div>

          <div>
            <p class="sa-field-label">Extras</p>
            <p class="sa-sub">Extras are added to the loan for this variant.</p>
            {variant.extras.map((extra, index) => (
              <div class="sa-line-row" key={extra.id}>
                <input
                  type="text"
                  aria-label={`Extra ${index + 1} name`}
                  placeholder="Insurance"
                  value={extra.label}
                  onInput={(event) =>
                    patchExtra(extra.id, { label: event.currentTarget.value })
                  }
                />
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  aria-label={`Extra ${index + 1} amount (RM)`}
                  value={extra.amount}
                  onInput={(event) =>
                    patchExtra(extra.id, {
                      amount: Math.max(
                        0,
                        numberFrom(event.currentTarget.value),
                      ),
                    })
                  }
                />
                <button
                  class="sa-icon-btn"
                  type="button"
                  aria-label={
                    extra.label.trim()
                      ? `Remove ${extra.label.trim()}`
                      : `Remove extra ${index + 1}`
                  }
                  onClick={() =>
                    editExtras((extras) =>
                      extras.filter((entry) => entry.id !== extra.id),
                    )
                  }
                >
                  ×
                </button>
              </div>
            ))}
            <button
              class="sa-btn sm"
              type="button"
              onClick={() =>
                editExtras((extras) => [
                  ...extras,
                  { id: newId(), label: "", amount: 0 },
                ])
              }
            >
              + Extra
            </button>
          </div>

          <details class="sa-optional">
            <summary>Optional specs &amp; notes</summary>
            <div class="sa-stack">
              <div class="sa-field-grid">
                <label class="sa-field">
                  <span>Engine</span>
                  <input
                    type="text"
                    value={variant.spec.engine}
                    placeholder="1.5L turbo"
                    onInput={(event) =>
                      patchVariant((current) => ({
                        ...current,
                        spec: {
                          ...current.spec,
                          engine: event.currentTarget.value,
                        },
                      }))
                    }
                  />
                </label>
                <label class="sa-field">
                  <span>Transmission</span>
                  <input
                    type="text"
                    value={variant.spec.transmission}
                    placeholder="7DCT"
                    onInput={(event) =>
                      patchVariant((current) => ({
                        ...current,
                        spec: {
                          ...current.spec,
                          transmission: event.currentTarget.value,
                        },
                      }))
                    }
                  />
                </label>
                <label class="sa-field">
                  <span>Fuel</span>
                  <input
                    type="text"
                    value={variant.spec.fuel}
                    placeholder="Petrol"
                    onInput={(event) =>
                      patchVariant((current) => ({
                        ...current,
                        spec: {
                          ...current.spec,
                          fuel: event.currentTarget.value,
                        },
                      }))
                    }
                  />
                </label>
                <label class="sa-field">
                  <span>Seats</span>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={variant.spec.seats}
                    placeholder="5"
                    onInput={(event) =>
                      patchVariant((current) => ({
                        ...current,
                        spec: {
                          ...current.spec,
                          seats: event.currentTarget.value,
                        },
                      }))
                    }
                  />
                </label>
              </div>

              <label class="sa-field">
                <span>Variant notes</span>
                <textarea
                  rows={2}
                  value={variant.notes}
                  placeholder="Colour, stock, accessories included…"
                  onInput={(event) =>
                    patchVariant((current) => ({
                      ...current,
                      notes: event.currentTarget.value,
                    }))
                  }
                />
              </label>
            </div>
          </details>

          <div class="sa-file-actions">
            <button class="sa-btn sm" type="button" onClick={onDuplicate}>
              Duplicate variant
            </button>
            <button class="sa-btn sm danger" type="button" onClick={onDelete}>
              Delete variant
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
