import { useEffect, useState, useRef } from "preact/hooks";
export function LiveCamera({
  tr,
  close,
  capture,
  side,
}: {
  tr: (key: string) => string;
  close: () => void;
  side?: string;
  capture: (file: File) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [ready, setReady] = useState(false);
  const [error, fail] = useState("");
  const unavailable =
    "Camera unavailable. Check your camera and use HTTPS, or choose an image.";
  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    let disposed = false;
    let stream: MediaStream | undefined;
    function stop() {
      stream?.getTracks().forEach((track) => track.stop());
    }
    function hide() {
      if (document.hidden) close();
    }
    document.addEventListener("visibilitychange", hide);
    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 2560 },
            height: { ideal: 1920 },
          },
          audio: false,
        });
        if (disposed) {
          stop();
          return;
        }
        stream.getVideoTracks()[0].onended = () => fail(unavailable);
        video.current!.srcObject = stream;
        await video.current!.play();
      } catch (e) {
        stop();
        if (!disposed)
          fail(
            (e as Error).name === "NotAllowedError"
              ? "Allow camera access in browser settings, then try again."
              : unavailable,
          );
      }
    }
    start();
    return () => {
      disposed = true;
      stop();
      modal.close();
      document.removeEventListener("visibilitychange", hide);
    };
  }, []);
  function take() {
    const v = video.current!;
    const canvas = document.createElement("canvas");
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext("2d")!.drawImage(v, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (!video.current) return;
        if (!blob) {
          fail(unavailable);
          return;
        }
        capture(new File([blob], "camera.jpg", { type: blob.type }));
        close();
      },
      "image/jpeg",
      0.96,
    );
  }
  return (
    <dialog ref={dialog} aria-label={tr("Take photo")} onCancel={close}>
      {side && <strong>{side}</strong>}
      {error ? (
        <p role="alert">{tr(error)}</p>
      ) : (
        <>
          {!ready && <p role="status">{tr("Starting camera…")}</p>}
          <video
            ref={video}
            autoPlay
            muted
            playsInline
            onPlaying={() => setReady(true)}
          />
        </>
      )}
      <div class="actions">
        {!error && (
          <button
            disabled={!ready}
            onClick={() => {
              setReady(false);
              take();
            }}
          >
            {tr("Capture")}
          </button>
        )}
        <button class="outline" onClick={close}>
          {tr("Cancel")}
        </button>
      </div>
    </dialog>
  );
}
