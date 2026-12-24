export const mediaBucket = "quiz-media";

const imageRef = /^storage:images\/[0-9a-f-]{36}\.(jpg|png|webp|gif)$/;
const videoRef = /^storage:videos\/[0-9a-f-]{36}\.(mp4|webm|mov)$/;
const audioRef = /^storage:audio\/[0-9a-f-]{36}\.(mp3|wav|ogg|m4a|aac|webm)$/;

export function isStoredImage(value: string) {
  return imageRef.test(value);
}

export function isStoredVideo(value: string) {
  return videoRef.test(value);
}

export function isStoredAudio(value: string) {
  return audioRef.test(value);
}

export function storageObjectPath(value: string) {
  if (!isStoredImage(value) && !isStoredVideo(value) && !isStoredAudio(value)) {
    return null;
  }
  return value.slice("storage:".length);
}

export function storedMediaRef(path: string) {
  return `storage:${path}`;
}
