import { createContext } from "preact";
import { useContext } from "preact/hooks";
import { malay } from "../lib/scanner-ms";
import { LiveCamera } from "./LiveCamera";
const Language = createContext((key: string) => key);
import { useRef, useState, useEffect } from "preact/hooks";
import {
  detect,
  full,
  flatten,
  looks,
  load,
  valid,
  type Scan,
  type Point,
} from "../lib/scan";
import { get, set, del, entries } from "idb-keyval";

function jpeg(canvas: HTMLCanvasElement) {
  const data = canvas.toDataURL("image/jpeg", 0.9);
  if (!data.startsWith("data:image/jpeg")) throw new Error("Invalid image");
  return data;
}

async function read(file: File) {
  const image = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 2400 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return jpeg(canvas);
  } finally {
    image.close();
  }
}
async function prepare(original: string, auto = true): Promise<Scan> {
  const canvas = await load(original);
  if (canvas.width < 2 || canvas.height < 2) throw Error();
  const corners = auto ? detect(canvas) : full;
  return {
    original,
    corners,
    turn: 0,
    look: looks[0],
    auto: corners !== full,
    src:
      corners === full ? original : jpeg(flatten(canvas, corners, 0, looks[0])),
  };
}

async function importPdf(file: File) {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = (
    await import("pdfjs-dist/build/pdf.worker.min.mjs?url")
  ).default;
  const task = pdfjs.getDocument({
    data: await file.arrayBuffer(),
    isEvalSupported: false,
  });
  try {
    const doc = await task.promise;
    const pages: Scan[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const p = await doc.getPage(n);
      const size = p.getViewport({ scale: 1 });
      const viewport = p.getViewport({
        scale: 2400 / Math.max(size.width, size.height),
      });
      const canvas = document.createElement("canvas");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      await p.render({ canvas, viewport }).promise;
      pages.push(await prepare(jpeg(canvas), false));
      p.cleanup();
    }
    return pages;
  } finally {
    await task.destroy();
  }
}

