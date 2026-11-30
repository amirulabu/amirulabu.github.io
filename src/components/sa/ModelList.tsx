import { useState } from "preact/hooks";
import {
  formatRM,
  isVariantComplete,
  saQuote,
  type CarModel,
  type Settings,
} from "../../lib/sa";

export interface ModelListProps {
  cars: CarModel[];
  settings: Settings;
  onOpenVariant: (modelId: string, variantId: string) => void;
  onAddModel: () => void;
  onAddVariant: (modelId: string) => void;
  onDeleteModel: (model: CarModel) => void;
  onUpdateModel: (modelId: string, patch: Partial<CarModel>) => void;
  onExport: () => void;
  onImport: () => void;
  onShare: () => void;
}

export default function ModelList({
  cars,
  settings,
  onOpenVariant,
  onAddModel,
  onAddVariant,
  onDeleteModel,
  onUpdateModel,
  onExport,
  onImport,
  onShare,
}: ModelListProps) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();

  const visible = needle
    ? cars.filter((model) =>
        [model.brand, model.name, ...model.variants.map((v) => v.name)]
          .join(" ")
          .toLowerCase()
          .includes(needle),
      )
    : cars;

  return (
    <section class="sa-shell">
      <div class="sa-toolbar">
        <input
          class="sa-search"
          type="search"
          placeholder="Search model or variant"
          value={query}
          onInput={(event) => setQuery(event.currentTarget.value)}
        />
        <button class="sa-btn primary" type="button" onClick={onAddModel}>
          + Model
        </button>
      </div>

      <div class="sa-file-actions">
        <button class="sa-btn sm" type="button" onClick={onExport}>
          Export file
        </button>
        <button class="sa-btn sm" type="button" onClick={onImport}>
          Import file
        </button>
        <button class="sa-btn sm" type="button" onClick={onShare}>
          Copy share link
        </button>
      </div>

      {cars.length === 0 && (
        <div class="sa-empty">
          No cars saved yet. Tap <strong>+ Model</strong> to add one — it stays
          in this browser only.
        </div>
      )}

      {cars.length > 0 && visible.length === 0 && (
        <div class="sa-empty">Nothing matches “{query}”.</div>
      )}

      {visible.map((model) => (
        <ModelCard
          key={model.id}
          model={model}
          settings={settings}
          onOpenVariant={onOpenVariant}
          onAddVariant={onAddVariant}
          onDeleteModel={onDeleteModel}
          onUpdateModel={onUpdateModel}
        />
      ))}
    </section>
  );
}

interface ModelCardProps {
  model: CarModel;
  settings: Settings;
  onOpenVariant: (modelId: string, variantId: string) => void;
  onAddVariant: (modelId: string) => void;
  onDeleteModel: (model: CarModel) => void;
  onUpdateModel: (modelId: string, patch: Partial<CarModel>) => void;
}

function ModelCard({
  model,
  settings,
  onOpenVariant,
  onAddVariant,
  onDeleteModel,
  onUpdateModel,
}: ModelCardProps) {
  const [editing, setEditing] = useState(false);
  const variantLabel =
    model.variants.length === 1
      ? "1 variant"
      : `${model.variants.length} variants`;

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
            onClick={() => onDeleteModel(model)}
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
              type="text"
              value={model.name}
              placeholder="Proton X70 MC3"
              onInput={(event) =>
                onUpdateModel(model.id, { name: event.currentTarget.value })
              }
            />
          </label>
          <label class="sa-field">
            <span>Brand</span>
            <input
              type="text"
              value={model.brand}
              placeholder="Proton"
              onInput={(event) =>
                onUpdateModel(model.id, { brand: event.currentTarget.value })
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
                onUpdateModel(model.id, { notes: event.currentTarget.value })
              }
            />
          </label>
        </div>
      )}

      <ul class="sa-variant-rows">
        {model.variants.map((variant) => {
          const quote = saQuote(variant, settings);
          const complete = isVariantComplete(variant);
          return (
            <li class="sa-variant-row" key={variant.id}>
              <button
                class="sa-variant-open"
                type="button"
                onClick={() => onOpenVariant(model.id, variant.id)}
              >
                <span class="sa-variant-name">
                  {variant.name.trim() || "Untitled variant"}
                </span>
                <span class="sa-variant-price">
                  {variant.price > 0 ? formatRM(variant.price) : "—"}
                </span>
                <span
                  class={
                    complete
                      ? "sa-variant-monthly"
                      : "sa-variant-monthly incomplete"
                  }
                >
                  {complete
                    ? `${formatRM(quote.monthlyRounded)}/mo`
                    : "set price"}
                </span>
              </button>
            </li>
          );
        })}
        {model.variants.length === 0 && (
          <li class="sa-variant-empty">No variants yet.</li>
        )}
      </ul>

      <button
        class="sa-btn sm"
        type="button"
        onClick={() => onAddVariant(model.id)}
      >
        + Variant
      </button>
    </article>
  );
}
