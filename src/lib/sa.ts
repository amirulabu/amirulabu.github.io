import { flatRateDepositQuote, type LoanQuote } from "./loan.ts";

export interface Rebate {
  id: string;
  label: string;
  amount: number;
  /** True only for rebates added on the quote page; only those are removable there. */
  negotiated?: boolean;
}

/** Extra cost line, financed into the loan (insurance, coating, accessories). */
export interface Extra {
  id: string;
  label: string;
  amount: number;
}

export interface Spec {
  engine: string;
  transmission: string;
  fuel: string;
  seats: string;
}

/** Insurance premiums quoted on top of the retail price. */
export interface Insurance {
  /** Basic premium in ringgit, before any no-claim discount. */
  premium: number;
  /** Windscreen cover premium in ringgit, charged only when cover is on. */
  windscreen: number;
  /** Special perils premium in ringgit, charged only when cover is on. */
  perils: number;
}

/** No-claim discount steps used by Malaysian comprehensive cover. */
export const NCD_OPTIONS = [0, 25, 38.33, 45, 55] as const;

/** Per-quote cover choices; the catalog supplies the premiums. */
export interface CoverOptions {
  /** No-claim discount in percent, applied to the basic premium. */
  ncd: number;
  windscreen: boolean;
  perils: boolean;
  /** Trade-in rebate in ringgit, deducted from the OTR price. */
  tradeIn: number;
}

export const DEFAULT_COVER: CoverOptions = {
  ncd: 0,
  windscreen: false,
  perils: false,
  tradeIn: 0,
};

export interface Variant {
  id: string;
  name: string;
  /** Retail list price in ringgit, before insurance and rebates. */
  price: number;
  insurance: Insurance;
  rebates: Rebate[];
  extras: Extra[];
  spec: Spec;
  notes: string;
}

export interface CarModel {
  id: string;
  name: string;
  brand: string;
  notes: string;
  variants: Variant[];
  updatedAt: string;
}

export interface Settings {
  rate: number;
  years: number;
  /** Deposit typed in ringgit, capped at the net price per quote. */
  deposit: number;
}

export interface Store {
  version: 1;
  cars: CarModel[];
  settings: Settings;
}

export const STORAGE_KEY = "carSalesAdvisor_v1";
export const LINK_PARAM = "data";
/** Past this the link breaks in chat clients and QR scanners. */
export const MAX_LINK_LENGTH = 8000;
export const RATE_MAX = 15;
export const RATE_WARN_ABOVE = 8;
export const YEARS_MIN = 1;
export const YEARS_MAX = 9;

export type Lang = "bm" | "en";

export const DEFAULT_SETTINGS: Settings = {
  rate: 3,
  years: 9,
  deposit: 16000,
};

export function newId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function emptySpec(): Spec {
  return { engine: "", transmission: "", fuel: "", seats: "" };
}

export function emptyInsurance(): Insurance {
  return { premium: 0, windscreen: 0, perils: 0 };
}

export function newVariant(name = "New variant"): Variant {
  return {
    id: newId(),
    name,
    price: 0,
    insurance: emptyInsurance(),
    rebates: [],
    extras: [],
    spec: emptySpec(),
    notes: "",
  };
}

export function newModel(name = "New model"): CarModel {
  return {
    id: newId(),
    name,
    brand: "",
    notes: "",
    variants: [],
    updatedAt: new Date().toISOString(),
  };
}

