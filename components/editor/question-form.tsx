"use client";

import { useEffect, useState, type FormEvent } from "react";
import { questionTypeLabels, questionTypes, type QuestionType } from "@/lib/game/question-content";
import { previewMediaUrl, readAudioDurationSeconds, uploadEditorFile } from "@/lib/media/upload-client";
import { isStoredAudio, isStoredImage, isStoredVideo } from "@/lib/media/ref";

export type QuestionDraft = {
  id: string | null;
  type: QuestionType;
  stepSeconds: string;
  prompt: string;
  videoUrl: string;
  audioUrl: string;
  audioDuration: string;
  answerSeconds: string;
  musicPoints: string;
  options: string[];
  correctIndex: number;
  images: string[];
  imagePoints: string[];
  clues: string[];
  answerMode: "alternativ" | "fritext";
  acceptedText: string;
  facit: string;
};

const fieldClass = "rounded-xl border border-line bg-white px-3 text-base text-ink";

export function QuestionForm({
  draft,
  pending,
  error,
  onChange,
  onSubmit,
  onCancel,
}: {
  draft: QuestionDraft;
  pending: boolean;
  error: string | null;
  onChange: (draft: QuestionDraft) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}) {
  function update(patch: Partial<QuestionDraft>) {
    onChange({ ...draft, ...patch });
  }

  function updateList(key: "options" | "images" | "clues", index: number, value: string) {
    const next = [...draft[key]];
    next[index] = value;
    update({ [key]: next });
  }

  const timeLabel =
    draft.type === "video_alternativ"
      ? "Sekunder spelarna får på sig"
      : draft.type === "bilder_text"
        ? "Sekunder per bild"
        : "Sekunder per ledtråd";

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4 rounded-2xl bg-card p-4 text-ink shadow-lg">
      <h2 className="text-lg font-semibold">{draft.id ? "Ändra fråga" : "Ny fråga"}</h2>
      <label className="flex flex-col gap-2 text-sm font-medium">
        Typ
        <select
          value={draft.type}
          onChange={(event) => {
            const type = event.target.value as QuestionType;
            update({ type });
          }}
          className={`h-12 ${fieldClass}`}
        >
          {questionTypes.map((type) => (
            <option key={type} value={type}>
              {questionTypeLabels[type]}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-2 text-sm font-medium">
        Frågetext på TV:n
        <input
          value={draft.prompt}
          onChange={(event) => update({ prompt: event.target.value })}
          maxLength={200}
          className={`h-12 ${fieldClass}`}
        />
      </label>
      {draft.type === "musik" ? null : (
        <label className="flex flex-col gap-2 text-sm font-medium">
          {timeLabel}
          <input
            type="number"
            min={5}
            max={180}
            value={draft.stepSeconds}
            onChange={(event) => update({ stepSeconds: event.target.value })}
            className={`h-12 ${fieldClass}`}
          />
        </label>
      )}
      {draft.type === "video_alternativ" ? <VideoFields draft={draft} update={update} /> : null}
      {draft.type === "bilder_text" ? (
        <ImageFields draft={draft} updateList={updateList} update={update} />
      ) : null}
      {draft.type === "steg_pa_sparet" ? <ClueFields draft={draft} updateList={updateList} /> : null}
      {draft.type === "musik" ? <AudioFields draft={draft} update={update} /> : null}
      <AnswerFields draft={draft} update={update} updateList={updateList} />
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <div className="flex gap-3">
        <button
          type="submit"
          disabled={pending}
          className="h-12 flex-1 rounded-xl bg-accent font-semibold text-accent-ink disabled:opacity-50"
        >
          {pending ? "Sparar…" : "Spara fråga"}
        </button>
        {draft.id ? (
          <button type="button" onClick={onCancel} className="h-12 rounded-xl border border-line px-4 font-semibold">
            Avbryt
          </button>
        ) : null}
      </div>
    </form>
  );
}

function VideoFields({
  draft,
  update,
}: {
  draft: QuestionDraft;
  update: (patch: Partial<QuestionDraft>) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const uploaded = isStoredVideo(draft.videoUrl);

  async function onFile(file: File | undefined) {
    if (!file) {
      return;
    }
    setUploading(true);
    setUploadError(null);
    try {
      const ref = await uploadEditorFile(file, "video");
      update({ videoUrl: ref });
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "Kunde inte ladda upp videon.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-2 text-sm font-medium">
        Ladda upp video
        <input
          type="file"
          accept="video/mp4,video/webm,video/quicktime"
          disabled={uploading}
          onChange={(event) => void onFile(event.target.files?.[0])}
          className="text-sm"
        />
      </label>
      {uploaded ? (
        <div className="flex flex-col gap-2">
          <MediaPreview mediaRef={draft.videoUrl} kind="video" />
          <button type="button" onClick={() => update({ videoUrl: "" })} className="self-start text-sm font-semibold underline">
            Ta bort videon
          </button>
        </div>
      ) : (
        <label className="flex flex-col gap-2 text-sm font-medium">
          Eller YouTube-länk
          <input
            value={draft.videoUrl}
            onChange={(event) => update({ videoUrl: event.target.value })}
            className={`h-12 ${fieldClass}`}
          />
        </label>
      )}
      <label className="flex flex-col gap-2 text-sm font-medium">
        Poäng för rätt svar
        <input
          type="number"
          min={0}
          max={100}
          value={draft.musicPoints}
          onChange={(event) => update({ musicPoints: event.target.value })}
          className={`h-12 ${fieldClass}`}
        />
      </label>
      {uploading ? <p className="text-sm text-muted">Laddar upp videon…</p> : null}
      {uploadError ? <p className="text-sm text-danger">{uploadError}</p> : null}
    </div>
  );
}

function ImageFields({
  draft,
  updateList,
  update,
}: {
  draft: QuestionDraft;
  updateList: (key: "options" | "images" | "clues", index: number, value: string) => void;
  update: (patch: Partial<QuestionDraft>) => void;
}) {
  function updatePoints(index: number, value: string) {
    const next = [...draft.imagePoints];
    next[index] = value;
    update({ imagePoints: next });
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm font-medium">Bilder, svårast först. Första bilden stannar kvar när nästa visas.</p>
      {draft.images.map((image, index) => (
        <ImageSlot
          key={index}
          image={image}
          points={draft.imagePoints[index] ?? ""}
          index={index}
          updateList={updateList}
          updatePoints={updatePoints}
        />
      ))}
    </div>
  );
}

function ImageSlot({
  image,
  points,
  index,
  updateList,
  updatePoints,
}: {
  image: string;
  points: string;
  index: number;
  updateList: (key: "options" | "images" | "clues", index: number, value: string) => void;
  updatePoints: (index: number, value: string) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const uploaded = isStoredImage(image);

  async function onFile(file: File | undefined) {
    if (!file) {
      return;
    }
    setUploading(true);
    setUploadError(null);
    try {
      const ref = await uploadEditorFile(file, "image");
      updateList("images", index, ref);
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "Kunde inte ladda upp bilden.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line p-3">
      <div className="flex items-end justify-between gap-3">
        <p className="text-sm font-medium">Bild {index + 1}</p>
        <label className="flex w-28 flex-col gap-1 text-sm font-medium">
          Poäng
          <input
            type="number"
            min={0}
            max={100}
            value={points}
            aria-label={`Poäng för bild ${index + 1}`}
            onChange={(event) => updatePoints(index, event.target.value)}
            className={`h-10 ${fieldClass}`}
          />
        </label>
      </div>
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        disabled={uploading}
        aria-label={`Ladda upp bild ${index + 1}`}
        onChange={(event) => void onFile(event.target.files?.[0])}
        className="text-sm"
      />
      {uploaded ? (
        <MediaPreview mediaRef={image} kind="image" />
      ) : (
        <input
          value={image}
          aria-label={`Bildadress ${index + 1}`}
          placeholder="Eller https-adress"
          onChange={(event) => updateList("images", index, event.target.value)}
          className={`h-12 ${fieldClass}`}
        />
      )}
      {image ? (
        <button type="button" onClick={() => updateList("images", index, "")} className="self-start text-sm font-semibold underline">
          Ta bort bilden
        </button>
      ) : null}
      {uploading ? <p className="text-sm text-muted">Laddar upp bilden…</p> : null}
      {uploadError ? <p className="text-sm text-danger">{uploadError}</p> : null}
    </div>
  );
}

function AudioFields({
  draft,
  update,
}: {
  draft: QuestionDraft;
  update: (patch: Partial<QuestionDraft>) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const uploaded = isStoredAudio(draft.audioUrl);

  async function onFile(file: File | undefined) {
    if (!file) {
      return;
    }
    setUploading(true);
    setUploadError(null);
    try {
      const duration = await readAudioDurationSeconds(file);
      const ref = await uploadEditorFile(file, "audio");
      update({ audioUrl: ref, audioDuration: String(duration) });
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "Kunde inte ladda upp ljudfilen.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-2 text-sm font-medium">
        Ladda upp ljudfil
        <input
          type="file"
          accept="audio/mpeg,audio/mp3,audio/wav,audio/ogg,audio/mp4,audio/aac,audio/webm,.mp3,.wav,.ogg,.m4a,.aac"
          disabled={uploading}
          onChange={(event) => void onFile(event.target.files?.[0])}
          className="text-sm"
        />
      </label>
      {uploaded ? (
        <div className="flex flex-col gap-2">
          <MediaPreview mediaRef={draft.audioUrl} kind="audio" />
          <p className="text-sm text-muted">
            Låten spelas i {draft.audioDuration || "?"} sekunder, hela längden.
            {Number.isInteger(Number(draft.audioDuration)) && Number.isInteger(Number(draft.answerSeconds))
              ? ` Spelarna har ${Number(draft.audioDuration) + Number(draft.answerSeconds)} sekunder på sig totalt.`
              : ""}
          </p>
          <button
            type="button"
            onClick={() => update({ audioUrl: "", audioDuration: "" })}
            className="self-start text-sm font-semibold underline"
          >
            Ta bort ljudfilen
          </button>
        </div>
      ) : (
        <p className="text-sm text-muted">Ljudet spelas i hela sin längd. Sedan kommer svarstiden.</p>
      )}
      <label className="flex flex-col gap-2 text-sm font-medium">
        Sekunder att svara efter ljudet
        <input
          type="number"
          min={0}
          max={180}
          value={draft.answerSeconds}
          onChange={(event) => update({ answerSeconds: event.target.value })}
          className={`h-12 ${fieldClass}`}
        />
      </label>
      <label className="flex flex-col gap-2 text-sm font-medium">
        Poäng för rätt svar
        <input
          type="number"
          min={0}
          max={100}
          value={draft.musicPoints}
          onChange={(event) => update({ musicPoints: event.target.value })}
          className={`h-12 ${fieldClass}`}
        />
      </label>
      {uploading ? <p className="text-sm text-muted">Laddar upp ljudfilen…</p> : null}
      {uploadError ? <p className="text-sm text-danger">{uploadError}</p> : null}
    </div>
  );
}

function MediaPreview({ mediaRef, kind }: { mediaRef: string; kind: "image" | "video" | "audio" }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void previewMediaUrl(mediaRef)
      .then((next) => {
        if (active) {
          setUrl(next);
        }
      })
      .catch(() => {
        if (active) {
          setUrl(null);
        }
      });
    return () => {
      active = false;
    };
  }, [mediaRef]);

  if (!url) {
    return <p className="text-sm text-muted">Hämtar förhandsvisning…</p>;
  }
  if (kind === "video") {
    return <video src={url} controls className="max-h-56 w-full rounded-xl bg-black" />;
  }
  if (kind === "audio") {
    return <audio src={url} controls className="w-full" />;
  }
  return <img src={url} alt="" className="max-h-56 w-full rounded-xl object-contain" />;
}

function ClueFields({
  draft,
  updateList,
}: {
  draft: QuestionDraft;
  updateList: (key: "options" | "images" | "clues", index: number, value: string) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium">Ledtrådar, svårast först</p>
      {draft.clues.map((clue, index) => (
        <input
          key={index}
          value={clue}
          aria-label={`Ledtråd ${index + 1}`}
          onChange={(event) => updateList("clues", index, event.target.value)}
          className={`h-12 ${fieldClass}`}
        />
      ))}
    </div>
  );
}

function AnswerFields({
  draft,
  update,
  updateList,
}: {
  draft: QuestionDraft;
  update: (patch: Partial<QuestionDraft>) => void;
  updateList: (key: "options" | "images" | "clues", index: number, value: string) => void;
}) {
  return (
    <>
      <label className="flex flex-col gap-2 text-sm font-medium">
        Sätt att svara
        <select
          value={draft.answerMode}
          onChange={(event) => update({ answerMode: event.target.value as QuestionDraft["answerMode"] })}
          className={`h-12 ${fieldClass}`}
        >
          <option value="fritext">Fritext</option>
          <option value="alternativ">Fyra alternativ</option>
        </select>
      </label>
      {draft.answerMode === "alternativ" ? (
        <OptionFields draft={draft} update={update} updateList={updateList} />
      ) : (
        <AcceptedFields draft={draft} update={update} />
      )}
    </>
  );
}

function OptionFields({
  draft,
  update,
  updateList,
}: {
  draft: QuestionDraft;
  update: (patch: Partial<QuestionDraft>) => void;
  updateList: (key: "options" | "images" | "clues", index: number, value: string) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-medium">Svarsalternativ</legend>
      {draft.options.map((option, index) => (
        <div key={index} className="flex items-center gap-2">
          <input
            type="radio"
            name="correct-option"
            checked={draft.correctIndex === index}
            onChange={() => update({ correctIndex: index })}
            aria-label={`Alternativ ${index + 1} är rätt`}
          />
          <input
            value={option}
            aria-label={`Alternativ ${index + 1}`}
            onChange={(event) => updateList("options", index, event.target.value)}
            className={`h-12 flex-1 ${fieldClass}`}
          />
        </div>
      ))}
      <p className="text-sm text-muted">Markera det rätta alternativet.</p>
    </fieldset>
  );
}

function AcceptedFields({
  draft,
  update,
}: {
  draft: QuestionDraft;
  update: (patch: Partial<QuestionDraft>) => void;
}) {
  return (
    <>
      <label className="flex flex-col gap-2 text-sm font-medium">
        Godkända svar, ett per rad
        <textarea
          value={draft.acceptedText}
          onChange={(event) => update({ acceptedText: event.target.value })}
          rows={4}
          className={`py-3 ${fieldClass}`}
        />
      </label>
      <label className="flex flex-col gap-2 text-sm font-medium">
        Facit på TV:n
        <input
          value={draft.facit}
          onChange={(event) => update({ facit: event.target.value })}
          maxLength={80}
          className={`h-12 ${fieldClass}`}
        />
      </label>
    </>
  );
}
