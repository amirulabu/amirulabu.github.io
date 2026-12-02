import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  DEFAULT_COVER,
  LINK_PARAM,
  NCD_OPTIONS,
  RATE_MAX,
  YEARS_MAX,
  buildQuoteText,
  findVariant,
  formatRM,
  isVariantComplete,
  modelHeading,
  newId,
  quoteLabels,
  saQuote,
  type CarModel,
  type CoverOptions,
  type Lang,
  type Rebate,
  type Settings,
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

/**
 * The BM/EN switch only shapes the copied text, never the app chrome. The
 * choice persists so a salesperson picks it once.
 */
const QUOTE_LANG_KEY = "carSalesAdvisor_quoteLang";

const readStoredLang = (): Lang => {
  try {
    return localStorage.getItem(QUOTE_LANG_KEY) === "en" ? "en" : "bm";
  } catch {
    return "bm";
  }
};

const storeLang = (lang: Lang) => {
  try {
    localStorage.setItem(QUOTE_LANG_KEY, lang);
  } catch {
    // Private mode: the toggle still works for this visit.
  }
};

/** Picker search survives the round-trip to a quote, even across a reload. */
const PICKER_QUERY_KEY = "carSalesAdvisor_pickerQuery";
/** Scroll offset of the picker to restore on return from a quote. */
const PICKER_SCROLL_KEY = "carSalesAdvisor_pickerScroll";

const readPickerQuery = (): string => {
  try {
    return sessionStorage.getItem(PICKER_QUERY_KEY) ?? "";
  } catch {
    return "";
  }
};

const savePickerQuery = (query: string) => {
  try {
    sessionStorage.setItem(PICKER_QUERY_KEY, query);
  } catch {
    // Session storage full or blocked: search still works, just unremembered.
  }
};

const savePickerScroll = (offset: number) => {
  try {
    sessionStorage.setItem(PICKER_SCROLL_KEY, String(offset));
  } catch {
    // Same deal: returning lands at the top, nothing breaks.
  }
};

const readPickerScroll = (): number => {
  try {
    const raw = sessionStorage.getItem(PICKER_SCROLL_KEY);
    const offset = raw === null ? NaN : Number(raw);
    return Number.isFinite(offset) ? offset : 0;
  } catch {
    return 0;
  }
};

/**
 * Negotiation happens on a throwaway draft: the catalog variant and the
 * editor defaults stay untouched, and the draft dies with the visit.
 */
interface NegotiationDraft {
  years: number;
  rate: number;
  deposit: number;
  rebates: Rebate[];
  ncd: number;
  windscreen: boolean;
  perils: boolean;
  tradeIn: number;
}

const draftFrom = (settings: Settings, variant: Variant): NegotiationDraft => ({
  years: settings.years,
  rate: settings.rate,
  deposit: settings.deposit,
  rebates: [],
  ncd: DEFAULT_COVER.ncd,
  windscreen: variant.insurance.windscreen > 0,
  perils: false,
  tradeIn: 0,
});

