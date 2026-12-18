import { useCallback, useEffect, useRef, useState } from "preact/hooks";

type MermaidApi = typeof import("mermaid").default;

let mermaidPromise: Promise<MermaidApi> | null = null;

function loadMermaid(): Promise<MermaidApi> {
  if (!mermaidPromise) {
    mermaidPromise = import("mermaid").then(({ default: mermaid }) => {
      mermaid.initialize({
        startOnLoad: false,
        theme: "default",
        securityLevel: "strict",
        fontFamily:
          'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
      });
      return mermaid;
    });
  }
  return mermaidPromise;
}

interface Diagram {
  svg: string;
  width: number;
  height: number;
}

function normalizeSvg(source: string, width: number, height: number): Diagram {
  const parser = new DOMParser();
  let doc = parser.parseFromString(source, "image/svg+xml");
  let root = doc.documentElement;
  if (root.nodeName.toLowerCase() === "parsererror") {
    doc = parser.parseFromString(source, "text/html");
    root = doc.querySelector("svg") ?? root;
  }

  let w = width;
  let h = height;
  const viewBox = root
    .getAttribute("viewBox")
    ?.trim()
    .split(/[\s,]+/)
    .map(Number);
  if ((!w || !h) && viewBox?.length === 4) {
    w = viewBox[2];
    h = viewBox[3];
  }
  if (!viewBox) root.setAttribute("viewBox", `0 0 ${w} ${h}`);
  if (!root.getAttribute("xmlns")) {
    root.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  }
  root.setAttribute("width", String(w));
  root.setAttribute("height", String(h));
  root.setAttribute("style", "max-width: none; background: transparent;");

  return {
    svg: new XMLSerializer().serializeToString(root),
    width: Math.max(1, Math.ceil(w)),
    height: Math.max(1, Math.ceil(h)),
  };
}

