const pointsByStep = [10, 8, 6, 4, 2] as const;

export const facitHoldMs = 5000;
export const urgentTimerMs = 5000;
export const mediaHoldMs = 30000;

export function isTimerUrgent(remainingMs: number | null) {
  return remainingMs !== null && remainingMs > 0 && remainingMs <= urgentTimerMs;
}

export function revealStartedAtOf(playerView: unknown, fallback: string | null) {
  if (playerView && typeof playerView === "object" && "revealStartedAt" in playerView) {
    const value = (playerView as { revealStartedAt?: unknown }).revealStartedAt;
    if (typeof value === "string" && value.length > 0) {
      return value;
    }
  }
  return fallback;
}

export function leaderboardReady(revealStartedAt: string | null, nowMs: number) {
  if (!revealStartedAt) {
    return true;
  }
  return nowMs >= new Date(revealStartedAt).getTime() + facitHoldMs;
}

export function pointsForStep(stepNumber: number) {
  if (stepNumber < 1 || stepNumber > pointsByStep.length) {
    return 0;
  }
  return pointsByStep[stepNumber - 1];
}

export function defaultImagePoints(count: number) {
  return Array.from({ length: Math.max(count, 0) }, (_, index) => pointsForStep(index + 1) || 2);
}

export function musicPointsOf(content: Record<string, unknown>) {
  const points = Number(content.points);
  if (!Number.isInteger(points) || points < 0 || points > 100) {
    return 10;
  }
  return points;
}

export function videoPointsOf(content: Record<string, unknown>) {
  return musicPointsOf(content);
}

export function musicAnswerSecondsOf(content: Record<string, unknown>) {
  const seconds = Number(content.answerSeconds);
  if (!Number.isInteger(seconds) || seconds < 0 || seconds > 180) {
    return 0;
  }
  return seconds;
}

export function musicDurationOf(content: Record<string, unknown>, stepSeconds: number) {
  const duration = Number(content.durationSeconds);
  if (Number.isInteger(duration) && duration >= 1 && duration <= 600) {
    return duration;
  }
  return Math.max(1, stepSeconds - musicAnswerSecondsOf(content));
}

export function imagePointsOf(content: Record<string, unknown>, imageCount: number) {
  const fallback = defaultImagePoints(imageCount);
  if (!Array.isArray(content.imagePoints) || content.imagePoints.length !== imageCount) {
    return fallback;
  }
  const points = content.imagePoints.map((value) => Number(value));
  if (points.some((value) => !Number.isInteger(value) || value < 0 || value > 100)) {
    return fallback;
  }
  return points;
}

export function deadlineMs(startedAt: string, stepSeconds: number, stepCount: number) {
  return new Date(startedAt).getTime() + stepCount * stepSeconds * 1000;
}

export function currentStepNumber(startedAt: string, stepSeconds: number, stepCount: number, nowMs: number) {
  if (stepCount <= 1) {
    return 1;
  }
  const elapsed = Math.max(0, nowMs - new Date(startedAt).getTime());
  return Math.min(stepCount, Math.floor(elapsed / (stepSeconds * 1000)) + 1);
}

export function currentStepRemainingMs(
  startedAt: string,
  stepSeconds: number,
  stepCount: number,
  nowMs: number,
) {
  const start = new Date(startedAt).getTime();
  const deadline = deadlineMs(startedAt, stepSeconds, stepCount);
  if (nowMs >= deadline) {
    return 0;
  }
  const stepMs = stepSeconds * 1000;
  const elapsed = Math.max(0, nowMs - start);
  const stepIndex = Math.min(stepCount - 1, Math.floor(elapsed / stepMs));
  const remainingInStep = stepMs - (elapsed - stepIndex * stepMs);
  return Math.max(0, Math.min(remainingInStep, deadline - nowMs));
}
