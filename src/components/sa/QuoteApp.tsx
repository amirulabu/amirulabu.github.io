import { useEffect, useMemo, useState } from "preact/hooks";
import {
  LINK_PARAM,
  buildQuoteText,
  findVariant,
  formatRM,
  isVariantComplete,
  modelHeading,
  quoteLabels,
  saQuote,
  withRebate,
  type CarModel,
  type Lang,
  type Settings,
  type Store,
  type Variant,
} from "../../lib/sa";
import { copyText, numberFrom, useSaStore } from "./useStore";

const readVariantParam = (): string | null => {
  try {
    return new URLSearchParams(window.location.search).get("v");
  } catch {
    return null;
  }
};

export default function QuoteApp() {
  const { store, patchVariant, patchSettings, status, setStatus } =
    useSaStore();
  const [variantId, setVariantId] = useState<string | null>(() =>
    readVariantParam(),
  );
  const [lang, setLang] = useState<Lang>("bm");

  // Old share links landed on /sa?data=…; the editor owns imports now.
  useEffect(() => {
    let payload: string | null = null;
    try {
      payload = new URLSearchParams(window.location.search).get(LINK_PARAM);
    } catch {
      payload = null;
    }
    if (!payload) return;
    const url = new URL(window.location.href);
    url.pathname = "/sa/edit/";
    window.location.replace(url.toString());
  }, []);

  // Browser back/forward between the picker and a quote.
  useEffect(() => {
    const onPopState = () => setVariantId(readVariantParam());
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  // An unknown ?v= falls back to the picker and cleans up the URL.
  useEffect(() => {
    if (!store || !variantId) return;
    if (findVariant(store, variantId)) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("v");
    window.history.replaceState({}, "", url.toString());
    setVariantId(null);
  }, [store, variantId]);

  const selected = useMemo(
    () => (store && variantId ? findVariant(store, variantId) : null),
    [store, variantId],
  );

  const pushUrlParam = (id: string | null) => {
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("v", id);
    else url.searchParams.delete("v");
    window.history.pushState({}, "", url.toString());
  };

  const openVariant = (id: string) => {
    pushUrlParam(id);
    setVariantId(id);
    window.scrollTo(0, 0);
  };

  const closeVariant = () => {
    pushUrlParam(null);
    setVariantId(null);
  };

  const copyQuote = async () => {
    if (!selected || !store) return;
    const labels = quoteLabels(lang);
    const text = buildQuoteText({
      model: selected.model,
      variant: selected.variant,
      settings: store.settings,
      lang,
    });
    const ok = await copyText(text);
    setStatus(ok ? labels.copied : labels.copyFailed);
  };

  if (!store) {
    return (
      <div class="sa-shell">
        <p class="sa-loading">{quoteLabels(lang).loading}</p>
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
        <QuoteView
          key={selected.variant.id}
          model={selected.model}
          variant={selected.variant}
          settings={store.settings}
          lang={lang}
          onLangChange={setLang}
          onBack={closeVariant}
          onCopy={() => void copyQuote()}
          onSettings={patchSettings}
          onAddRebate={(label: string, amount: number) =>
            patchVariant(selected.model.id, selected.variant.id, (variant) =>
              withRebate(variant, label, amount),
            )
          }
          onRemoveRebate={(rebateId: string) =>
            patchVariant(selected.model.id, selected.variant.id, (variant) => ({
              ...variant,
              rebates: variant.rebates.filter(
                (rebate) => rebate.id !== rebateId,
              ),
            }))
          }
        />
      ) : (
        <Picker
          cars={store.cars}
          settings={store.settings}
          lang={lang}
          onOpen={openVariant}
        />
      )}
    </div>
  );
}

interface PickerProps {
  cars: CarModel[];
  settings: Settings;
  lang: Lang;
  onOpen: (variantId: string) => void;
}

function Picker({ cars, settings, lang, onOpen }: PickerProps) {
  const labels = quoteLabels(lang);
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

  if (cars.length === 0) {
    return (
      <div class="sa-empty">
        <p>{labels.emptyTitle}</p>
        <p>{labels.emptyHint}</p>
        <a class="sa-btn primary" href="/sa/edit/">
          {labels.emptyLink}
        </a>
      </div>
    );
  }

  return (
    <section class="sa-shell">
      <div class="sa-toolbar">
        <input
          class="sa-search"
          type="search"
          placeholder={labels.search}
          value={query}
          onInput={(event) => setQuery(event.currentTarget.value)}
        />
      </div>

      {visible.length === 0 && (
        <div class="sa-empty">{labels.noMatch.replace("{query}", query)}</div>
      )}

      {visible.map((model) => {
        const variantLabel =
          model.variants.length === 1
            ? labels.variantOne
            : labels.variantsN.replace("{n}", String(model.variants.length));
        return (
          <article class="sa-card" key={model.id}>
            <header class="sa-card-head">
              <div>
                <h2 class="sa-model-name">
                  {model.name.trim() || labels.untitledModel}
                </h2>
                <p class="sa-model-meta">
                  {[model.brand.trim(), variantLabel]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
            </header>

            <ul class="sa-variant-rows">
              {model.variants.map((variant) => {
                const quote = saQuote(variant, settings);
                const complete = isVariantComplete(variant);
                return (
                  <li class="sa-variant-row" key={variant.id}>
                    <button
                      class="sa-variant-open"
                      type="button"
                      onClick={() => onOpen(variant.id)}
                    >
                      <span class="sa-variant-name">
                        {variant.name.trim() || labels.untitledVariant}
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
                          ? `${formatRM(quote.monthlyRounded)}${labels.perMonth}`
                          : labels.setPrice}
                      </span>
                    </button>
                  </li>
                );
              })}
              {model.variants.length === 0 && (
                <li class="sa-variant-empty">{labels.noVariants}</li>
              )}
            </ul>
          </article>
        );
      })}
    </section>
  );
}

interface QuoteViewProps {
  model: CarModel;
  variant: Variant;
  settings: Settings;
  lang: Lang;
  onLangChange: (lang: Lang) => void;
  onBack: () => void;
  onCopy: () => void;
  onSettings: (patch: Partial<Settings>) => void;
  onAddRebate: (label: string, amount: number) => void;
  onRemoveRebate: (rebateId: string) => void;
}

function QuoteView(props: QuoteViewProps) {
  const { model, variant, settings, lang } = props;
  const labels = quoteLabels(lang);
  const quote = saQuote(variant, settings);
  const [reveal, setReveal] = useState(false);
  const [rebateLabel, setRebateLabel] = useState("");
  const [rebateAmount, setRebateAmount] = useState("");

  const heading = modelHeading(model);
  const specLine = [
    variant.spec.engine.trim(),
    variant.spec.transmission.trim(),
    variant.spec.fuel.trim(),
    variant.spec.seats.trim()
      ? `${variant.spec.seats.trim()} ${labels.seats}`
      : "",
  ]
    .filter(Boolean)
    .join(" | ");

  const saveRebate = () => {
    props.onAddRebate(
      rebateLabel.trim() || labels.extraRebate,
      numberFrom(rebateAmount),
    );
    setRebateLabel("");
    setRebateAmount("");
    setReveal(false);
  };

  return (
    <section class="sa-shell">
      <div class="sa-detail-head">
        <button class="sa-btn sm" type="button" onClick={props.onBack}>
          ← {labels.allCars}
        </button>
        <div class="sa-card-actions">
          <div class="sa-lang">
            <button
              class={lang === "bm" ? "sa-btn sm active" : "sa-btn sm"}
              type="button"
              onClick={() => props.onLangChange("bm")}
            >
              BM
            </button>
            <button
              class={lang === "en" ? "sa-btn sm active" : "sa-btn sm"}
              type="button"
              onClick={() => props.onLangChange("en")}
            >
              EN
            </button>
          </div>
          <button class="sa-btn" type="button" onClick={props.onCopy}>
            {labels.copyText}
          </button>
          <a class="sa-btn primary" href={`/sa/edit/?v=${variant.id}`}>
            {labels.edit}
          </a>
        </div>
      </div>

      <div class="sa-quote-hero">
        <h2 class="sa-quote-heading">{heading || labels.untitledModel}</h2>
        <p class="sa-quote-variant">
          {variant.name.trim() || labels.variantFallback}
        </p>
        {specLine && <p class="sa-quote-spec">{specLine}</p>}
        <p class="sa-quote-hero-number">
          <span class="sa-quote-hero-label">{labels.monthly}</span>
          <span class="sa-quote-hero-value">
            {formatRM(quote.monthlyRounded)}
          </span>
          <span class="sa-quote-hero-sub">
            {settings.rate.toFixed(2)}% {labels.perYear}
          </span>
        </p>
        <dl class="sa-facts">
          <div>
            <dt>{labels.net}</dt>
            <dd>{formatRM(quote.priceAfterRebate)}</dd>
          </div>
          <div>
            <dt>{labels.deposit}</dt>
            <dd>{formatRM(quote.deposit)}</dd>
          </div>
          <div>
            <dt>{labels.tenure}</dt>
            <dd>
              {settings.years} {labels.years}
            </dd>
          </div>
        </dl>
      </div>

      <div class="sa-panel">
        <h3 class="sa-panel-title">{labels.negotiate}</h3>
        <label class="sa-field">
          <span>
            {labels.tenure}:{" "}
            <strong>
              {settings.years} {labels.years}
            </strong>
          </span>
          <input
            type="range"
            min={1}
            max={9}
            step={1}
            value={settings.years}
            onInput={(event) =>
              props.onSettings({
                years: Math.round(numberFrom(event.currentTarget.value, 9)),
              })
            }
          />
        </label>
        <label class="sa-field">
          <span>{labels.depositRM}</span>
          <input
            type="number"
            min={0}
            step={500}
            value={settings.deposit}
            onInput={(event) =>
              props.onSettings({
                deposit: Math.max(0, numberFrom(event.currentTarget.value)),
              })
            }
          />
        </label>
        <p class="sa-sub">{labels.negotiateNote}</p>
      </div>

      <div class="sa-quote">
        <div class="sa-quote-row">
          <span>{labels.price}</span>
          <span class="sa-quote-value">{formatRM(variant.price)}</span>
        </div>
        {variant.rebates.map((rebate) => (
          <div class="sa-quote-row rebate" key={rebate.id}>
            <span>{rebate.label.trim() || labels.rebate}</span>
            <span class="sa-quote-value">-{formatRM(rebate.amount)}</span>
            {rebate.negotiated === true && (
              <button
                class="sa-icon-btn"
                type="button"
                aria-label={labels.removeRebate}
                onClick={() => props.onRemoveRebate(rebate.id)}
              >
                ×
              </button>
            )}
          </div>
        ))}
        {reveal ? (
          <div class="sa-extra-rebate">
            <div class="sa-field-grid">
              <label class="sa-field">
                <span>{labels.extraRebate}</span>
                <input
                  type="text"
                  value={rebateLabel}
                  placeholder={labels.extraRebate}
                  onInput={(event) => setRebateLabel(event.currentTarget.value)}
                />
              </label>
              <label class="sa-field">
                <span>{labels.amountRM}</span>
                <input
                  type="number"
                  min={0}
                  step={100}
                  value={rebateAmount}
                  placeholder="2000"
                  onInput={(event) =>
                    setRebateAmount(event.currentTarget.value)
                  }
                />
              </label>
            </div>
            <div class="sa-file-actions">
              <button
                class="sa-btn sm primary"
                type="button"
                onClick={saveRebate}
              >
                {labels.save}
              </button>
              <button
                class="sa-btn sm"
                type="button"
                onClick={() => setReveal(false)}
              >
                {labels.cancel}
              </button>
            </div>
          </div>
        ) : (
          <button
            class="sa-btn sm"
            type="button"
            onClick={() => setReveal(true)}
          >
            + {labels.extraRebate}
          </button>
        )}
        <div class="sa-quote-row">
          <span>{labels.loan}</span>
          <span class="sa-quote-value">{formatRM(quote.carLoan)}</span>
        </div>
        {quote.extrasTotal > 0 && (
          <div class="sa-quote-row">
            <span>{labels.extras}</span>
            <span class="sa-quote-value">{formatRM(quote.extrasTotal)}</span>
          </div>
        )}
        {quote.extrasTotal > 0 && (
          <div class="sa-quote-row">
            <span>{labels.totalLoan}</span>
            <span class="sa-quote-value">{formatRM(quote.loan)}</span>
          </div>
        )}
        <div class="sa-quote-row">
          <span>{labels.total}</span>
          <span class="sa-quote-value">{formatRM(quote.payable)}</span>
        </div>
        {quote.warnings.length > 0 && (
          <ul class="sa-warnings">
            {quote.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