export default function QuoteApp() {
  const { store, storeEpoch, status, setStatus } = useSaStore();
  const [variantId, setVariantId] = useState<string | null>(() =>
    readVariantParam(),
  );
  const [lang, setLang] = useState<Lang>(() => readStoredLang());
  const [query, setQuery] = useState<string>(() => readPickerQuery());
  const refocusPicker = useRef(false);
  // True when the quote entry was pushed from the picker, so Back can pop it
  // instead of stacking a second picker entry that reopens the quote.
  const cameFromPicker = useRef(false);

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

  const changeLang = (next: Lang) => {
    setLang(next);
    storeLang(next);
  };

  // Remember the picker search so it survives a reload as well as the
  // round-trip to a quote.
  useEffect(() => {
    savePickerQuery(query);
  }, [query]);

  // The picker re-renders after the popstate, so the browser's own scroll
  // restore has nothing to land on. We own it explicitly instead.
  useEffect(() => {
    try {
      window.history.scrollRestoration = "manual";
    } catch {
      // Older browsers keep "auto"; restoring is best-effort anyway.
    }
  }, []);

  // Browser back/forward between the picker and a quote.
  useEffect(() => {
    const onPopState = () => {
      const next = readVariantParam();
      cameFromPicker.current = next !== null;
      setVariantId((current) => {
        if (current && !next) refocusPicker.current = true;
        return next;
      });
    };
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
    savePickerScroll(window.scrollY);
    cameFromPicker.current = true;
    pushUrlParam(id);
    setVariantId(id);
    window.scrollTo(0, 0);
  };

  const closeVariant = () => {
    if (cameFromPicker.current) {
      // The picker entry is still beneath us: pop to it instead of pushing a
      // duplicate that would reopen the quote on the next browser Back.
      window.history.back();
      return;
    }
    // Landed straight on this quote via URL: there is no picker entry to
    // pop to, so add one.
    refocusPicker.current = true;
    pushUrlParam(null);
    setVariantId(null);
  };

  /** Swap variants from the sheet's dropdown without touching the picker. */
  const swapVariant = (id: string) => {
    if (id === variantId) return;
    pushUrlParam(id);
    setVariantId(id);
    window.scrollTo(0, 0);
  };

  // Back on the picker: restore the search and the scroll offset (even a
  // zero offset, since we scrolled to the top when opening the quote).
  useEffect(() => {
    if (selected || !refocusPicker.current) return;
    refocusPicker.current = false;
    window.scrollTo(0, readPickerScroll());
  }, [selected]);

  if (!store) {
    return (
      <div class="sa-shell">
        <p class="sa-loading">{quoteLabels("en").loading}</p>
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
          key={`${selected.variant.id}:${storeEpoch}`}
          cars={store.cars}
          model={selected.model}
          variant={selected.variant}
          settings={store.settings}
          lang={lang}
          onLangChange={changeLang}
          onBack={closeVariant}
          onOpenVariant={swapVariant}
          onStatus={setStatus}
        />
      ) : (
        <Picker
          cars={store.cars}
          settings={store.settings}
          lang="en"
          query={query}
          onQueryChange={setQuery}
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
  query: string;
  onQueryChange: (query: string) => void;
  onOpen: (variantId: string) => void;
}

function Picker({
  cars,
  settings,
  lang,
  query,
  onQueryChange,
  onOpen,
}: PickerProps) {
  const labels = quoteLabels(lang);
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
          aria-label={labels.search}
          placeholder={labels.search}
          value={query}
          onInput={(event) => onQueryChange(event.currentTarget.value)}
        />
      </div>

      <p class="sa-sub">
        Monthly estimates use the default rate, deposit and tenure set in the
        catalog editor.
      </p>

      {visible.length === 0 && (
        <div class="sa-empty">{labels.noMatch.replace("{query}", query)}</div>
      )}

      <div class="sa-model-grid">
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
      </div>
    </section>
  );
}

interface QuoteViewProps {
  cars: CarModel[];
  model: CarModel;
  variant: Variant;
  /** The catalog defaults; negotiation drafts on top of these. */
  settings: Settings;
  lang: Lang;
  onLangChange: (lang: Lang) => void;
  onBack: () => void;
  onOpenVariant: (variantId: string) => void;
  onStatus: (message: string) => void;
}

function QuoteView(props: QuoteViewProps) {
  const { cars, model, variant, settings, lang } = props;
  const chrome = quoteLabels("en");
  const [draft, setDraft] = useState<NegotiationDraft>(() =>
    draftFrom(settings, variant),
  );
  const [revealRebate, setRevealRebate] = useState(false);
  const [rebateLabel, setRebateLabel] = useState("");
  const [rebateAmount, setRebateAmount] = useState("");
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<number | undefined>(undefined);
  const paymentRef = useRef<HTMLParagraphElement>(null);
  const [paymentVisible, setPaymentVisible] = useState(true);

  const complete = isVariantComplete(variant);
  const draftVariant: Variant = draft.rebates.length
    ? { ...variant, rebates: [...variant.rebates, ...draft.rebates] }
    : variant;
  const draftSettings: Settings = {
    ...settings,
    years: draft.years,
    rate: draft.rate,
    deposit: draft.deposit,
  };
  const cover: CoverOptions = {
    ncd: draft.ncd,
    windscreen: draft.windscreen,
    perils: draft.perils,
    tradeIn: draft.tradeIn,
  };
  const quote = saQuote(draftVariant, draftSettings, cover);
  const dirty =
    draft.rebates.length > 0 ||
    draft.years !== settings.years ||
    draft.rate !== settings.rate ||
    draft.deposit !== settings.deposit ||
    draft.ncd !== DEFAULT_COVER.ncd ||
    draft.windscreen !== variant.insurance.windscreen > 0 ||
    draft.perils ||
    draft.tradeIn > 0;

  const heading = modelHeading(model);
  const specLine = [
    variant.spec.engine.trim(),
    variant.spec.transmission.trim(),
    variant.spec.fuel.trim(),
    variant.spec.seats.trim()
      ? `${variant.spec.seats.trim()} ${chrome.seats}`
      : "",
  ]
    .filter(Boolean)
    .join(" | ");

  // The sticky bar follows the monthly payment itself, not the whole hero:
  // at maximum scroll the hero's facts can stay on screen after the payment
  // is gone, and that is exactly when the bar must appear.
  useEffect(() => {
    if (!paymentRef.current || typeof IntersectionObserver === "undefined")
      return;
    const observer = new IntersectionObserver(
      (entries) => setPaymentVisible(entries[0]?.isIntersecting ?? true),
      { threshold: 0 },
    );
    observer.observe(paymentRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(
    () => () => {
      if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
    },
    [],
  );

  const resetDraft = () => {
    setDraft(draftFrom(settings, variant));
    // A pending rebate form is part of the draft: drop it too.
    setRevealRebate(false);
    setRebateLabel("");
    setRebateAmount("");
  };

  const saveRebate = () => {
    const amount = Math.max(0, numberFrom(rebateAmount));
    // Nothing to negotiate: discard the form instead of adding a blank line.
    if (amount <= 0) {
      setRebateLabel("");
      setRebateAmount("");
      setRevealRebate(false);
      return;
    }
    // Keep an empty label empty: the quote text falls back to a translated
    // generic name, so the copied line matches the chosen language.
    setDraft((current) => ({
      ...current,
      rebates: [
        ...current.rebates,
        {
          id: newId(),
          label: rebateLabel.trim(),
          amount,
          negotiated: true,
        },
      ],
    }));
    setRebateLabel("");
    setRebateAmount("");
    setRevealRebate(false);
  };

  const removeDraftRebate = (rebateId: string) =>
    setDraft((current) => ({
      ...current,
      rebates: current.rebates.filter((rebate) => rebate.id !== rebateId),
    }));

  const copyQuote = async () => {
    if (!complete) return;
    const text = buildQuoteText({
      model,
      variant: draftVariant,
      settings: draftSettings,
      lang,
      cover,
    });
    const ok = await copyText(text);
    props.onStatus(ok ? chrome.copied : chrome.copyFailed);
    if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
    if (ok) {
      setCopied(true);
      copiedTimer.current = window.setTimeout(() => setCopied(false), 2500);
    }
  };

  const patchDraft = (patch: Partial<NegotiationDraft>) =>
    setDraft((current) => ({ ...current, ...patch }));

  return (
    <section class="sa-shell sa-detail">
      <div class="sa-detail-head">
        <button class="sa-btn sm" type="button" onClick={props.onBack}>
          ← {chrome.allQuotes}
        </button>
        <div class="sa-card-actions">
          <button
            class="sa-btn sm"
            type="button"
            disabled={!dirty}
            onClick={resetDraft}
          >
            {chrome.resetDefaults}
          </button>
          <a class="sa-btn sm" href={`/sa/edit/?v=${variant.id}`}>
            {chrome.editVariant}
          </a>
        </div>
      </div>

      <article class="sa-sheet">
        <div class="sa-sheet-head">
          <label class="sa-vehicle">
            <span class="sa-vehicle-label">{chrome.vehicle}</span>
            <select
              class="sa-vehicle-select"
              value={variant.id}
              onChange={(event) =>
                props.onOpenVariant(event.currentTarget.value)
              }
            >
              {cars.flatMap((entry) =>
                entry.variants.map((option) => (
                  <option value={option.id} key={option.id}>
                    {[
                      modelHeading(entry) || chrome.untitledModel,
                      option.name.trim() || chrome.untitledVariant,
                    ].join(" · ")}
                  </option>
                )),
              )}
            </select>
          </label>
        </div>

        <header class="sa-sheet-hero">
          <h2 class="sa-quote-heading">{heading || chrome.untitledModel}</h2>
          <p class="sa-quote-variant">
            {variant.name.trim() || chrome.variantFallback}
          </p>
          {specLine && <p class="sa-quote-spec">{specLine}</p>}
        </header>

        <div class="sa-instalment">
          <p class="sa-instalment-label">{chrome.monthly}</p>
          <p class="sa-instalment-bar" ref={paymentRef}>
            <span class="sa-instalment-value">
              {complete ? formatRM(quote.monthlyRounded) : "—"}
            </span>
            {complete && (
              <span class="sa-instalment-per">{chrome.perMonth}</span>
            )}
          </p>
          <div class="sa-terms">
            <label class="sa-term">
              <span class="sa-term-label">{chrome.tenure}</span>
              <select
                class="sa-term-select"
                value={draft.years}
                onChange={(event) =>
                  patchDraft({
                    years: Math.round(
                      numberFrom(event.currentTarget.value, settings.years),
                    ),
                  })
                }
              >
                {Array.from({ length: YEARS_MAX }, (_, index) => index + 1).map(
                  (years) => (
                    <option value={years} key={years}>
                      {years} {years === 1 ? "year" : chrome.years}
                    </option>
                  ),
                )}
              </select>
            </label>
            <label class="sa-term">
              <span class="sa-term-label">{chrome.rate}</span>
              <span class="sa-term-field">
                <input
                  class="sa-term-input"
                  type="number"
                  min={0}
                  max={RATE_MAX}
                  step={0.05}
                  value={draft.rate}
                  onInput={(event) =>
                    patchDraft({
                      rate: Math.min(
                        RATE_MAX,
                        Math.max(0, numberFrom(event.currentTarget.value)),
                      ),
                    })
                  }
                />
                <span class="sa-term-unit">%</span>
              </span>
            </label>
          </div>
        </div>

        {complete ? (
          <section class="sa-quote" aria-labelledby="sa-breakdown-title">
            <h2 id="sa-breakdown-title">{chrome.priceDetails}</h2>
            <dl class="sa-quote-ledger">
              <div class="sa-quote-row sa-row-retail">
                <dt>{chrome.price}</dt>
                <dd class="sa-quote-value">{formatRM(variant.price)}</dd>
              </div>
              {variant.insurance.premium > 0 && (
                <div class="sa-quote-row sa-row-cover">
                  <dt>{chrome.insurance}</dt>
                  <dd class="sa-quote-value">
                    <span>{formatRM(quote.insurance)}</span>
                    <select
                      class="sa-inline-select"
                      aria-label={chrome.ncd}
                      value={draft.ncd}
                      onChange={(event) =>
                        patchDraft({
                          ncd: numberFrom(event.currentTarget.value),
                        })
                      }
                    >
                      {NCD_OPTIONS.map((ncd) => (
                        <option value={ncd} key={ncd}>
                          {ncd.toFixed(2)}%
                        </option>
                      ))}
                    </select>
                  </dd>
                </div>
              )}
              {variant.insurance.windscreen > 0 && (
                <div class="sa-quote-row sa-row-cover">
                  <dt>{chrome.windscreen}</dt>
                  <dd class="sa-quote-value">
                    <select
                      class="sa-inline-select"
                      aria-label={chrome.windscreen}
                      value={draft.windscreen ? "yes" : "no"}
                      onChange={(event) =>
                        patchDraft({
                          windscreen: event.currentTarget.value === "yes",
                        })
                      }
                    >
                      <option value="yes">{chrome.yes}</option>
                      <option value="no">{chrome.no}</option>
                    </select>
                    <span>{formatRM(quote.windscreen)}</span>
                  </dd>
                </div>
              )}
              {variant.insurance.perils > 0 && (
                <div class="sa-quote-row sa-row-cover">
                  <dt>{chrome.perils}</dt>
                  <dd class="sa-quote-value">
                    <select
                      class="sa-inline-select"
                      aria-label={chrome.perils}
                      value={draft.perils ? "yes" : "no"}
                      onChange={(event) =>
                        patchDraft({
                          perils: event.currentTarget.value === "yes",
                        })
                      }
                    >
                      <option value="yes">{chrome.yes}</option>
                      <option value="no">{chrome.no}</option>
                    </select>
                    <span>{formatRM(quote.perils)}</span>
                  </dd>
                </div>
              )}
              {[...variant.rebates, ...draft.rebates].map((rebate, index) => (
                <div class="sa-quote-row sa-row-rebate" key={rebate.id}>
                  <dt>{rebate.label.trim() || chrome.rebate}</dt>
                  <dd class="sa-quote-value">
                    {index >= variant.rebates.length && (
                      <button
                        class="sa-icon-btn"
                        type="button"
                        aria-label={`${chrome.removeRebate}: ${rebate.label.trim() || chrome.rebate}`}
                        onClick={() => removeDraftRebate(rebate.id)}
                      >
                        ×
                      </button>
                    )}
                    <span>−{formatRM(rebate.amount)}</span>
                  </dd>
                </div>
              ))}
              <div class="sa-quote-row sa-row-tradein">
                <dt>{chrome.tradeIn}</dt>
                <dd class="sa-quote-value">
                  <span class="sa-minus">−</span>
                  <input
                    class="sa-inline-input"
                    type="number"
                    min={0}
                    step={100}
                    aria-label={chrome.tradeIn}
                    value={draft.tradeIn || ""}
                    placeholder="0"
                    onInput={(event) =>
                      patchDraft({
                        tradeIn: Math.max(
                          0,
                          numberFrom(event.currentTarget.value),
                        ),
                      })
                    }
                  />
                </dd>
              </div>
              <div class="sa-quote-row sa-row-subtotal">
                <dt>{chrome.otr}</dt>
                <dd class="sa-quote-value">
                  {formatRM(quote.priceAfterRebate)}
                </dd>
              </div>
              <div class="sa-quote-row sa-row-deposit">
                <dt>
                  {chrome.downPayment}
                  <span class="sa-row-note">
                    {quote.depositPercent.toFixed(1)}%
                  </span>
                </dt>
                <dd class="sa-quote-value">
                  <span class="sa-minus">−</span>
                  <input
                    class="sa-inline-input"
                    type="number"
                    min={0}
                    step={500}
                    aria-label={chrome.downPayment}
                    value={draft.deposit || ""}
                    placeholder="0"
                    onInput={(event) =>
                      patchDraft({
                        deposit: Math.max(
                          0,
                          numberFrom(event.currentTarget.value),
                        ),
                      })
                    }
                  />
                </dd>
              </div>
              <div class="sa-quote-row sa-row-subtotal">
                <dt>{chrome.loanAmount}</dt>
                <dd class="sa-quote-value">{formatRM(quote.carLoan)}</dd>
              </div>
              {quote.extrasTotal > 0 && (
                <>
                  {variant.extras
                    .filter((extra) => extra.amount > 0)
                    .map((extra) => (
                      <div class="sa-quote-row sa-row-extras" key={extra.id}>
                        <dt>{extra.label.trim() || chrome.extra}</dt>
                        <dd class="sa-quote-value">
                          +{formatRM(extra.amount)}
                        </dd>
                      </div>
                    ))}
                  <div class="sa-quote-row sa-row-subtotal">
                    <dt>{chrome.totalLoan}</dt>
                    <dd class="sa-quote-value">{formatRM(quote.loan)}</dd>
                  </div>
                </>
              )}
              {quote.interest > 0 && (
                <div class="sa-quote-row sa-row-extras">
                  <dt>{chrome.interest}</dt>
                  <dd class="sa-quote-value">+{formatRM(quote.interest)}</dd>
                </div>
              )}
              <div class="sa-quote-row sa-row-payable">
                <dt>
                  {chrome.total}{" "}
                  <span>
                    Over {draftSettings.years}{" "}
                    {draftSettings.years === 1 ? "year" : chrome.years}
                  </span>
                </dt>
                <dd class="sa-quote-value">{formatRM(quote.payable)}</dd>
              </div>
            </dl>

            {revealRebate ? (
              <div class="sa-extra-rebate">
                <div class="sa-field-grid">
                  <label class="sa-field">
                    <span>{chrome.extraRebate}</span>
                    <input
                      type="text"
                      value={rebateLabel}
                      placeholder={chrome.extraRebate}
                      onInput={(event) =>
                        setRebateLabel(event.currentTarget.value)
                      }
                    />
                  </label>
                  <label class="sa-field">
                    <span>{chrome.amountRM}</span>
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
                    {chrome.save}
                  </button>
                  <button
                    class="sa-btn sm"
                    type="button"
                    onClick={() => setRevealRebate(false)}
                  >
                    {chrome.cancel}
                  </button>
                </div>
              </div>
            ) : (
              <button
                class="sa-btn sm"
                type="button"
                onClick={() => setRevealRebate(true)}
              >
                + {chrome.extraRebate}
              </button>
            )}

            {quote.warnings.length > 0 && (
              <ul class="sa-warnings">
                {quote.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            )}

            <div class="sa-copy-row">
              <div class="sa-lang" role="group" aria-label={chrome.quoteLang}>
                <span class="sa-lang-label">{chrome.quoteLang}</span>
                <button
                  class={lang === "bm" ? "sa-btn sm active" : "sa-btn sm"}
                  type="button"
                  aria-pressed={lang === "bm"}
                  onClick={() => props.onLangChange("bm")}
                >
                  BM
                </button>
                <button
                  class={lang === "en" ? "sa-btn sm active" : "sa-btn sm"}
                  type="button"
                  aria-pressed={lang === "en"}
                  onClick={() => props.onLangChange("en")}
                >
                  EN
                </button>
              </div>
              <button
                class="sa-btn primary"
                type="button"
                onClick={() => void copyQuote()}
              >
                {copied ? chrome.copiedShort : chrome.copyQuote}
              </button>
            </div>
            <p class="sa-sub">{chrome.negotiateNote}</p>
          </section>
        ) : (
          <div class="sa-empty">
            <p>{chrome.incompleteHint}</p>
            <a class="sa-btn" href={`/sa/edit/?v=${variant.id}`}>
              {chrome.editVariant}
            </a>
          </div>
        )}
      </article>

      {!paymentVisible && complete && (
        <div class="sa-mobile-bar">
          <span class="sa-mobile-bar-amount">
            {formatRM(quote.monthlyRounded)}
            {chrome.perMonth}
          </span>
          <button
            class="sa-btn primary"
            type="button"
            onClick={() => void copyQuote()}
          >
            {copied ? chrome.copiedShort : chrome.copyQuote}
          </button>
        </div>
      )}
    </section>
  );
}
