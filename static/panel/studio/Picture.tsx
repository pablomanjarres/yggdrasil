import { useEffect, useId, useRef, useState, type DragEvent } from 'react';
import { ArrowsClockwiseIcon, ImageIcon, TrashIcon } from '@phosphor-icons/react';

const BRIEF_LIMIT = 240;
const MAX_BYTES = 10 * 1024 * 1024;
const ACCEPTED = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif'];

type Props = {
  brief: string;
  file?: File;
  onFile: (file?: File) => void;
  onBrief: (brief: string) => void;
  preview: boolean;
  locked: boolean;
};

/** Returns a reason the file cannot be used, or undefined when it is acceptable. */
function rejection(file: File) {
  if (!ACCEPTED.includes(file.type)) return 'Use a PNG, JPEG, WebP, GIF or AVIF image.';
  if (file.size > MAX_BYTES) return 'Choose an image under 10 MB.';
  return undefined;
}

/** Keeps a browser object URL for the chosen file and revokes it when the file changes. */
function useObjectUrl(file?: File) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!file) return setUrl(undefined);
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return url;
}

export function Picture({ brief, file, onFile, onBrief, preview, locked }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string>();
  const [dragging, setDragging] = useState(false);
  const url = useObjectUrl(file);
  const ids = useId();
  const briefId = `${ids}-brief`;
  const hintId = `${ids}-hint`;
  const label = brief.trim() || 'Post image';

  function choose(next?: File) {
    if (!next || locked) return;
    const reason = rejection(next);
    setError(reason);
    if (!reason) onFile(next);
  }

  function drop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    choose(event.dataTransfer.files[0]);
  }

  function over(event: DragEvent) {
    if (locked || !event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    setDragging(true);
  }

  if (preview) {
    return (
      <figure className="draft-picture" data-preview>
        {url
          ? <img className="draft-picture-image" src={url} alt={brief.trim()} />
          : <div className="draft-picture-slot" role="img" aria-label={`Image placeholder: ${label}`}>
              <ImageIcon weight="duotone" size={30} aria-hidden />
              {brief.trim() && <span className="draft-picture-brief-text">{brief}</span>}
            </div>}
      </figure>
    );
  }

  return (
    <figure className="draft-picture" aria-busy={locked || undefined}
      data-dragging={dragging || undefined} data-locked={locked || undefined}
      onDragOver={over} onDragLeave={event => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }} onDrop={drop}>
      <input ref={input} type="file" accept={ACCEPTED.join(',')} hidden disabled={locked}
        onChange={event => { choose(event.target.files?.[0]); event.target.value = ''; }} />
      {url ? (
        <div className="draft-picture-frame">
          <img className="draft-picture-image" src={url} alt={brief.trim()} />
          <div className="draft-picture-actions">
            <button type="button" className="draft-picture-action" disabled={locked}
              aria-label="Replace image" title="Replace image" onClick={() => input.current?.click()}>
              <ArrowsClockwiseIcon size={15} aria-hidden /> Replace
            </button>
            <button type="button" className="draft-picture-action" disabled={locked}
              aria-label="Remove image" title="Remove image" onClick={() => { setError(undefined); onFile(undefined); }}>
              <TrashIcon size={15} aria-hidden />
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="draft-picture-slot" disabled={locked}
          aria-describedby={hintId} onClick={() => input.current?.click()}>
          <ImageIcon weight="duotone" size={30} aria-hidden />
          <span className="draft-picture-add">Add image</span>
          <span id={hintId} className="draft-picture-hint">
            {dragging ? 'Drop to add' : 'Drop a file or browse · PNG, JPEG, WebP, GIF · up to 10 MB'}
          </span>
        </button>
      )}
      {error && <p className="draft-picture-error" role="alert">{error}</p>}
      <figcaption className="draft-picture-caption">
        <label htmlFor={briefId} className="draft-picture-label">
          {url ? 'Alt text' : 'Image brief'}
          <span aria-hidden>{brief.length}/{BRIEF_LIMIT}</span>
        </label>
        <textarea id={briefId} className="draft-picture-brief" rows={2} maxLength={BRIEF_LIMIT}
          value={brief} disabled={locked}
          placeholder={url ? 'Describe the image for people who cannot see it' : 'What should this image show?'}
          onChange={event => onBrief(event.target.value.slice(0, BRIEF_LIMIT))} />
      </figcaption>
    </figure>
  );
}
