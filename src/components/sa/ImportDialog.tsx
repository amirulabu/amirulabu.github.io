interface ImportDialogProps {
  source: "link" | "file" | "catalog";
  incomingCars: number;
  incomingVariants: number;
  currentCars: number;
  onCancel: () => void;
  onConfirm: () => void;
}

const SOURCE_WORD = {
  link: "link",
  file: "file",
  catalog: "saved catalog",
} as const;

export default function ImportDialog({
  source,
  incomingCars,
  incomingVariants,
  currentCars,
  onCancel,
  onConfirm,
}: ImportDialogProps) {
  const carWord = incomingCars === 1 ? "car" : "cars";
  const variantWord = incomingVariants === 1 ? "variant" : "variants";
  const existing =
    currentCars === 0
      ? "This browser has no cars saved yet."
      : `This will overwrite the ${currentCars} ${currentCars === 1 ? "car" : "cars"} already saved in this browser.`;

  return (
    <div
      class="sa-dialog-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sa-import-title"
    >
      <div class="sa-dialog">
        <h2 id="sa-import-title">Import catalog from {SOURCE_WORD[source]}</h2>
        <p>
          Found {incomingCars} {carWord} with {incomingVariants} {variantWord}.{" "}
          {existing}
        </p>
        <div class="sa-dialog-actions">
          <button class="sa-btn" type="button" onClick={onCancel}>
            Cancel
          </button>
          <button class="sa-btn primary" type="button" onClick={onConfirm}>
            {currentCars === 0 ? "Import catalog" : "Replace catalog"}
          </button>
        </div>
      </div>
    </div>
  );
}