function Editor({
  page,
  finish,
}: {
  page: Scan;
  finish: (page?: Scan) => void;
}) {
  const tr = useContext(Language);
  const [corners, change] = useState(page.corners);
  const [turn, rotate] = useState(page.turn);
  const [look, filter] = useState(page.look);
  const [preview, show] = useState("");
  const [message, say] = useState("");
  const [source, ready] = useState<HTMLCanvasElement>();
  useEffect(() => {
    load(page.original)
      .then(ready)
      .catch(() => say("Cannot open this image."));
  }, []);
  function move(i: number, x: number, y: number) {
    const clip = (v: number) => Math.max(0, Math.min(1, v));
    const next = corners.map((p, j) =>
      i === j ? { x: clip(x), y: clip(y) } : p,
    );
    if (valid(next)) {
      change(next);
      say("");
    }
  }
  function render() {
    return jpeg(flatten(source!, corners, turn, look));
  }
  return (
    <div class="card">
      {preview ? (
        <img class="proof" src={preview} alt={tr("Corrected page")} />
      ) : (
        <>
          <p>
            {tr(
              "Drag the four corners to the document edges. Use arrow keys for fine adjustments.",
            )}
          </p>
          <div class="edges">
            <img src={page.original} alt={tr("Original document")} />
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <polygon
                points={corners
                  .map((p) => [p.x * 100, p.y * 100].join(","))
                  .join(" ")}
              />
            </svg>
            {corners.map(({ x, y }, i) => (
              <button
                key={i}
                class="handle"
                aria-label={tr(
                  ["Top left", "Top right", "Bottom right", "Bottom left"][i],
                )}
                style={{ top: y * 100 + "%", left: x * 100 + "%" }}
                onPointerDown={(e) =>
                  e.currentTarget.setPointerCapture(e.pointerId)
                }
                onPointerMove={(e) => {
                  if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                  const r =
                    e.currentTarget.parentElement!.getBoundingClientRect();
                  move(
                    i,
                    (e.clientX - r.left) / r.width,
                    (e.clientY - r.top) / r.height,
                  );
                }}
                onKeyDown={(e) => {
                  if (!e.key.startsWith("Arrow")) return;
                  e.preventDefault();
                  move(
                    i,
                    x +
                      (e.key === "ArrowRight"
                        ? 0.003
                        : e.key === "ArrowLeft"
                          ? -0.003
                          : 0),
                    y +
                      (e.key === "ArrowDown"
                        ? 0.003
                        : e.key === "ArrowUp"
                          ? -0.003
                          : 0),
                  );
                }}
              />
            ))}
          </div>
          <div class="actions">
            <button
              class="outline"
              disabled={!source}
              onClick={() => {
                const q = detect(source!);
                change(q);
                say(
                  q === full
                    ? "No clear edges found. Adjust the corners manually."
                    : "Edges detected.",
                );
              }}
            >
              {tr("Detect edges")}
            </button>
            <button
              class="outline"
              onClick={() => {
                change(full);
                say("");
              }}
            >
              {tr("Full image")}
            </button>
            <button class="outline" onClick={() => rotate((turn + 1) % 4)}>
              {tr("Rotate 90°")} · {turn * 90}°
            </button>
          </div>
          <p role="status">{tr(message)}</p>
          <label>
            {tr("Look")}
            <select
              value={look}
              onChange={(e) => filter(e.currentTarget.value)}
            >
              {looks.map((l) => (
                <option key={l} value={l}>
                  {tr(l)}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      <div class="actions">
        <button
          disabled={!source}
          onClick={() =>
            finish({
              ...page,
              src: preview || render(),
              corners,
              turn,
              look,
              auto: false,
            })
          }
        >
          {tr("Apply")}
        </button>
        <button
          class="outline"
          disabled={!source}
          onClick={() => show(preview ? "" : render())}
        >
          {preview ? tr("Adjust") : tr("Preview")}
        </button>
        <button class="secondary" onClick={() => finish()}>
          {tr("Cancel")}
        </button>
      </div>
    </div>
  );
}
function Mark({ page, finish }: { page: Scan; finish: (page?: Scan) => void }) {
  const tr = useContext(Language);
  const [tool, choose] = useState("Signature");
  const [text, write] = useState("");
  const [size, resize] = useState(24);
  const [pos, place] = useState<Point>();
  const [blue, color] = useState(false);
  const pad = useRef<HTMLCanvasElement>(null);
  const [signature, sign] = useState("");
  const [notice, notify] = useState("");
  async function useSignature(src: string) {
    const img = await load(src);
    const ctx = pad.current!.getContext("2d")!;
    ctx.clearRect(0, 0, 900, 300);
    const scale = Math.min(900 / img.width, 300 / img.height);
    ctx.drawImage(
      img,
      (900 - img.width * scale) / 2,
      (300 - img.height * scale) / 2,
      img.width * scale,
      img.height * scale,
    );
    sign(pad.current!.toDataURL());
  }
  async function fromPhoto(file: File) {
    try {
      const img = await load(await read(file));
      const ctx = img.getContext("2d")!;
      const pixels = ctx.getImageData(0, 0, img.width, img.height);
      const d = pixels.data;
      for (let i = 0; i < d.length; i += 4) {
        d[i + 3] = (200 - (d[i] + d[i + 1] + d[i + 2]) / 3) * 3;
        d[i] = blue ? 53 : 0;
        d[i + 1] = blue ? 115 : 0;
        d[i + 2] = blue ? 198 : 0;
      }
      ctx.putImageData(pixels, 0, 0);
      await useSignature(img.toDataURL());
    } catch {
      notify("Couldn’t read this signature.");
    }
  }
  const value =
    tool === "Date"
      ? new Date().toLocaleDateString("en-GB")
      : tool === "Tick"
        ? "✓"
        : tool === "Cross"
          ? "×"
          : tool === "Text"
            ? text
            : "";
  const [result, show] = useState("");
  useEffect(() => {
    let current = true;
    show("");
    if (!pos || !(tool === "Signature" ? signature : value)) return;
    async function draw() {
      const canvas = await load(page.src);
      const ctx = canvas.getContext("2d")!;
      const x = pos!.x * canvas.width,
        y = pos!.y * canvas.height,
        w = (size * canvas.width) / 100;
      if (tool === "Signature") {
        if (!signature) return;
        const img = await load(signature);
        ctx.drawImage(img, x - w / 2, y - w / 6, w, w / 3);
      } else {
        ctx.font = w / 5 + "px sans-serif";
        ctx.fillStyle = blue ? "#3573C6" : "black";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(value, x, y);
      }
      if (current) show(jpeg(canvas));
    }
    draw();
    return () => {
      current = false;
    };
  }, [pos, value, size, blue, tool, signature]);
  return (
    <div class="card">
      <label>
        {tr("Mark")}
        <select onChange={(e) => choose(e.currentTarget.value)}>
          {["Signature", "Text", "Date", "Tick", "Cross"].map((t) => (
            <option key={t} value={t}>
              {tr(t)}
            </option>
          ))}
        </select>
      </label>
      {tool === "Text" && (
        <input
          placeholder={tr("Type here")}
          value={text}
          onInput={(e) => write(e.currentTarget.value)}
        />
      )}
      <label>
        <input type="checkbox" checked={blue} onChange={() => color(!blue)} />{" "}
        {tr("Blue ink")}
      </label>
      <div hidden={tool !== "Signature"}>
        <label>
          {tr("Import a signature on white paper")}
          <input
            type="file"
            accept="image/*"
            onChange={(e) => {
              const f = e.currentTarget.files?.[0];
              if (f) fromPhoto(f);
            }}
          />
        </label>
        {tr("Draw your signature below.")}
        <canvas
          class="pad"
          width="900"
          height="300"
          ref={pad}
          onPointerDown={(e) => {
            const c = e.currentTarget;
            c.setPointerCapture(e.pointerId);
            const ctx = c.getContext("2d")!;
            ctx.beginPath();
            ctx.moveTo(
              (e.offsetX * 900) / c.clientWidth,
              (e.offsetY * 300) / c.clientHeight,
            );
          }}
          onPointerMove={(e) => {
            const c = e.currentTarget;
            if (!c.hasPointerCapture(e.pointerId)) return;
            const ctx = c.getContext("2d")!;
            ctx.lineWidth = 5;
            ctx.lineCap = "round";
            ctx.strokeStyle = blue ? "#3573C6" : "black";
            ctx.lineTo(
              (e.offsetX * 900) / c.clientWidth,
              (e.offsetY * 300) / c.clientHeight,
            );
            ctx.stroke();
          }}
          onPointerUp={() => sign(pad.current!.toDataURL())}
        />
        <button
          class="outline"
          onClick={() => {
            pad.current!.getContext("2d")!.clearRect(0, 0, 900, 300);
            sign("");
          }}
        >
          {tr("Clear signature")}
        </button>
        <div class="actions">
          <button
            class="outline"
            disabled={!signature}
            onClick={() =>
              set("scanner-signature", signature)
                .then(() => notify("Signature saved in this browser."))
                .catch(() => notify("Storage unavailable."))
            }
          >
            {tr("Save signature")}
          </button>
          <button
            class="outline"
            onClick={async () => {
              const src = await get<string>("scanner-signature");
              if (src) await useSignature(src);
              else notify("No saved signature.");
            }}
          >
            {tr("Use saved")}
          </button>
          <button
            class="outline"
            onClick={() =>
              del("scanner-signature").then(() =>
                notify("Saved signature deleted."),
              )
            }
          >
            {tr("Delete saved")}
          </button>
        </div>
        <small role="status">{tr(notice)}</small>
      </div>
      <label>
        {tr("Size")}
        <input
          type="range"
          min="5"
          max="80"
          value={size}
          onInput={(e) => resize(+e.currentTarget.value)}
        />
      </label>
      <p>
        {tr(
          "Tap the page to place your mark. Applying it flattens it into the image.",
        )}
      </p>
      <img
        class="proof"
        src={result || page.src}
        alt={tr("Place mark")}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          place({
            x: (e.clientX - r.left) / r.width,
            y: (e.clientY - r.top) / r.height,
          });
        }}
      />
      <div class="actions">
        <button
          disabled={!result}
          onClick={() =>
            finish({
              ...page,
              original: result,
              src: result,
              corners: full,
              turn: 0,
              look: looks[0],
              auto: false,
            })
          }
        >
          {tr("Apply mark")}
        </button>
        <button class="outline" onClick={() => finish()}>
          {tr("Cancel")}
        </button>
      </div>
    </div>
  );
}

type Saved = { name: string; blob: Blob; folder: string; time: number };
function saveFile(file: Saved) {
  const url = URL.createObjectURL(file.blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name + ".pdf";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
export default function Scanner() {
  const [lang, language] = useState("en");
  const tr = (key: string) => (lang === "ms" ? (malay[key] ?? key) : key);
  function changeLanguage(code: string) {
    language(code);
    try {
      localStorage.setItem("scanner-language", code);
    } catch {}
  }
  useEffect(() => {
    try {
      if (localStorage.getItem("scanner-language") === "ms") language("ms");
    } catch {}
  }, []);
  useEffect(() => {
    const heading = document.querySelector("main h1")!;
    const subtitle = document.querySelector("main .subtitle")!;
    heading.textContent = document.title = tr("PDF Scanner");
    subtitle.textContent = tr(
      "Straighten photos, merge PDFs and sign documents. Your scans stay on this device.",
    );
    document.querySelector("main")!.lang = lang;
  }, [lang]);

  const [camera, openCamera] = useState(false);
  const files = useRef<HTMLInputElement>(null);
  const [pages, setPages] = useState<Scan[]>([]);
  const [editing, edit] = useState<number | null>(null);
  const [marking, mark] = useState(false);
  const [busy, status] = useState("");
  const [error, report] = useState("");
  const [name, rename] = useState("Scan");
  const [paper, select] = useState("A4");
  const [stamp, stampText] = useState("");
  const [limit, compress] = useState(0);
  const [saved, list] = useState<Saved[]>([]);
  const [folder, fileUnder] = useState("");
  const [search, find] = useState("");
  const [sort, order] = useState("Newest");
  const [auto, toggle] = useState(true);
  const [undo, remember] = useState<Scan[]>([]);
  const [ic, setIC] = useState(false);
  const [proof, showProof] = useState("");
  const side = useRef(0);
  const other = useRef({
    pages: [] as Scan[],
    paper: "MyKad",
    stamp: "",
    name: "MyKad",
  });
  function switchMode() {
    const draft = other.current;
    other.current = { pages, paper, stamp, name };
    setPages(draft.pages);
    select(draft.paper);
    stampText(draft.stamp);
    rename(draft.name);
    remember([]);
    report("");
    setIC(!ic);
  }
  function startSide(index: number, useCamera: boolean) {
    side.current = index;
    if (useCamera) openCamera(true);
    else files.current?.click();
  }
  async function previewCard() {
    status("Creating PDF…");
    report("");
    try {
      const blob = await build(1);
      const [page] = await importPdf(new File([blob], "preview.pdf"));
      showProof(page.src);
    } catch {
      report("Couldn’t create preview. Check the stamp and try again.");
    } finally {
      status("");
    }
  }
  function update(next: Scan[]) {
    remember(pages);
    setPages(next);
  }
  async function refresh() {
    const all = await entries<string, Saved>();
    list(
      all
        .filter(([key]) => String(key).startsWith("scan:"))
        .map(([, item]) => item),
    );
  }
  useEffect(() => {
    refresh().catch(() => {});
  }, []);
  async function add(selected: File[]) {
    report("");
    status("Reading pages…");
    const added: Scan[] = [];
    for (const file of selected) {
      try {
        if (
          ic &&
          (file.type === "application/pdf" ||
            file.name.toLowerCase().endsWith(".pdf"))
        ) {
          report("Choose an image of one side of your IC.");
          continue;
        }
        if (
          file.name.toLowerCase().endsWith(".pdf") ||
          file.type === "application/pdf"
        )
          added.push(...(await importPdf(file)));
        else added.push(await prepare(await read(file), auto));
      } catch {
        report(
          tr("Couldn’t open") +
            " " +
            file.name +
            ". " +
            tr("Try an unlocked PDF, JPEG or PNG."),
        );
      }
    }
    if (added.length) {
      if (ic) {
        const next = pages.slice();
        next[side.current] = added[0];
        update(next);
      } else update([...pages, ...added]);
    }
    status("");
  }
  function pick(input: HTMLInputElement) {
    add(Array.from(input.files ?? []));
    input.value = "";
  }
  function move(i: number, j: number) {
    const copy = pages.slice();
    [copy[i], copy[j]] = [copy[j], copy[i]];
    update(copy);
  }
  async function build(scale: number) {
    const { PDFDocument, PageSizes, degrees } = await import("pdf-lib");
    const pdf = await PDFDocument.create();
    const card = paper.startsWith("MyKad"),
      passport = paper === "Passport photo";
    for (let i = 0; i < pages.length; i++) {
      let src = pages[i].src;
      if (scale < 1 || passport) {
        const original = await load(src);
        const small = document.createElement("canvas");
        const sw = passport
          ? Math.min(original.width, (original.height * 7) / 9)
          : original.width;
        const sh = passport ? (sw * 9) / 7 : original.height;
        small.width = Math.max(1, Math.round(sw * scale));
        small.height = Math.max(1, Math.round(sh * scale));
        small
          .getContext("2d")!
          .drawImage(
            original,
            (original.width - sw) / 2,
            (original.height - sh) / 2,
            sw,
            sh,
            0,
            0,
            small.width,
            small.height,
          );
        src = small.toDataURL("image/jpeg", 0.45 + scale * 0.4);
      }
      const image = await pdf.embedJpg(src);
      const [w, h] = paper === "Letter" ? PageSizes.Letter : PageSizes.A4;
      const page =
        card && i % 2
          ? pdf.getPages().at(-1)!
          : pdf.addPage(
              paper === "Match photo"
                ? [(image.width * 0.5) / scale, (image.height * 0.5) / scale]
                : !card && !passport && image.width > image.height
                  ? [h, w]
                  : [w, h],
            );
      const { width, height } = page.getSize();
      const mm = 72 / 25.4;
      const factor = paper === "MyKad enlarged" ? 1.6 : 1;
      const size = card
        ? { width: 85.6 * mm * factor, height: 53.98 * mm * factor }
        : passport
          ? { width: 35 * mm, height: 45 * mm }
          : image.scaleToFit(width, height);
      const x = (width - size.width) / 2,
        y = height * (card ? (i % 2 ? 0.3 : 0.7) : 0.5) - size.height / 2;
      page.drawImage(image, { ...size, x, y });
      if (stamp.trim()) {
        const font = await pdf.embedFont("Helvetica-Bold");
        const fs = Math.min(
          size.width / 12,
          (size.width * 0.8) / font.widthOfTextAtSize(stamp, 1),
        );
        page.drawText(stamp, {
          x: x + size.width * 0.1,
          y: y + size.height * 0.35,
          size: fs,
          font,
          rotate: degrees(18),
          opacity: 0.45,
        });
      }
    }
    return new Blob([new Uint8Array(await pdf.save())], {
      type: "application/pdf",
    });
  }
  async function download(action: string) {
    status("Creating PDF…");
    report("");
    try {
      let blob = await build(1);
      if (limit)
        for (const scale of [0.85, 0.65, 0.45, 0.3, 0.2]) {
          if (blob.size <= limit * 1024) break;
          blob = await build(scale);
        }
      if (limit && blob.size > limit * 1024) {
        report("Cannot reach that size. Choose a higher limit.");
        return;
      }
      const item = {
        name: name.trim().replace(/\.pdf$/i, "") || "Scan",
        blob,
        folder,
        time: Date.now(),
      };
      if (action === "save") {
        await set("scan:" + item.time, item);
        await refresh();
      } else if (action === "share")
        await navigator.share({
          files: [new File([blob], item.name + ".pdf", { type: blob.type })],
        });
      else saveFile(item);
    } catch (e) {
      if ((e as Error).name !== "AbortError")
        report(
          "Couldn’t finish. Check storage or sharing support, or try a shorter Latin-only stamp.",
        );
    } finally {
      status("");
    }
  }
  const disabled = camera || !!busy || editing !== null;
  return (
    <Language.Provider value={tr}>
      <section lang={lang} class="scanner">
        <div class="actions utilities">
          <select
            aria-label="Language / Bahasa"
            value={lang}
            onChange={(e) => changeLanguage(e.currentTarget.value)}
          >
            <option value="en">English</option>
            <option value="ms">Bahasa Melayu</option>
          </select>
          <Install tr={tr} />
        </div>
        <div class="actions mode" role="group" aria-label={tr("Scan mode")}>
          <button
            class={ic ? "outline" : ""}
            aria-pressed={!ic}
            disabled={disabled}
            onClick={() => ic && switchMode()}
          >
            {tr("Documents")}
          </button>
          <button
            class={!ic ? "outline" : ""}
            aria-pressed={ic}
            disabled={disabled}
            onClick={() => !ic && switchMode()}
          >
            {tr("IC mode")}
          </button>
        </div>
        {ic && (
          <p role="status">
            {tr(
              [
                "Start with the front of your IC.",
                "Now add the back of your IC.",
                "Both sides are ready. Check the crops before downloading.",
              ][pages.length],
            )}{" "}
            {tr("Keep the card horizontal and fill the frame.")}
          </p>
        )}
        {camera && (
          <LiveCamera
            tr={tr}
            side={ic ? tr(side.current ? "Back" : "Front") : undefined}
            close={() => openCamera(false)}
            capture={(file) => add([file])}
          />
        )}
        <input
          hidden
          ref={files}
          type="file"
          accept={ic ? "image/*" : "image/*,application/pdf"}
          multiple={!ic}
          onChange={(e) => pick(e.currentTarget)}
        />
        {(!ic || pages.length < 2) && (
          <div class="actions capture">
            <button
              disabled={disabled}
              onClick={() => startSide(pages.length, true)}
            >
              {ic
                ? tr(pages.length ? "Scan back" : "Scan front")
                : tr("Take photo")}
            </button>
            <button
              class="outline"
              disabled={disabled}
              onClick={() => startSide(pages.length, false)}
            >
              {tr(ic ? "Choose image" : "Choose images or PDFs")}
            </button>
          </div>
        )}
        <label>
          <input
            type="checkbox"
            checked={auto}
            onChange={() => toggle(!auto)}
          />{" "}
          {tr("Automatically straighten new photos")}
        </label>
        {!ic && (
          <small>
            {tr(
              "PDFs are imported as images. Text selection, links and digital signatures won’t carry over.",
            )}
          </small>
        )}
        <div class="actions">
          {!!undo.length && (
            <button
              class="outline"
              disabled={disabled}
              onClick={() => {
                setPages(undo);
                remember([]);
              }}
            >
              {tr("Undo")}
            </button>
          )}
          {!!pages.length && (
            <button
              class="outline"
              disabled={disabled}
              onClick={() => update([])}
            >
              {tr("Clear pages")}
            </button>
          )}
        </div>
        {pages.map((page, i) => {
          const Tool = marking ? Mark : Editor;
          return editing === i ? (
            <Tool
              key={i}
              page={page}
              finish={(data) => {
                if (data) update(pages.map((p, j) => (j === i ? data : p)));
                edit(null);
              }}
            />
          ) : (
            <div key={i} class="card sheet">
              <img src={page.src} alt={tr("Scan") + " " + (i + 1)} />
              <div class="controls">
                <strong>
                  {ic ? tr(i ? "Back" : "Front") : tr("Page") + " " + (i + 1)}
                </strong>
                {ic && (
                  <div class="actions">
                    <button
                      disabled={disabled}
                      class="outline"
                      onClick={() => startSide(i, true)}
                    >
                      {tr("Retake")}
                    </button>
                    <button
                      disabled={disabled}
                      class="outline"
                      onClick={() => startSide(i, false)}
                    >
                      {tr("Replace image")}
                    </button>
                  </div>
                )}
                {page.auto && <small> · {tr("Auto-cropped")}</small>}
                <div class="actions">
                  <button
                    disabled={disabled}
                    onClick={() => {
                      mark(false);
                      edit(i);
                    }}
                  >
                    {tr("Edit")}
                  </button>
                  <button
                    class="outline"
                    disabled={disabled}
                    onClick={() => {
                      mark(true);
                      edit(i);
                    }}
                  >
                    {tr("Fill & sign")}
                  </button>
                  <button
                    class="secondary outline"
                    disabled={disabled}
                    hidden={ic && i === 0 && pages.length === 2}
                    onClick={() => update(pages.filter((_, j) => i !== j))}
                  >
                    {tr("Remove")}
                  </button>
                </div>
                {ic && i === 0 && pages.length === 2 && (
                  <button
                    class="outline"
                    disabled={disabled}
                    onClick={() => move(0, 1)}
                  >
                    {tr("Swap sides")}
                  </button>
                )}
                {!ic && pages.length > 1 && (
                  <div class="actions">
                    <button
                      class="outline"
                      disabled={disabled || !i}
                      onClick={() => move(i, i - 1)}
                    >
                      {tr("Move up")}
                    </button>
                    <button
                      class="outline"
                      disabled={disabled || i === pages.length - 1}
                      onClick={() => move(i, i + 1)}
                    >
                      {tr("Move down")}
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
        {!!pages.length && (
          <>
            <label>
              {tr("File name")}
              <input
                value={name}
                onInput={(e) => rename(e.currentTarget.value)}
              />
            </label>
            <div class="grid">
              <label>
                {tr(ic ? "IC size" : "Paper size")}
                <select
                  value={paper}
                  onChange={(e) => select(e.currentTarget.value)}
                >
                  {(ic
                    ? ["MyKad", "MyKad enlarged"]
                    : [
                        "A4",
                        "Letter",
                        "Match photo",
                        "MyKad",
                        "MyKad enlarged",
                        "Passport photo",
                      ]
                  ).map((s) => (
                    <option key={s} value={s}>
                      {tr(s)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {tr("Shrink below")}
                <select
                  value={limit}
                  onChange={(e) => compress(+e.currentTarget.value)}
                >
                  {[0, 200, 500, 1024, 2048, 5120].map((n) => (
                    <option key={n} value={n}>
                      {n ? n + " KB" : tr("No limit")}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {ic && (
              <p>
                {tr(
                  "Both sides print on one A4 sheet. Select MyKad for actual size and print at 100%.",
                )}
              </p>
            )}
            {!ic && paper.startsWith("MyKad") && (
              <p>
                {tr(
                  "Add the front and back in order. Crop tightly in landscape. Each pair shares an A4 page.",
                )}
              </p>
            )}
            {paper === "Passport photo" && (
              <p>
                {tr(
                  "Photos are centre-cropped to 7:9. Each photo prints at 35 × 45 mm on A4.",
                )}
              </p>
            )}
            <label>
              {tr("Stamp on every image (optional)")}
              <input
                placeholder={tr("COPY FOR BANK USE ONLY")}
                value={stamp}
                onInput={(e) => stampText(e.currentTarget.value)}
              />
            </label>
            <div class="actions">
              {ic && (
                <button
                  class="outline"
                  disabled={disabled}
                  onClick={previewCard}
                >
                  {tr("Preview A4")}
                </button>
              )}
              {proof && (
                <dialog
                  ref={(el) => {
                    if (el && !el.open) el.showModal();
                  }}
                  onClose={() => showProof("")}
                >
                  <img class="proof" src={proof} alt={tr("Preview A4")} />
                  <button onClick={() => showProof("")}>{tr("Close")}</button>
                </dialog>
              )}
              <button disabled={disabled} onClick={() => download("download")}>
                {tr("Download PDF")} · {ic ? 1 : pages.length}{" "}
                {ic || pages.length === 1 ? tr("page") : tr("pages")}
              </button>
              {typeof navigator !== "undefined" && navigator.share && (
                <button
                  disabled={disabled}
                  class="outline"
                  onClick={() => download("share")}
                >
                  {tr("Share")}
                </button>
              )}
            </div>
          </>
        )}
        <p role="status">{tr(busy)}</p>
        {error && <p role="alert">{tr(error)}</p>}
        <details open={!!saved.length}>
          <summary>
            {tr("Documents on this device")} ({saved.length})
          </summary>
          <p>
            {tr(
              "Saved PDFs stay in this browser until deleted or site data is cleared. Download important files separately.",
            )}
          </p>
          {!!pages.length && (
            <>
              <label>
                {tr("Folder (optional)")}
                <input
                  value={folder}
                  onInput={(e) => fileUnder(e.currentTarget.value)}
                />
              </label>
              <button disabled={disabled} onClick={() => download("save")}>
                {tr("Save on device")}
              </button>
            </>
          )}
          {!!saved.length && (
            <>
              <input
                type="search"
                placeholder={tr("Search documents and folders")}
                onInput={(e) => find(e.currentTarget.value)}
              />
              <select
                aria-label={tr("Sort")}
                onChange={(e) => order(e.currentTarget.value)}
              >
                {["Newest", "Oldest", "Name", "Largest"].map((s) => (
                  <option key={s} value={s}>
                    {tr(s)}
                  </option>
                ))}
              </select>
            </>
          )}
          {saved
            .filter((s) =>
              (s.name + " " + s.folder)
                .toLowerCase()
                .includes(search.toLowerCase()),
            )
            .sort((a, b) =>
              sort === "Newest"
                ? b.time - a.time
                : sort === "Oldest"
                  ? a.time - b.time
                  : sort === "Largest"
                    ? b.blob.size - a.blob.size
                    : a.name.localeCompare(b.name),
            )
            .map((s) => (
              <div class="card" key={s.time}>
                <strong>
                  {s.folder && s.folder + " / "}
                  {s.name}
                </strong>{" "}
                · {Math.ceil(s.blob.size / 1024)} KB
                <div class="actions">
                  <button onClick={() => saveFile(s)}>{tr("Download")}</button>
                  <button
                    class="outline"
                    disabled={disabled}
                    hidden={ic}
                    onClick={() => add([new File([s.blob], s.name + ".pdf")])}
                  >
                    {tr("Append")}
                  </button>
                  <button
                    class="outline"
                    onClick={async () => {
                      const name = prompt(tr("File name"), s.name);
                      if (!name) return;
                      const folder = prompt(tr("Folder"), s.folder);
                      if (folder === null) return;
                      await set("scan:" + s.time, { ...s, name, folder });
                      refresh();
                    }}
                  >
                    {tr("Rename / move")}
                  </button>
                  <button
                    class="outline"
                    onClick={async () => {
                      if (confirm(tr("Delete") + " " + s.name + "?")) {
                        await del("scan:" + s.time);
                        refresh();
                      }
                    }}
                  >
                    {tr("Delete")}
                  </button>
                </div>
              </div>
            ))}
        </details>
      </section>
    </Language.Provider>
  );
}

type PromptEvent = Event & { prompt: () => Promise<void> };
function Install({ tr }: { tr: (key: string) => string }) {
  const [prompt, save] = useState<PromptEvent>();
  const [hint, show] = useState(false);
  const [state, status] = useState("");
  const [installed, hide] = useState(false);
  useEffect(() => {
    const offered = (e: Event) => {
      e.preventDefault();
      save(e as PromptEvent);
    };
    const done = () => {
      hide(true);
      show(false);
    };
    if (matchMedia("(display-mode: standalone)").matches) done();
    window.addEventListener("beforeinstallprompt", offered);
    window.addEventListener("appinstalled", done);
    const failed = () => status("Offline setup failed. Reconnect and reload.");
    if ("serviceWorker" in navigator && import.meta.env.PROD) {
      navigator.serviceWorker
        .register("/pdf-scanner/sw.js", { updateViaCache: "none" })
        .then((reg) => {
          const worker = reg.installing;
          worker?.addEventListener("statechange", () => {
            if (worker.state === "redundant" && !reg.active) failed();
          });
          return navigator.serviceWorker.ready;
        })
        .then(() => status("Ready offline"))
        .catch(failed);
    } else if (import.meta.env.PROD) failed();
    return () => {
      window.removeEventListener("beforeinstallprompt", offered);
      window.removeEventListener("appinstalled", done);
    };
  }, []);
  return (
    <>
      {!installed && (
        <button
          class="outline"
          onClick={async () => {
            if (prompt) {
              save(undefined);
              await prompt.prompt();
            } else show(!hint);
          }}
        >
          {tr("Install scanner")}
        </button>
      )}
      <small role="status">{tr(state)}</small>
      {hint && (
        <small>
          {tr(
            "Open the browser menu and choose Install app or Add to Home Screen. On iPhone or iPad, use Share → Add to Home Screen.",
          )}
        </small>
      )}
    </>
  );
}