export function emptyStore(): Store {
  return {
    version: 1,
    cars: [],
    settings: { ...DEFAULT_SETTINGS },
  };
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const toNumber = (value: unknown, fallback = 0): number => {
  const parsed =
    typeof value === "number"
      ? value
      : Number.parseFloat(String(value ?? "").replace(/[,\s]/g, ""));
  return Number.isFinite(parsed) ? parsed : fallback;
};

const toText = (value: unknown): string =>
  typeof value === "string" ? value : "";

const toArray = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : [];

function normaliseRebate(raw: unknown): Rebate {
  const source = (raw ?? {}) as Record<string, unknown>;
  return {
    id: toText(source.id) || newId(),
    label: toText(source.label),
    amount: Math.max(0, toNumber(source.amount)),
    // Keep the quote-page marker, but never let a falsey value linger.
    ...(source.negotiated === true ? { negotiated: true } : {}),
  };
}

function normaliseVariant(raw: unknown): Variant {
  const source = (raw ?? {}) as Record<string, unknown>;
  const spec = (source.spec ?? {}) as Record<string, unknown>;
  const insurance = (source.insurance ?? {}) as Record<string, unknown>;
  return {
    id: toText(source.id) || newId(),
    name: toText(source.name),
    price: Math.max(0, toNumber(source.price)),
    insurance: {
      premium: Math.max(0, toNumber(insurance.premium)),
      windscreen: Math.max(0, toNumber(insurance.windscreen)),
      perils: Math.max(0, toNumber(insurance.perils)),
    },
    rebates: toArray(source.rebates).map(normaliseRebate),
    // Older catalogs kept extras in settings. Do not carry those onto variants.
    extras: toArray(source.extras).map((item) => {
      const entry = (item ?? {}) as Record<string, unknown>;
      return {
        id: toText(entry.id) || newId(),
        label: toText(entry.label),
        amount: Math.max(0, toNumber(entry.amount)),
      };
    }),
    spec: {
      engine: toText(spec.engine),
      transmission: toText(spec.transmission),
      fuel: toText(spec.fuel),
      seats: toText(spec.seats),
    },
    notes: toText(source.notes),
  };
}

function normaliseModel(raw: unknown): CarModel {
  const source = (raw ?? {}) as Record<string, unknown>;
  return {
    id: toText(source.id) || newId(),
    name: toText(source.name),
    brand: toText(source.brand),
    notes: toText(source.notes),
    variants: toArray(source.variants).map(normaliseVariant),
    updatedAt: toText(source.updatedAt) || new Date().toISOString(),
  };
}

export function normaliseSettings(raw: unknown): Settings {
  const source = (raw ?? {}) as Record<string, unknown>;
  return {
    rate: clamp(toNumber(source.rate, DEFAULT_SETTINGS.rate), 0, RATE_MAX),
    years: Math.round(
      clamp(
        toNumber(source.years, DEFAULT_SETTINGS.years),
        YEARS_MIN,
        YEARS_MAX,
      ),
    ),
    deposit: Math.max(0, toNumber(source.deposit, DEFAULT_SETTINGS.deposit)),
  };
}

/**
 * Repair anything that came from localStorage, a file or a link. Returns null
 * when the payload is not a store at all, so callers can refuse it instead of
 * overwriting good data with an empty one.
 */
export function normaliseStore(raw: unknown): Store | null {
  if (!raw || typeof raw !== "object") return null;
  const source = raw as Record<string, unknown>;
  if (!Array.isArray(source.cars)) return null;
  return {
    version: 1,
    cars: source.cars.map(normaliseModel),
    settings: normaliseSettings(source.settings),
  };
}

export interface SaQuote extends LoanQuote {
  rebateTotal: number;
  tradeIn: number;
  extrasTotal: number;
  /** Car loan only, before financed extras. */
  carLoan: number;
  /** Instalment rounded up to the next ringgit, the way it is quoted. */
  monthlyRounded: number;
  depositPercent: number;
  /** Basic premium after the no-claim discount. */
  insurance: number;
  windscreen: number;
  perils: number;
  /** Retail price plus the cover premiums, before rebates. */
  grossPrice: number;
  warnings: string[];
}

export function saQuote(
  variant: Variant,
  settings: Settings,
  cover: Partial<CoverOptions> = {},
): SaQuote {
  const rebateTotal = variant.rebates.reduce(
    (sum, rebate) => sum + Math.max(0, rebate.amount),
    0,
  );
  const extrasTotal = variant.extras.reduce(
    (sum, extra) => sum + Math.max(0, extra.amount),
    0,
  );

  // Windscreen is on whenever the variant prices it, unless the quote says no.
  const insurance =
    variant.insurance.premium *
    (1 - clamp(cover.ncd ?? DEFAULT_COVER.ncd, 0, 100) / 100);
  const windscreen =
    (cover.windscreen ?? variant.insurance.windscreen > 0)
      ? variant.insurance.windscreen
      : 0;
  const perils = cover.perils ? variant.insurance.perils : 0;
  const tradeIn = Math.max(0, cover.tradeIn ?? 0);
  const grossPrice = variant.price + insurance + windscreen + perils;

  const quote = flatRateDepositQuote({
    price: grossPrice,
    rebate: rebateTotal + tradeIn,
    deposit: settings.deposit,
    annualRate: settings.rate,
    years: settings.years,
    financedExtras: extrasTotal,
  });

  const warnings: string[] = [];
  if (variant.price > 0 && rebateTotal + tradeIn > grossPrice) {
    warnings.push("Rebates exceed the list price, so the net price is RM 0.");
  }
  if (quote.priceAfterRebate > 0 && settings.deposit > quote.priceAfterRebate) {
    warnings.push("Deposit is larger than the net price, so the loan is RM 0.");
  }
  if (settings.rate > RATE_WARN_ABOVE) {
    warnings.push(
      `Interest rate ${settings.rate.toFixed(2)}% is high for hire purchase.`,
    );
  }

  return {
    ...quote,
    rebateTotal,
    tradeIn,
    extrasTotal,
    carLoan: quote.loan - extrasTotal,
    monthlyRounded: Math.max(0, Math.ceil(quote.monthly - 1e-9)),
    depositPercent:
      quote.priceAfterRebate > 0
        ? (quote.deposit / quote.priceAfterRebate) * 100
        : 0,
    insurance,
    windscreen,
    perils,
    grossPrice,
    warnings,
  };
}

export function isVariantComplete(variant: Variant): boolean {
  return variant.name.trim() !== "" && variant.price > 0;
}

/**
 * Append a rebate negotiated on the spot (e.g. from the quote page) without
 * mutating the variant. Empty or negative amounts clamp to zero downstream.
 */
export function withRebate(
  variant: Variant,
  label: string,
  amount: number,
): Variant {
  return {
    ...variant,
    rebates: [
      ...variant.rebates,
      { id: newId(), label, amount: Math.max(0, amount), negotiated: true },
    ],
  };
}

export function findVariant(
  store: Store,
  variantId: string,
): { model: CarModel; variant: Variant } | null {
  for (const model of store.cars) {
    const variant = model.variants.find((entry) => entry.id === variantId);
    if (variant) return { model, variant };
  }
  return null;
}

export function formatRM(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  const options: Intl.NumberFormatOptions = Number.isInteger(rounded)
    ? { maximumFractionDigits: 0 }
    : { minimumFractionDigits: 2, maximumFractionDigits: 2 };
  return "RM " + rounded.toLocaleString("en-MY", options);
}

const LABELS = {
  bm: {
    price: "Harga runcit",
    priceDetails: "Butiran harga",
    insurance: "Insurans asas",
    ncd: "NCD",
    windscreen: "Cermin depan",
    perils: "Bencana khas",
    tradeIn: "Rebat tukar beli",
    otr: "Anggaran harga OTR",
    downPayment: "Bayaran pendahuluan",
    loanAmount: "Jumlah pinjaman",
    interest: "Faedah kadar rata",
    yes: "Ya",
    no: "Tidak",
    vehicle: "Kenderaan",
    rebates: "Rebat",
    rebate: "Rebat",
    extras: "Kos tambahan (dibiayai)",
    extra: "Kos tambahan",
    totalLoan: "Jumlah pinjaman",
    rate: "Kadar faedah",
    perYear: "setahun (rata)",
    tenure: "Tempoh",
    years: "tahun",
    months: "bulan",
    monthly: "Ansuran bulanan",
    total: "Jumlah bayaran balik",
    seats: "tempat duduk",
    extraRebate: "Rebat tambahan",
    allCars: "Semua kereta",
    amountRM: "Jumlah (RM)",
    save: "Simpan",
    cancel: "Batal",
    search: "Cari model atau varian",
    emptyTitle: "Belum ada kereta disimpan.",
    emptyHint:
      "Tambah model dan varian dahulu — sebut harga bulanan dibina daripadanya.",
    emptyLink: "Tambah model di editor",
    noMatch: "Tiada padanan",
    noVariants: "Belum ada varian.",
    loading: "Memuatkan kereta anda…",
    copied: "Sebut harga disalin.",
    copyFailed: "Tidak dapat menyalin teks.",
    untitledModel: "Model tanpa nama",
    untitledVariant: "Varian tanpa nama",
    variantFallback: "Varian",
    variantOne: "1 varian",
    variantsN: "{n} varian",
    setPrice: "Tetapkan harga",
    perMonth: "/bulan",
    removeRebate: "Buang rebat",
    allQuotes: "Semua sebut harga",
    editVariant: "Sunting varian",
    copyQuote: "Salin sebut harga",
    copiedShort: "Disalin ✓",
    quoteLang: "Bahasa sebut harga",
    resetDefaults: "Set semula lalai",
    incompleteHint:
      "Varian ini belum ada nama atau harga — lengkapkan di editor untuk menghasilkan sebut harga.",
    negotiateNote:
      "Rundingan hanya untuk sebut harga ini. Katalog kekal dengan rebatnya, dan pelanggan seterusnya bermula dengan nilai lalai.",
  },
  en: {
    price: "Retail price",
    priceDetails: "Price details",
    insurance: "Basic insurance",
    ncd: "NCD",
    windscreen: "Windscreen",
    perils: "Special perils",
    tradeIn: "Trade-in rebate",
    otr: "Est. OTR price",
    downPayment: "Down payment",
    loanAmount: "Loan amount",
    interest: "Flat-rate interest",
    yes: "Yes",
    no: "No",
    vehicle: "Vehicle",
    rebates: "Rebates",
    rebate: "Rebate",
    extras: "Financed extras",
    extra: "Extra",
    totalLoan: "Total loan",
    rate: "Interest rate",
    perYear: "per year (flat)",
    tenure: "Tenure",
    years: "years",
    months: "months",
    monthly: "Monthly instalment",
    total: "Total payable",
    seats: "seats",
    extraRebate: "Extra rebate",
    allCars: "All cars",
    amountRM: "Amount (RM)",
    save: "Save",
    cancel: "Cancel",
    search: "Search cars or variants",
    emptyTitle: "No cars to quote",
    emptyHint: "Add a car and set a variant price in the catalog.",
    emptyLink: "Open catalog editor",
    noMatch: "Nothing matches “{query}”.",
    noVariants: "No variants yet.",
    loading: "Loading your cars…",
    copied: "Quote copied to the clipboard.",
    copyFailed: "Could not copy the text.",
    untitledModel: "Untitled model",
    untitledVariant: "Untitled variant",
    variantFallback: "Variant",
    variantOne: "1 variant",
    variantsN: "{n} variants",
    setPrice: "set price",
    perMonth: "/mo",
    removeRebate: "Remove rebate",
    allQuotes: "All quotes",
    editVariant: "Edit variant",
    copyQuote: "Copy quote",
    copiedShort: "Copied ✓",
    quoteLang: "Quote language",
    resetDefaults: "Reset to defaults",
    incompleteHint:
      "This variant needs a name and a price before it can be quoted.",
    negotiateNote:
      "Negotiations apply to this quote only. The catalog keeps its rebates, and the next customer starts from the defaults.",
  },
} as const;

export type QuoteLabels = (typeof LABELS)[Lang];

export function quoteLabels(lang: Lang): QuoteLabels {
  return LABELS[lang];
}

export interface QuoteTextInput {
  model: CarModel;
  variant: Variant;
  settings: Settings;
  lang: Lang;
  cover?: Partial<CoverOptions>;
}

/** Brand + model, without repeating a brand the name already carries. */
export function modelHeading(model: Pick<CarModel, "brand" | "name">): string {
  const brand = model.brand.trim();
  const name = model.name.trim();
  // Salespeople type the brand into the model name; don't say it twice.
  if (brand && name.toLowerCase().startsWith(brand.toLowerCase())) return name;
  return [brand, name].filter(Boolean).join(" ");
}

/** Plain text for WhatsApp: no markdown, no emoji, one fact per line. */
export function buildQuoteText({
  model,
  variant,
  settings,
  lang,
  cover = {},
}: QuoteTextInput): string {
  const labels = LABELS[lang];
  const quote = saQuote(variant, settings, cover);
  const heading = modelHeading(model);
  const lines: string[] = [
    variant.name.trim() ? `${heading} - ${variant.name.trim()}` : heading,
  ];

  const spec = [
    variant.spec.engine.trim(),
    variant.spec.transmission.trim(),
    variant.spec.fuel.trim(),
    variant.spec.seats.trim()
      ? `${variant.spec.seats.trim()} ${labels.seats}`
      : "",
  ].filter(Boolean);
  if (spec.length) lines.push(spec.join(" | "));

  lines.push("");
  lines.push(`${labels.price}: ${formatRM(variant.price)}`);
  if (variant.insurance.premium > 0) {
    const ncd = labelNcd(cover.ncd ?? DEFAULT_COVER.ncd);
    lines.push(`${labels.insurance}: ${formatRM(quote.insurance)} (${ncd})`);
  }
  if (variant.insurance.windscreen > 0) {
    lines.push(
      `${labels.windscreen}: ${coverageWord(cover, variant, "windscreen", labels)} (${formatRM(quote.windscreen)})`,
    );
  }
  if (variant.insurance.perils > 0) {
    lines.push(
      `${labels.perils}: ${coverageWord(cover, variant, "perils", labels)} (${formatRM(quote.perils)})`,
    );
  }
  if (variant.rebates.length) {
    lines.push(`${labels.rebates}:`);
    for (const rebate of variant.rebates) {
      lines.push(
        `- ${rebate.label.trim() || labels.rebate}: ${formatRM(rebate.amount)}`,
      );
    }
  }
  if (quote.tradeIn > 0) {
    lines.push(`${labels.tradeIn}: ${formatRM(quote.tradeIn)}`);
  }
  lines.push(`${labels.otr}: ${formatRM(quote.priceAfterRebate)}`);
  lines.push(
    `${labels.downPayment}: ${formatRM(quote.deposit)} (${quote.depositPercent.toFixed(1)}%)`,
  );
  lines.push(`${labels.loanAmount}: ${formatRM(quote.carLoan)}`);
  if (quote.extrasTotal > 0) {
    lines.push(`${labels.extras}:`);
    for (const extra of variant.extras) {
      if (extra.amount <= 0) continue;
      lines.push(
        `- ${extra.label.trim() || labels.extra}: ${formatRM(extra.amount)}`,
      );
    }
    lines.push(`${labels.totalLoan}: ${formatRM(quote.loan)}`);
  }
  lines.push(`${labels.rate}: ${settings.rate.toFixed(2)}% ${labels.perYear}`);
  lines.push(
    `${labels.tenure}: ${settings.years} ${labels.years} (${settings.years * 12} ${labels.months})`,
  );
  lines.push(`${labels.monthly}: ${formatRM(quote.monthlyRounded)}`);
  lines.push(`${labels.total}: ${formatRM(quote.payable)}`);
  return lines.join("\n");
}

function labelNcd(ncd: number): string {
  return `${Number(ncd.toFixed(2))}%`;
}

function coverageWord(
  cover: Partial<CoverOptions>,
  variant: Variant,
  kind: "windscreen" | "perils",
  labels: QuoteLabels,
): string {
  const on =
    kind === "windscreen"
      ? (cover.windscreen ?? variant.insurance.windscreen > 0)
      : (cover.perils ?? false);
  return on ? labels.yes : labels.no;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function base64UrlToBytes(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

interface ByteStream {
  writable: WritableStream<Uint8Array>;
  readable: ReadableStream<Uint8Array>;
}

type StreamCtor = new (format: string) => ByteStream;

const compressionStream = (): StreamCtor | undefined =>
  (globalThis as unknown as { CompressionStream?: StreamCtor })
    .CompressionStream;

const decompressionStream = (): StreamCtor | undefined =>
  (globalThis as unknown as { DecompressionStream?: StreamCtor })
    .DecompressionStream;

async function pipeBytes(
  bytes: Uint8Array,
  stream: ByteStream,
): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  void writer.write(bytes);
  void writer.close();
  const buffer = await new Response(stream.readable).arrayBuffer();
  return new Uint8Array(buffer);
}

/**
 * Encode a store for a URL. Prefixed "z" when deflate-raw was available and
 * "u" when it was not, so the decoder never has to guess.
 */
export async function encodeStore(store: Store): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(store));
  const Deflate = compressionStream();
  if (Deflate) {
    try {
      return (
        "z" +
        bytesToBase64Url(await pipeBytes(bytes, new Deflate("deflate-raw")))
      );
    } catch {
      // Fall through to the uncompressed form.
    }
  }
  return "u" + bytesToBase64Url(bytes);
}

export async function decodeStore(payload: string): Promise<Store | null> {
  try {
    const trimmed = payload.trim();
    if (trimmed.length < 2) return null;
    const kind = trimmed[0];
    const bytes = base64UrlToBytes(trimmed.slice(1));
    let raw = bytes;
    if (kind === "z") {
      const Inflate = decompressionStream();
      if (!Inflate) return null;
      raw = await pipeBytes(bytes, new Inflate("deflate-raw"));
    } else if (kind !== "u") {
      return null;
    }
    const parsed: unknown = JSON.parse(new TextDecoder().decode(raw));
    return normaliseStore(parsed);
  } catch {
    return null;
  }
}

export function storeLink(origin: string, payload: string): string {
  // Share links land on the editor: it owns every import.
  return `${origin.replace(/\/+$/, "")}/sa/edit/?${LINK_PARAM}=${payload}`;
}

export function storeJson(store: Store): string {
  return JSON.stringify(store, null, 2);
}

export function parseStoreJson(text: string): Store | null {
  try {
    return normaliseStore(JSON.parse(text) as unknown);
  } catch {
    return null;
  }
}