async function svgToPng(diagram: Diagram): Promise<Blob> {
  const url = URL.createObjectURL(
    new Blob([diagram.svg], { type: "image/svg+xml;charset=utf-8" }),
  );
  try {
    const image = new Image();
    image.decoding = "async";
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("Could not rasterise the SVG."));
      image.src = url;
    });

    const maxDimension = 8192;
    const scale = Math.min(
      2,
      maxDimension / Math.max(diagram.width, diagram.height),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(diagram.width * scale);
    canvas.height = Math.ceil(diagram.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not available.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Could not create the PNG."));
      }, "image/png");
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function pngToPdf(png: Blob, diagram: Diagram): Promise<Blob> {
  const { PDFDocument } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  const image = await pdf.embedPng(await png.arrayBuffer());

  const margin = 36;
  const landscape = diagram.width > diagram.height;
  const pageWidth = landscape ? 841.89 : 595.28;
  const pageHeight = landscape ? 595.28 : 841.89;
  const availableWidth = pageWidth - margin * 2;
  const availableHeight = pageHeight - margin * 2;
  const scale = Math.min(
    1,
    availableWidth / diagram.width,
    availableHeight / diagram.height,
  );
  const drawWidth = diagram.width * scale;
  const drawHeight = diagram.height * scale;

  const page = pdf.addPage([pageWidth, pageHeight]);
  page.drawImage(image, {
    x: (pageWidth - drawWidth) / 2,
    y: (pageHeight - drawHeight) / 2,
    width: drawWidth,
    height: drawHeight,
  });

  return new Blob([new Uint8Array(await pdf.save())], {
    type: "application/pdf",
  });
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const EXAMPLES = [
  {
    label: "Flowchart",
    code: `flowchart LR
  Draft --> Review
  Review -->|Changes| Draft
  Review -->|Approve| Publish`,
  },
  {
    label: "Sequence",
    code: `sequenceDiagram
  participant U as User
  participant A as App
  participant D as Database
  U->>A: Submit form
  A->>D: Save record
  D-->>A: Saved
  A-->>U: Confirmation`,
  },
  {
    label: "Class",
    code: `classDiagram
  class Order {
    +id
    +total()
  }
  class Customer {
    +name
  }
  Customer "1" --> "*" Order`,
  },
];

const INITIAL_CODE = EXAMPLES[0].code;

export default function MermaidConverter() {
  const [code, setCode] = useState(INITIAL_CODE);
  const [diagram, setDiagram] = useState<Diagram | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"render" | "png" | "pdf" | null>("render");
  const renderCount = useRef(0);

  const renderDiagram = useCallback(async (source: string) => {
    if (!source.trim()) {
      setDiagram(null);
      setError("Enter Mermaid syntax to render a diagram.");
      setBusy(null);
      return;
    }
    setBusy("render");
    setError(null);
    try {
      const mermaid = await loadMermaid();
      const id = `mermaid-diagram-${++renderCount.current}`;
      const result = await mermaid.render(id, source);
      setDiagram(normalizeSvg(result.svg, result.width, result.height));
    } catch (err) {
      setDiagram(null);
      setError(
        err instanceof Error ? err.message : "Could not render diagram.",
      );
    } finally {
      setBusy(null);
    }
  }, []);

  useEffect(() => {
    void renderDiagram(INITIAL_CODE);
  }, [renderDiagram]);

  const exportSvg = () => {
    if (!diagram) return;
    download(
      new Blob([diagram.svg], { type: "image/svg+xml;charset=utf-8" }),
      "diagram.svg",
    );
  };

  const exportPng = async () => {
    if (!diagram) return;
    setBusy("png");
    setError(null);
    try {
      download(await svgToPng(diagram), "diagram.png");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not export PNG.");
    } finally {
      setBusy(null);
    }
  };

  const exportPdf = async () => {
    if (!diagram) return;
    setBusy("pdf");
    setError(null);
    try {
      const png = await svgToPng(diagram);
      download(await pngToPdf(png, diagram), "diagram.pdf");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not export PDF.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div class="mermaid-tool">
      <div class="editor">
        <div class="examples">
          <span class="examples-label">Examples</span>
          {EXAMPLES.map((example) => (
            <button
              type="button"
              class="chip"
              key={example.label}
              onClick={() => {
                setCode(example.code);
                void renderDiagram(example.code);
              }}
            >
              {example.label}
            </button>
          ))}
        </div>
        <label for="mermaid-source">Mermaid syntax</label>
        <textarea
          id="mermaid-source"
          rows={10}
          spellcheck={false}
          value={code}
          onInput={(event) => setCode(event.currentTarget.value)}
        />
        <div class="actions">
          <button
            type="button"
            class="primary"
            disabled={busy !== null}
            onClick={() => void renderDiagram(code)}
          >
            {busy === "render" ? "Rendering…" : "Render diagram"}
          </button>
        </div>
        {error && (
          <p class="error" role="alert">
            {error}
          </p>
        )}
      </div>

      <div class="result">
        <div class="preview">
          {diagram ? (
            <div
              class="diagram"
              dangerouslySetInnerHTML={{ __html: diagram.svg }}
            />
          ) : (
            <p class="placeholder">
              {busy === "render"
                ? "Loading Mermaid…"
                : "Your diagram preview appears here."}
            </p>
          )}
        </div>
        <div class="exports">
          <button
            type="button"
            disabled={!diagram || busy !== null}
            onClick={exportSvg}
          >
            Download SVG
          </button>
          <button
            type="button"
            disabled={!diagram || busy !== null}
            onClick={() => void exportPng()}
          >
            {busy === "png" ? "Preparing…" : "Download PNG"}
          </button>
          <button
            type="button"
            disabled={!diagram || busy !== null}
            onClick={() => void exportPdf()}
          >
            {busy === "pdf" ? "Preparing…" : "Download PDF"}
          </button>
        </div>
        <p class="note">
          Everything renders and exports in your browser. No diagram leaves this
          device.
        </p>
      </div>
    </div>
  );
}
