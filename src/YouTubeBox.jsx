import React, { useState } from "react";
import { t } from "../desktop/i18n.mjs";
import { youtubeVideo } from "../desktop/youtube.mjs";

export default function YouTubeBox({ link, title, editing, onSave }) {
  const [draft, setDraft] = useState(link);
  const [invalid, setInvalid] = useState(false);
  const video = youtubeVideo(link);

  function submit(value) {
    const next = youtubeVideo(value);
    if (!next) { setInvalid(true); return; }
    onSave(next.link);
  }

  if (!video || editing) {
    return <form className="youtube-link-form" onSubmit={event => { event.preventDefault(); submit(draft); }}>
      <label>{t("Link do YouTube")}
        <input type="text" inputMode="url" autoFocus={editing} placeholder="https://youtu.be/…"
          value={draft} aria-invalid={invalid} onChange={e => { setDraft(e.target.value); setInvalid(false); }}
          onPaste={e => {
            const pasted = e.clipboardData.getData("text/plain");
            if (!youtubeVideo(pasted)) return;
            e.preventDefault();
            submit(pasted);
          }} />
      </label>
      {invalid && <span role="alert">{t("Insira um link de vídeo válido do YouTube.")}</span>}
      <button type="submit" className="secondary-btn">{t("Incorporar vídeo")}</button>
    </form>;
  }
  return <iframe className="youtube-player" title={title || "YouTube"} src={video.embed}
    sandbox="allow-scripts allow-same-origin allow-presentation"
    allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen />;
}
