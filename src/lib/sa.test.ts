import assert from "node:assert/strict";
import test from "node:test";
import {
  buildQuoteText,
  decodeStore,
  encodeStore,
  findVariant,
  formatRM,
  normaliseStore,
  newModel,
  newVariant,
  saQuote,
  storeLink,
  withRebate,
  type Settings,
  type Store,
} from "./sa.ts";

const close = (actual: number, expected: number, epsilon = 0.01) =>
  assert.ok(
    Math.abs(actual - expected) <= epsilon,
    `${actual} is not within ${epsilon} of ${expected}`,
  );

const settings = (overrides: Partial<Settings> = {}): Settings => ({
  rate: 3,
  years: 9,
  deposit: 16000,
  ...overrides,
});

const variant = (
  price: number,
  rebates: { label: string; amount: number }[] = [],
) => ({
  ...newVariant("1.5 Premium"),
  price,
  rebates: rebates.map((rebate, index) => ({ id: `r${index}`, ...rebate })),
});

test("quote follows the flat rate hire purchase maths", () => {
  const q = saQuote(
    variant(108800, [{ label: "Year-end", amount: 3000 }]),
    settings(),
  );
  close(q.priceAfterRebate, 105800);
  close(q.deposit, 16000);
  close(q.loan, 89800);
  close(q.interest, 24246);
  close(q.monthly, 114046 / 108);
  assert.equal(q.monthlyRounded, 1056);
  close(q.depositPercent, (16000 / 105800) * 100);
  assert.deepEqual(q.warnings, []);
});

test("rebates above the price clamp the net price to zero and warn", () => {
  const q = saQuote(
    variant(50000, [{ label: "Clearance", amount: 60000 }]),
    settings(),
  );
  close(q.priceAfterRebate, 0);
  close(q.loan, 0);
  close(q.monthly, 0);
  assert.equal(q.warnings.length, 1);
  assert.match(q.warnings[0], /Rebates exceed the list price/);
});

test("deposit above the net price clamps the loan and warns", () => {
  const q = saQuote(variant(50000), settings({ deposit: 90000 }));
  close(q.deposit, 50000);
  close(q.loan, 0);
  assert.match(q.warnings.join(" "), /Deposit is larger than the net price/);
});

test("extras are financed only for the variant they belong to", () => {
  const extras = [
    { id: "e1", label: "Insurance", amount: 3200 },
    { id: "e2", label: "Coating", amount: 1800 },
  ];
  const withExtras = { ...variant(100000), extras };
  const on = saQuote(withExtras, settings());
  close(on.extrasTotal, 5000);
  close(on.carLoan, 84000);
  close(on.loan, 89000);

  const off = saQuote(variant(100000), settings());
  close(off.extrasTotal, 0);
  close(off.loan, 84000);

  for (const lang of ["en", "bm"] as const) {
    const model = newModel("Test model");
    const text = buildQuoteText({
      model,
      variant: withExtras,
      settings: settings(),
      lang,
    });
    assert.match(text, /Insurance: RM 3,200/);
    assert.match(text, /Coating: RM 1,800/);
    assert.doesNotMatch(
      buildQuoteText({
        model,
        variant: variant(100000),
        settings: settings(),
        lang,
      }),
      /Insurance|Coating/,
    );
  }
});

test("instalment is rounded up, never down", () => {
  const q = saQuote(variant(103900), settings());
  close(q.monthly, 1033.64, 0.01);
  assert.equal(q.monthlyRounded, 1034);
});

test("formatRM keeps whole ringgit clean and shows cents otherwise", () => {
  assert.equal(formatRM(108800), "RM 108,800");
  assert.equal(formatRM(1032.5), "RM 1,032.50");
});

