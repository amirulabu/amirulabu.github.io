import { useState } from "preact/hooks";
import {
  formatRM,
  quoteLabels,
  saQuote,
  type CarModel,
  type Extra,
  type Lang,
  type Rebate,
  type SaQuote,
  type Settings,
  type Spec,
  type Variant,
} from "../../lib/sa";

export interface VariantViewProps {
  model: CarModel;
  variant: Variant;
  settings: Settings;
  lang: Lang;
  present: boolean;
  onBack: () => void;
  onTogglePresent: () => void;
  onCopy: () => void;
  onLangChange: (lang: Lang) => void;
  onUpdateVariant: (patch: Partial<Variant>) => void;
  onUpdateSpec: (patch: Partial<Spec>) => void;
  onAddRebate: () => void;
  onUpdateRebate: (id: string, patch: Partial<Rebate>) => void;
  onRemoveRebate: (id: string) => void;
  onUpdateSettings: (patch: Partial<Settings>) => void;
  onAddExtra: () => void;
  onUpdateExtra: (id: string, patch: Partial<Extra>) => void;
  onRemoveExtra: (id: string) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

const numberFrom = (raw: string, fallback = 0) => {
  const parsed = Number.parseFloat(raw.replace(/[,\s]/g, ""));
  return Number.isFinite(parsed) ? parsed : fallback;
};

function modelHeading(model: CarModel): string {
  const brand = model.brand.trim();
  const name = model.name.trim();
  if (!brand) return name || "Untitled model";
  if (!name) return brand;
  const lowerName = name.toLowerCase();
  const lowerBrand = brand.toLowerCase();
  if (lowerName.startsWith(lowerBrand)) return name;
  return `${brand} ${name}`;
}

export default function VariantView(props: VariantViewProps) {
  const { model, variant, settings, lang, present } = props;
  const labels = quoteLabels(lang);
  const quote = saQuote(variant, settings);
  const [editing, setEditing] = useState(
    () => !variant.name.trim() || variant.price <= 0,
  );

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

  if (present) {
    return (
      <PresentView
        heading={heading || "Untitled model"}
        variant={variant}
        settings={settings}
        lang={lang}
        quote={quote}
        specLine={specLine}
        onCopy={props.onCopy}
        onExit={props.onTogglePresent}
      />
    );
  }

  return (
    <section class="sa-shell">
      <div class="sa-detail-head">
        <div>
          <button class="sa-btn sm" type="button" onClick={props.onBack}>
            ← All cars
          </button>
          <h2 class="sa-detail-title">
            {heading || "Untitled model"} — {variant.name.trim() || "variant"}
          </h2>
          <p class="sa-detail-sub">{specLine || "No spec yet"}</p>
        </div>
        <div class="sa-card-actions">
          <button
            class="sa-btn primary"
            type="button"
            onClick={props.onTogglePresent}
          >
            Present
          </button>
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
            Copy text
          </button>
        </div>
      </div>

      <div class="sa-detail-grid">
        <div class="sa-quote">
          <div class="sa-quote-row hero">
            <span>{labels.monthly}</span>
            <span class="sa-quote-value">{formatRM(quote.monthlyRounded)}</span>
          </div>
          <div class="sa-quote-row">
            <span>{labels.price}</span>
            <span class="sa-quote-value">{formatRM(variant.price)}</span>
          </div>
          {variant.rebates.map((rebate) => (
            <div class="sa-quote-row rebate" key={rebate.id}>
              <span>{rebate.label.trim() || labels.rebate}</span>
              <span class="sa-quote-value">-{formatRM(rebate.amount)}</span>
            </div>
          ))}
          <div class="sa-quote-row">
            <span>{labels.net}</span>
            <span class="sa-quote-value">
              {formatRM(quote.priceAfterRebate)}
            </span>
          </div>
          <div class="sa-quote-row">
            <span>
              {labels.deposit} ({quote.depositPercent.toFixed(1)}%)
            </span>
            <span class="sa-quote-value">{formatRM(quote.deposit)}</span>
          </div>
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

        <div class="sa-stack">
          <div class="sa-panel">
            <h3 class="sa-panel-title">Loan terms</h3>
            <label class="sa-field">
              <span>
                Interest rate (flat):{" "}
                <strong>{settings.rate.toFixed(2)}%</strong>
              </span>
              <input
                type="range"
                min={0}
                max={15}
                step={0.05}
                value={settings.rate}
                onInput={(event) =>
                  props.onUpdateSettings({
                    rate: numberFrom(event.currentTarget.value),
                  })
                }
              />
            </label>
            <label class="sa-field">
              <span>
                Tenure: <strong>{settings.years} years</strong>
              </span>
              <input
                type="range"
                min={1}
                max={9}
                step={1}
                value={settings.years}
                onInput={(event) =>
                  props.onUpdateSettings({
                    years: Math.round(numberFrom(event.currentTarget.value, 9)),
                  })
                }
              />
            </label>
            <label class="sa-field">
              <span>Deposit (RM)</span>
              <input
                type="number"
                min={0}
                step={500}
                value={settings.deposit}
                onInput={(event) =>
                  props.onUpdateSettings({
                    deposit: Math.max(0, numberFrom(event.currentTarget.value)),
                  })
                }
              />
            </label>
            <p class="sa-sub">
              Terms are shared by every car. Deposit applies to the net price
              after rebates.
            </p>
          </div>

          <div class="sa-panel">
            <h3 class="sa-panel-title">
              Extras
              <label class="sa-toggle">
                <input
                  type="checkbox"
                  checked={settings.extrasEnabled}
                  onChange={(event) =>
                    props.onUpdateSettings({
                      extrasEnabled: event.currentTarget.checked,
                    })
                  }
                />
                finance into loan
              </label>
            </h3>
            {settings.extrasEnabled && (
              <>
                {settings.extras.map((extra) => (
                  <div class="sa-line-row" key={extra.id}>
                    <input
                      type="text"
                      value={extra.label}
                      placeholder="Insurance"
                      onInput={(event) =>
                        props.onUpdateExtra(extra.id, {
                          label: event.currentTarget.value,
                        })
                      }
                    />
                    <input
                      type="number"
                      min={0}
                      step={100}
                      value={extra.amount}
                      onInput={(event) =>
                        props.onUpdateExtra(extra.id, {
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
                      aria-label="Remove extra"
                      onClick={() => props.onRemoveExtra(extra.id)}
                    >
                      ×
                    </button>
                  </div>
                ))}
                <button
                  class="sa-btn sm"
                  type="button"
                  onClick={props.onAddExtra}
                >
                  + Extra
                </button>
                <p class="sa-sub">
                  Extras are added to the loan, so they raise the instalment.
                </p>
              </>
            )}
          </div>
        </div>
      </div>

      <div class="sa-panel">
        <h3 class="sa-panel-title">
          Car details
          <button
            class="sa-btn sm"
            type="button"
            onClick={() => setEditing(!editing)}
          >
            {editing ? "Done" : "Edit"}
          </button>
        </h3>

        {editing ? (
          <div class="sa-stack">
            <div class="sa-field-grid">
              <label class="sa-field">
                <span>Variant name</span>
                <input
                  type="text"
                  value={variant.name}
                  placeholder="1.5 Premium"
                  onInput={(event) =>
                    props.onUpdateVariant({ name: event.currentTarget.value })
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
                    props.onUpdateVariant({
                      price: Math.max(0, numberFrom(event.currentTarget.value)),
                    })
                  }
                />
              </label>
            </div>

            <div class="sa-field-grid">
              <label class="sa-field">
                <span>Engine</span>
                <input
                  type="text"
                  value={variant.spec.engine}
                  placeholder="1.5L turbo"
                  onInput={(event) =>
                    props.onUpdateSpec({ engine: event.currentTarget.value })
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
                    props.onUpdateSpec({
                      transmission: event.currentTarget.value,
                    })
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
                    props.onUpdateSpec({ fuel: event.currentTarget.value })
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
                    props.onUpdateSpec({ seats: event.currentTarget.value })
                  }
                />
              </label>
            </div>

            <div>
              <p class="sa-field-label">Rebates</p>
              {variant.rebates.map((rebate) => (
                <div class="sa-line-row" key={rebate.id}>
                  <input
                    type="text"
                    value={rebate.label}
                    placeholder="Year-end discount"
                    onInput={(event) =>
                      props.onUpdateRebate(rebate.id, {
                        label: event.currentTarget.value,
                      })
                    }
                  />
                  <input
                    type="number"
                    min={0}
                    step={100}
                    value={rebate.amount}
                    onInput={(event) =>
                      props.onUpdateRebate(rebate.id, {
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
                    aria-label="Remove rebate"
                    onClick={() => props.onRemoveRebate(rebate.id)}
                  >
                    ×
                  </button>
                </div>
              ))}
              <button
                class="sa-btn sm"
                type="button"
                onClick={props.onAddRebate}
              >
                + Rebate
              </button>
            </div>

            <label class="sa-field">
              <span>Variant notes</span>
              <textarea
                rows={2}
                value={variant.notes}
                placeholder="Colour, stock, accessories included…"
                onInput={(event) =>
                  props.onUpdateVariant({ notes: event.currentTarget.value })
                }
              />
            </label>
          </div>
        ) : (
          <dl class="sa-facts">
            <div>
              <dt>List price</dt>
              <dd>{formatRM(variant.price)}</dd>
            </div>
            <div>
              <dt>Rebates</dt>
              <dd>
                {variant.rebates.length
                  ? `${variant.rebates.length} · -${formatRM(quote.rebateTotal)}`
                  : "none"}
              </dd>
            </div>
            <div>
              <dt>Net price</dt>
              <dd>{formatRM(quote.priceAfterRebate)}</dd>
            </div>
            <div>
              <dt>Deposit</dt>
              <dd>{formatRM(quote.deposit)}</dd>
            </div>
          </dl>
        )}

        {variant.notes.trim() && !editing && (
          <p class="sa-sub">{variant.notes}</p>
        )}
      </div>

      <div class="sa-file-actions">
        <button class="sa-btn sm" type="button" onClick={props.onDuplicate}>
          Duplicate variant
        </button>
        <button class="sa-btn sm danger" type="button" onClick={props.onDelete}>
          Delete variant
        </button>
      </div>
    </section>
  );
}

interface PresentViewProps {
  heading: string;
  variant: Variant;
  settings: Settings;
  lang: Lang;
  quote: SaQuote;
  specLine: string;
  onCopy: () => void;
  onExit: () => void;
}

function PresentView({
  heading,
  variant,
  settings,
  lang,
  quote,
  specLine,
  onCopy,
  onExit,
}: PresentViewProps) {
  const labels = quoteLabels(lang);

  return (
    <section class="sa-present">
      <div>
        <h2 class="sa-present-model">{heading}</h2>
        <p class="sa-present-variant">{variant.name.trim() || "Variant"}</p>
        {specLine && <p class="sa-present-spec">{specLine}</p>}
      </div>

      <div class="sa-present-hero">
        <span class="sa-present-label">{labels.monthly}</span>
        <span class="sa-present-value">{formatRM(quote.monthlyRounded)}</span>
        <span class="sa-present-sub">
          {settings.years} {labels.years} · {settings.rate.toFixed(2)}%{" "}
          {labels.perYear}
        </span>
      </div>

      <dl class="sa-present-facts">
        <div>
          <dt>{labels.price}</dt>
          <dd>{formatRM(variant.price)}</dd>
        </div>
        {quote.rebateTotal > 0 && (
          <div>
            <dt>{labels.rebates}</dt>
            <dd class="rebate">-{formatRM(quote.rebateTotal)}</dd>
          </div>
        )}
        <div>
          <dt>{labels.net}</dt>
          <dd>{formatRM(quote.priceAfterRebate)}</dd>
        </div>
        <div>
          <dt>{labels.deposit}</dt>
          <dd>{formatRM(quote.deposit)}</dd>
        </div>
        <div>
          <dt>{labels.loan}</dt>
          <dd>{formatRM(quote.loan)}</dd>
        </div>
        <div>
          <dt>{labels.total}</dt>
          <dd>{formatRM(quote.payable)}</dd>
        </div>
      </dl>

      {quote.warnings.length > 0 && (
        <ul class="sa-warnings">
          {quote.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      )}

      <div class="sa-present-actions">
        <button class="sa-btn primary" type="button" onClick={onCopy}>
          Copy text
        </button>
        <button class="sa-btn" type="button" onClick={onExit}>
          Exit present
        </button>
      </div>
    </section>
  );
}
