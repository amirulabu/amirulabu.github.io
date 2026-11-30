import assert from "node:assert/strict";
import test from "node:test";
import {
  buildQuoteText,
  decodeStore,
  encodeStore,
  formatRM,
  normaliseStore,
  newModel,
  newVariant,
  saQuote,
  storeLink,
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
  extras: [],
  extrasEnabled: false,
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

test("financed extras join the loan only when enabled", () => {
  const extras = [
    { id: "e1", label: "Insurance", amount: 3200 },
    { id: "e2", label: "Coating", amount: 1800 },
  ];
  const on = saQuote(
    variant(100000),
    settings({ extras, extrasEnabled: true }),
  );
  close(on.extrasTotal, 5000);
  close(on.carLoan, 84000);
  close(on.loan, 89000);

  const off = saQuote(
    variant(100000),
    settings({ extras, extrasEnabled: false }),
  );
  close(off.extrasTotal, 0);
  close(off.loan, 84000);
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
      { ...newModel("X70 MC3"), brand: "Proton", variants: [variant(108800)] },
    ],
    settings: settings({
      extras: [{ id: "e1", label: "Insurance", amount: 3200 }],
    }),
  };
  const payload = await encodeStore(store);
  assert.ok(payload.startsWith("z") || payload.startsWith("u"));
  const restored = await decodeStore(payload);
  assert.ok(restored);
  assert.equal(restored.cars.length, 1);
  assert.equal(restored.cars[0].brand, "Proton");
  assert.equal(restored.cars[0].variants[0].price, 108800);
  assert.equal(restored.settings.extras[0].amount, 3200);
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
    settings: { rate: "3.2", years: 12, deposit: "-500" },
  });
  assert.ok(store);
  assert.equal(store.cars[0].variants[0].price, 108800);
  assert.equal(store.cars[0].variants[0].rebates[0].amount, 3000);
  assert.equal(store.settings.rate, 3.2);
  assert.equal(store.settings.years, 9);
  assert.equal(store.settings.deposit, 0);
  assert.equal(store.settings.extrasEnabled, false);
});

test("store links carry the payload as a query parameter", () => {
  assert.equal(
    storeLink("https://random.mirul.xyz/", "zabc"),
    "https://random.mirul.xyz/sa?data=zabc",
  );
});
