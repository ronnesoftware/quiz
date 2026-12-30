import { isStoredAudio, isStoredImage, isStoredVideo } from "@/lib/media/ref";

export const questionTypes = ["video_alternativ", "bilder_text", "steg_pa_sparet", "musik"] as const;

export type QuestionType = (typeof questionTypes)[number];

export const questionTypeLabels: Record<QuestionType, string> = {
  video_alternativ: "Video",
  bilder_text: "Bilder",
  steg_pa_sparet: "Ledtrådar",
  musik: "Musik",
};

export type AnswerMode = "alternativ" | "fritext";

export function answerModeOf(type: string, content: Record<string, unknown>): AnswerMode {
  if (content.answerMode === "alternativ" || content.answerMode === "fritext") {
    return content.answerMode;
  }
  return type === "video_alternativ" ? "alternativ" : "fritext";
}

export function normalizeAnswer(value: string) {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase("sv-SE");
}

export function isAcceptedAnswer(answer: string, accepted: string[]) {
  const needle = normalizeAnswer(answer);
  return needle.length > 0 && accepted.some((item) => normalizeAnswer(item) === needle);
}

export type ParsedQuestion = {
  type: QuestionType;
  stepSeconds: number;
  content: Record<string, unknown>;
};

export function parseQuestionBody(body: unknown): { ok: true; value: ParsedQuestion } | { ok: false; error: string } {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Ogiltig fråga." };
  }

  const row = body as Record<string, unknown>;
  if (!questionTypes.includes(row.type as QuestionType)) {
    return { ok: false, error: "Välj en frågetyp." };
  }

  const type = row.type as QuestionType;
  const durationSeconds = Number(row.durationSeconds);
  const answerSeconds = Number(row.answerSeconds);
  const stepSeconds = type === "musik" ? durationSeconds + answerSeconds : Number(row.stepSeconds);
  if (type === "musik") {
    if (!Number.isInteger(durationSeconds) || durationSeconds < 1 || durationSeconds > 600) {
      return { ok: false, error: "Ljudfilen måste vara mellan 1 och 600 sekunder." };
    }
    if (!Number.isInteger(answerSeconds) || answerSeconds < 0 || answerSeconds > 180) {
      return { ok: false, error: "Svarstiden efter ljudet ska vara ett heltal mellan 0 och 180 sekunder." };
    }
  } else if (!Number.isInteger(stepSeconds) || stepSeconds < 5 || stepSeconds > 180) {
    return { ok: false, error: "Tiden per steg ska vara ett heltal mellan 5 och 180 sekunder." };
  }

  const prompt = requiredText(row.prompt, "Frågetexten", 200);
  if (typeof prompt !== "string") {
    return prompt;
  }

  const media: Record<string, unknown> = { prompt };

  if (type === "video_alternativ") {
    const videoUrl = typeof row.videoUrl === "string" ? row.videoUrl.trim() : "";
    if (!youtubeVideoId(videoUrl) && !isStoredVideo(videoUrl)) {
      return { ok: false, error: "Ladda upp en video eller klistra in en YouTube-adress." };
    }
    const points = Number(row.points);
    if (!Number.isInteger(points) || points < 0 || points > 100) {
      return { ok: false, error: "Poängen ska vara ett heltal mellan 0 och 100." };
    }
    media.videoUrl = videoUrl;
    media.points = points;
  } else if (type === "bilder_text") {
    const images = imageList(row.images);
    if (!Array.isArray(images)) {
      return images;
    }
    const imagePoints = pointList(row.imagePoints, images.length);
    if (!Array.isArray(imagePoints)) {
      return imagePoints;
    }
    media.images = images;
    media.imagePoints = imagePoints;
  } else if (type === "musik") {
    const audioUrl = typeof row.audioUrl === "string" ? row.audioUrl.trim() : "";
    if (!isStoredAudio(audioUrl)) {
      return { ok: false, error: "Ladda upp en ljudfil." };
    }
    const points = Number(row.points);
    if (!Number.isInteger(points) || points < 0 || points > 100) {
      return { ok: false, error: "Poängen ska vara ett heltal mellan 0 och 100." };
    }
    media.audioUrl = audioUrl;
    media.durationSeconds = durationSeconds;
    media.answerSeconds = answerSeconds;
    media.points = points;
  } else {
    const clues = plainList(row.clues, "ledtråd", 5);
    if (!Array.isArray(clues)) {
      return clues;
    }
    media.clues = clues;
  }

  if (row.answerMode !== "alternativ" && row.answerMode !== "fritext") {
    return { ok: false, error: "Välj om spelarna svarar med alternativ eller fritext." };
  }

  if (row.answerMode === "alternativ") {
    const options = fourOptions(row.options);
    if (!Array.isArray(options)) {
      return options;
    }
    const correctIndex = correctOption(row.correctIndex);
    if (typeof correctIndex !== "number") {
      return correctIndex;
    }
    return {
      ok: true,
      value: {
        type,
        stepSeconds,
        content: { ...media, answerMode: "alternativ", options, correctIndex },
      },
    };
  }

  const acceptedAnswers = answerList(row.acceptedAnswers);
  if (!Array.isArray(acceptedAnswers)) {
    return acceptedAnswers;
  }
  const facit = requiredText(row.facit, "Facit", 80);
  if (typeof facit !== "string") {
    return facit;
  }

  return {
    ok: true,
    value: {
      type,
      stepSeconds,
      content: { ...media, answerMode: "fritext", acceptedAnswers, facit },
    },
  };
}