test("quote text is plain lines in both languages", () => {
  const model = { ...newModel("X70 MC3"), brand: "Proton" };
  const car = variant(108800, [{ label: "Year-end", amount: 3000 }]);
  car.spec.engine = "1.5L turbo";
  car.spec.seats = "5";

  const bm = buildQuoteText({
    model,
    variant: car,
    settings: settings(),
    lang: "bm",
  });
  assert.match(bm, /^Proton X70 MC3 - 1\.5 Premium/);
  assert.match(bm, /Ansuran bulanan: RM 1,056/);
  assert.match(bm, /Rebat:/);
  assert.doesNotMatch(bm, /[*_#]/);

  const en = buildQuoteText({
    model,
    variant: car,
    settings: settings(),
    lang: "en",
  });
  assert.match(en, /Monthly instalment: RM 1,056/);
  assert.match(en, /5 seats/);
});

test("quote heading does not repeat a brand already in the model name", () => {
  const car = variant(108800);
  const withBrand = { ...newModel("Proton X70 MC3"), brand: "Proton" };
  const plain = { ...newModel("X70 MC3"), brand: "Proton" };

  const heading = (model: typeof withBrand) =>
    buildQuoteText({
      model,
      variant: car,
      settings: settings(),
      lang: "en",
    }).split("\n")[0];

  assert.equal(heading(withBrand), "Proton X70 MC3 - 1.5 Premium");
  assert.equal(heading(plain), "Proton X70 MC3 - 1.5 Premium");
});

test("store round-trips through the link payload", async () => {
  const store: Store = {
    version: 1,
    cars: [
      {
        ...newModel("X70 MC3"),
        brand: "Proton",
        variants: [
          {
            ...variant(108800),
            extras: [{ id: "e1", label: "Insurance", amount: 3200 }],
          },
        ],
      },
    ],
    settings: settings(),
  };
  const payload = await encodeStore(store);
  assert.ok(payload.startsWith("z") || payload.startsWith("u"));
  const restored = await decodeStore(payload);
  assert.ok(restored);
  assert.equal(restored.cars.length, 1);
  assert.equal(restored.cars[0].brand, "Proton");
  assert.equal(restored.cars[0].variants[0].price, 108800);
  assert.deepEqual(restored.cars[0].variants[0].extras, [
    { id: "e1", label: "Insurance", amount: 3200 },
  ]);
});

test("broken payloads are refused instead of yielding an empty store", async () => {
  assert.equal(await decodeStore(""), null);
  assert.equal(await decodeStore("xnotbase64"), null);
  assert.equal(await decodeStore("u" + btoa('{"nope":1}')), null);
  assert.equal(normaliseStore({ cars: "many" }), null);
  assert.equal(normaliseStore(null), null);
});

test("imported numbers are repaired from strings and clamped", () => {
  const store = normaliseStore({
    version: 1,
    cars: [
      {
        name: "X70",
        variants: [
          {
            name: "Premium",
            price: "108,800",
            rebates: [{ label: "A", amount: "3000" }],
          },
        ],
      },
    ],
    settings: {
      rate: "3.2",
      years: 12,
      deposit: "-500",
      extrasEnabled: true,
      extras: [{ label: "Old shared extra", amount: 500 }],
    },
  });
  assert.ok(store);
  assert.equal(store.cars[0].variants[0].price, 108800);
  assert.equal(store.cars[0].variants[0].rebates[0].amount, 3000);
  assert.equal(store.settings.rate, 3.2);
  assert.equal(store.settings.years, 9);
  assert.equal(store.settings.deposit, 0);
  const upgraded = store.cars[0].variants[0];
  assert.deepEqual(upgraded.extras, []);
  assert.equal(saQuote(upgraded, store.settings).extrasTotal, 0);
  assert.ok(!("extras" in store.settings));
});

test("store links carry the payload as a query parameter", () => {
  assert.equal(
    storeLink("https://random.mirul.xyz/", "zabc"),
    "https://random.mirul.xyz/sa/edit/?data=zabc",
  );
});

test("withRebate marks the new row as negotiated and leaves existing rebates alone", () => {
  const car = variant(108800, [{ label: "Year-end", amount: 3000 }]);
  const withExtra = withRebate(car, "Rebat tambahan", 2000);
  assert.equal(withExtra.rebates[0].label, "Year-end");
  assert.ok(!("negotiated" in withExtra.rebates[0]));
  assert.equal(withExtra.rebates[1].negotiated, true);
});

test("a negotiated rebate survives the store repair path, a plain one stays flagless", () => {
  const car = withRebate(
    variant(108800, [{ label: "Year-end", amount: 3000 }]),
    "Rebat tambahan",
    2000,
  );
  const store = normaliseStore({
    version: 1,
    cars: [{ ...newModel("X70"), variants: [car] }],
    settings: settings(),
  });
  assert.ok(store);
  const rebates = store.cars[0].variants[0].rebates;
  assert.equal(rebates[0].negotiated, undefined);
  assert.equal(rebates[1].negotiated, true);
});

test("a plain campaign rebate carries no negotiated flag", () => {
  const store = normaliseStore({
    version: 1,
    cars: [
      {
        name: "X70",
        variants: [
          {
            name: "Premium",
            price: 108800,
            rebates: [{ label: "Campaign", amount: 3000 }],
          },
        ],
      },
    ],
    settings: settings(),
  });
  assert.ok(store);
  const rebate = store.cars[0].variants[0].rebates[0];
  assert.equal(rebate.label, "Campaign");
  assert.ok(!("negotiated" in rebate));
});

test("an extra rebate appended from the quote page lowers the monthly", () => {
  const car = variant(108800, [{ label: "Year-end", amount: 3000 }]);
  const before = saQuote(car, settings());
  assert.equal(before.monthlyRounded, 1056);

  const withExtra = withRebate(car, "Rebat tambahan", 2000);
  // The original variant is untouched; the copy carries both rebates.
  assert.equal(car.rebates.length, 1);
  assert.equal(withExtra.rebates.length, 2);
  assert.equal(withExtra.rebates[1].label, "Rebat tambahan");
  assert.equal(withExtra.rebates[1].amount, 2000);

  const after = saQuote(withExtra, settings());
  assert.equal(after.monthlyRounded, 1033);
  assert.ok(after.monthlyRounded < before.monthlyRounded);
});

test("an extra rebate persists through the store repair path", () => {
  const car = withRebate(variant(108800), "Rebat tambahan", 2000);
  const store = normaliseStore({
    version: 1,
    cars: [{ ...newModel("X70"), variants: [car] }],
    settings: settings(),
  });
  assert.ok(store);
  const found = findVariant(store, car.id);
  assert.ok(found);
  assert.equal(found.variant.rebates.length, 1);
  assert.equal(found.variant.rebates[0].label, "Rebat tambahan");
  assert.equal(found.variant.rebates[0].amount, 2000);
});

test("findVariant locates a variant across models and rejects unknown ids", () => {
  const car = variant(108800);
  const other = variant(90000);
  const store: Store = {
    version: 1,
    cars: [
      { ...newModel("X70"), variants: [car] },
      { ...newModel("City"), variants: [other] },
    ],
    settings: settings(),
  };
  assert.equal(findVariant(store, car.id)?.variant, car);
  assert.equal(findVariant(store, other.id)?.model.name, "City");
  assert.equal(findVariant(store, "nope"), null);
});

const insured = (
  price: number,
  insurance: { premium?: number; windscreen?: number; perils?: number } = {},
) => ({
  ...variant(price, [{ label: "REBATE (DEC 2026)", amount: 5000 }]),
  insurance: {
    premium: insurance.premium ?? 0,
    windscreen: insurance.windscreen ?? 0,
    perils: insurance.perils ?? 0,
  },
});

test("insurance and windscreen fold into the OTR price", () => {
  const car = insured(84800, { premium: 2484.3, windscreen: 450 });
  const q = saQuote(car, settings({ rate: 2.3, years: 9, deposit: 0 }), {
    windscreen: true,
  });
  close(q.insurance, 2484.3);
  close(q.windscreen, 450);
  close(q.grossPrice, 87734.3);
  close(q.priceAfterRebate, 82734.3);
  close(q.loan, 82734.3);
  // 924.63 in the reference sheet, rounded up the way we quote.
  assert.equal(q.monthlyRounded, 925);
});

test("windscreen is quoted by default when the variant prices it", () => {
  const car = insured(84800, { windscreen: 450 });
  close(saQuote(car, settings()).windscreen, 450);
  close(saQuote(car, settings(), { windscreen: false }).windscreen, 0);
});

test("no-claim discount cuts the basic premium only", () => {
  const car = insured(100000, { premium: 1000, windscreen: 450 });
  const q = saQuote(car, settings(), { ncd: 38.33, windscreen: true });
  close(q.insurance, 616.7);
  close(q.windscreen, 450);
  close(saQuote(car, settings(), { ncd: 150 }).insurance, 0);
});

test("trade-in rebate reduces the OTR price and the loan", () => {
  const car = insured(84800);
  const plain = saQuote(car, settings({ deposit: 0 }));
  const traded = saQuote(car, settings({ deposit: 0 }), { tradeIn: 3000 });
  close(traded.tradeIn, 3000);
  close(traded.priceAfterRebate, plain.priceAfterRebate - 3000);
  close(traded.loan, plain.loan - 3000);
});

test("windscreen and perils lines only print when the variant prices them", () => {
  const model = newModel("S70");
  const car = insured(84800, { premium: 2484.3, windscreen: 450 });
  const text = buildQuoteText({
    model,
    variant: car,
    settings: settings({ rate: 2.3, deposit: 0 }),
    lang: "en",
    cover: { ncd: 38.33, windscreen: true },
  });
  assert.match(text, /Basic insurance: RM 1,532\.07/);
  assert.match(text, /\(38\.33%\)/);
  assert.match(text, /Windscreen: Yes \(RM 450\)/);
  assert.doesNotMatch(text, /Special perils/);

  assert.doesNotMatch(
    buildQuoteText({
      model,
      variant: variant(84800),
      settings: settings(),
      lang: "en",
    }),
    /Basic insurance|Windscreen/,
  );
});

test("insurance survives the store repair path", () => {
  const store = normaliseStore({
    version: 1,
    cars: [
      {
        name: "S70",
        variants: [
          {
            name: "RS",
            price: "84,800",
            insurance: { premium: "2484.30", windscreen: 450, perils: -5 },
          },
        ],
      },
    ],
    settings: settings(),
  });
  assert.ok(store);
  assert.deepEqual(store.cars[0].variants[0].insurance, {
    premium: 2484.3,
    windscreen: 450,
    perils: 0,
  });
});
