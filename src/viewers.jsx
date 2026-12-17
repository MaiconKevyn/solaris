import React, { lazy, Suspense } from "react";
import { Paperclip } from "lucide-react";
import { t } from "../desktop/i18n.mjs";
import { getViewState, patchViewState } from "./viewState";
import { LocalImage, vaultMediaUrl } from "./Preview";
import { leaf } from "./FileTree";

const AttachmentPreview = lazy(() => import("./AttachmentPreview.jsx"));
export const Notebook = lazy(() => import("./Notebook"));
export const Board = lazy(() => import("./Board"));
export const HtmlViewer = lazy(() => import("./DocumentViewers").then(m => ({ default: m.HtmlViewer })));
export const WordViewer = lazy(() => import("./DocumentViewers").then(m => ({ default: m.WordViewer })));
export const Drawing = lazy(() => import("./Drawing"));
export const LatexEditor = lazy(() => import("./LatexEditor"));
export const PdfAnnotator = lazy(() => import("./PdfAnnotator"));

// Readers that only need a vault and filename can join this list without
// changing the shell, shortcuts, storage, layout or application entry point.
const readers = [
  { supports: d => d.preview, View: AttachmentPreview },
  { supports: d => d.image, View: LocalImage },
];

function VideoPlayer({ vault, name, storageKey }) {
  const [failed, setFailed] = React.useState(false);
  const ref = React.useRef(null);
  React.useLayoutEffect(() => {
    const player = ref.current;
    return () => {
      player.pause();
      if (player.readyState && !player.error)
        patchViewState(storageKey, name, { videoTime: player.ended ? 0 : player.currentTime });
    };
  }, [name, storageKey]);

  return (
    <div className="video-player">
      <video
        ref={ref}
        aria-label={leaf(name)}
        controls
        playsInline
        preload="metadata"
        src={vaultMediaUrl(vault, name)}
        onLoadedMetadata={({ currentTarget: player }) => {
          const time = getViewState(storageKey, name)?.videoTime;
          if (time > 0 && time < player.duration) player.currentTime = time;
        }}
        onError={() => setFailed(true)}
      />
      {failed && <p role="alert">{t("Não foi possível reproduzir este vídeo. Verifique o arquivo e o formato.")}</p>}
    </div>
  );
}

export function AttachmentSurface({ vault, name, zoom, descriptor, storageKey }) {
  if (descriptor.video)
    return <VideoPlayer key={name} vault={vault} name={name} storageKey={storageKey} />;
  const View = readers.find(reader => reader.supports(descriptor))?.View;
  return <div className="empty attachment-surface" style={{ zoom }}>
    {View ? <Suspense fallback={<p>{t("Abrindo…")}</p>}>
      <View vault={vault} name={name}/>
    </Suspense> : <><Paperclip/><h2>{leaf(name)}</h2></>}
  </div>;
}