function requiredText(value: unknown, label: string, max: number): string | { ok: false; error: string } {
  if (typeof value !== "string" || value.trim().length === 0) {
    return { ok: false, error: `${label} saknas.` };
  }
  const trimmed = value.trim();
  if (trimmed.length > max) {
    return { ok: false, error: `${label} får vara högst ${max} tecken.` };
  }
  return trimmed;
}

function fourOptions(value: unknown): string[] | { ok: false; error: string } {
  if (!Array.isArray(value) || value.length !== 4) {
    return { ok: false, error: "Det ska finnas exakt fyra svarsalternativ." };
  }
  const options = value.map((option) => (typeof option === "string" ? option.trim() : ""));
  if (options.some((option) => option.length === 0 || option.length > 80)) {
    return { ok: false, error: "Varje alternativ ska vara 1–80 tecken." };
  }
  return options;
}

function correctOption(value: unknown): number | { ok: false; error: string } {
  const index = Number(value);
  if (!Number.isInteger(index) || index < 0 || index > 3) {
    return { ok: false, error: "Markera vilket alternativ som är rätt." };
  }
  return index;
}

function plainList(
  value: unknown,
  label: string,
  max: number,
  itemMax = 200,
): string[] | { ok: false; error: string } {
  if (!Array.isArray(value)) {
    return { ok: false, error: `Lägg till minst en ${label}.` };
  }
  const items = value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean);
  const plural = label === "bild" ? "bilder" : "ledtrådar";
  if (items.length < 1 || items.length > max) {
    return { ok: false, error: `Använd 1–${max} ${plural}.` };
  }
  if (items.some((item) => item.length > itemMax)) {
    return { ok: false, error: `Varje ${label} får vara högst ${itemMax} tecken.` };
  }
  return items;
}

function pointList(value: unknown, count: number): number[] | { ok: false; error: string } {
  if (value === undefined) {
    return Array.from({ length: count }, (_, index) => [10, 8, 6, 4, 2][index] ?? 2);
  }
  if (!Array.isArray(value) || value.length !== count) {
    return { ok: false, error: "Ange poäng för varje bild." };
  }
  const points = value.map((item) => Number(item));
  if (points.some((item) => !Number.isInteger(item) || item < 0 || item > 100)) {
    return { ok: false, error: "Poängen för varje bild ska vara ett heltal mellan 0 och 100." };
  }
  return points;
}

function imageList(value: unknown): string[] | { ok: false; error: string } {
  const items = plainList(value, "bild", 5, 500);
  if (!Array.isArray(items)) {
    return items;
  }
  const images = items.map((item) => imageSource(item));
  if (images.some((image) => !image)) {
    return { ok: false, error: "Varje bild måste vara en uppladdad fil eller en https-adress." };
  }
  return images.filter((image): image is string => Boolean(image));
}

function imageSource(value: string) {
  if (isStoredImage(value)) {
    return value;
  }
  return httpsUrl(value);
}

function answerList(value: unknown): string[] | { ok: false; error: string } {
  if (!Array.isArray(value)) {
    return { ok: false, error: "Lägg till minst ett godkänt svar." };
  }
  const answers = value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean);
  if (answers.length < 1 || answers.length > 20) {
    return { ok: false, error: "Lägg till 1–20 godkända svar." };
  }
  if (answers.some((answer) => answer.length > 80)) {
    return { ok: false, error: "Varje godkänt svar får vara högst 80 tecken." };
  }
  return answers;
}

function httpsUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export function youtubeVideoId(value: string) {
  try {
    const url = new URL(value);
    const host = url.hostname.replace(/^www\./, "");
    const idPattern = /^[\w-]{6,}$/;
    if (host === "youtu.be") {
      const id = url.pathname.split("/").filter(Boolean)[0] ?? "";
      return idPattern.test(id) ? id : null;
    }
    if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
      const pathId = url.pathname.split("/").filter(Boolean);
      if ((pathId[0] === "embed" || pathId[0] === "shorts") && pathId[1] && idPattern.test(pathId[1])) {
        return pathId[1];
      }
      const id = url.searchParams.get("v") ?? "";
      return idPattern.test(id) ? id : null;
    }
  } catch {
    return null;
  }
  return null;
}
