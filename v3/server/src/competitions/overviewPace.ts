import type { OverviewPaceBucket } from "./schemas.ts";

export const OVERVIEW_PACE_BUCKET_MS = 30 * 60 * 1000;
const MAX_OVERVIEW_PACE_BUCKETS = 24;
const LIVE_FUTURE_BUCKETS = 4;

export type BucketCount = {
  readonly bucket: number;
  readonly count: number;
};

const formatBucketLabel = (bucketIndex: number, timeZone: string): string => {
  const instant = new Date(bucketIndex * OVERVIEW_PACE_BUCKET_MS);

  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(instant);
};

export const computeUploadRatePerMin = (recentUploads: number, windowMinutes = 15): number => {
  if (recentUploads <= 0 || windowMinutes <= 0) {
    return 0;
  }

  return Math.round((recentUploads / windowMinutes) * 10) / 10;
};

export const buildOverviewPace = (input: {
  readonly opensAt: Date | null;
  readonly closesAt: Date | null;
  readonly timeZone: string;
  readonly now: Date;
  readonly uploadBuckets: ReadonlyArray<BucketCount>;
  readonly errorBuckets: ReadonlyArray<BucketCount>;
}): Array<OverviewPaceBucket> => {
  const { opensAt, closesAt, timeZone, now, uploadBuckets, errorBuckets } = input;
  const hasData = uploadBuckets.length > 0 || errorBuckets.length > 0;
  const opened = opensAt !== null && opensAt.getTime() <= now.getTime();

  if (!hasData && !opened) {
    return [];
  }

  const nowBucket = Math.floor(now.getTime() / OVERVIEW_PACE_BUCKET_MS);
  const dataBuckets = [...uploadBuckets.map((row) => row.bucket), ...errorBuckets.map((row) => row.bucket)];
  const earliestData = dataBuckets.length > 0 ? Math.min(...dataBuckets) : null;
  const latestData = dataBuckets.length > 0 ? Math.max(...dataBuckets) : null;

  let startBucket: number;

  if (opensAt !== null) {
    const openBucket = Math.floor(opensAt.getTime() / OVERVIEW_PACE_BUCKET_MS);
    startBucket = earliestData !== null ? Math.min(openBucket, earliestData) : openBucket;
  } else if (earliestData !== null) {
    startBucket = earliestData;
  } else {
    return [];
  }

  let endBucket: number;

  if (closesAt !== null) {
    const closeBucket = Math.max(startBucket, Math.ceil(closesAt.getTime() / OVERVIEW_PACE_BUCKET_MS) - 1);
    endBucket = latestData !== null ? Math.max(closeBucket, latestData) : closeBucket;
  } else {
    endBucket = Math.max(nowBucket, latestData ?? nowBucket) + 2;
  }

  if (endBucket < startBucket) {
    endBucket = startBucket;
  }

  let windowStart = startBucket;
  let windowEnd = endBucket;

  if (windowEnd - windowStart + 1 > MAX_OVERVIEW_PACE_BUCKETS) {
    if (nowBucket > windowEnd) {
      windowStart = windowEnd - MAX_OVERVIEW_PACE_BUCKETS + 1;
    } else if (nowBucket < windowStart) {
      windowEnd = windowStart + MAX_OVERVIEW_PACE_BUCKETS - 1;
    } else {
      const targetEnd = Math.min(windowEnd, nowBucket + LIVE_FUTURE_BUCKETS);
      windowEnd = Math.max(targetEnd, windowStart + MAX_OVERVIEW_PACE_BUCKETS - 1);

      if (windowEnd > endBucket) {
        windowEnd = endBucket;
      }

      windowStart = Math.max(startBucket, windowEnd - MAX_OVERVIEW_PACE_BUCKETS + 1);
    }
  }

  const uploadsByBucket = new Map<number, number>();
  let priorCumulative = 0;

  for (const row of uploadBuckets) {
    uploadsByBucket.set(row.bucket, (uploadsByBucket.get(row.bucket) ?? 0) + row.count);

    if (row.bucket < windowStart) {
      priorCumulative += row.count;
    }
  }

  const errorsByBucket = new Map<number, number>();

  for (const row of errorBuckets) {
    errorsByBucket.set(row.bucket, (errorsByBucket.get(row.bucket) ?? 0) + row.count);
  }

  const buckets: Array<OverviewPaceBucket> = [];
  let runningTotal = priorCumulative;

  for (let bucket = windowStart; bucket <= windowEnd; bucket += 1) {
    const uploads = uploadsByBucket.get(bucket) ?? 0;
    const errors = errorsByBucket.get(bucket) ?? 0;

    const state: OverviewPaceBucket["state"] =
      bucket < nowBucket ? "past" : bucket === nowBucket ? "current" : "future";

    if (state !== "future") {
      runningTotal += uploads;
    }

    buckets.push({
      id: new Date(bucket * OVERVIEW_PACE_BUCKET_MS).toISOString(),
      label: formatBucketLabel(bucket, timeZone),
      uploads,
      cumulative: state === "future" ? null : runningTotal,
      errors,
      state,
    });
  }

  return buckets;
};

export type PeerScoreSummary = {
  readonly tiedAtTop: boolean;
  readonly topScore: number;
};

export const summarizePeerScores = (
  scores: ReadonlyArray<{ readonly picks: number; readonly topPicks: number }>,
): PeerScoreSummary => {
  const voted = scores.filter((row) => row.picks > 0);

  if (voted.length === 0) {
    return { tiedAtTop: false, topScore: 0 };
  }

  const bestTop = Math.max(...voted.map((row) => row.topPicks));

  if (bestTop > 0) {
    const topMatches = voted.filter((row) => row.topPicks === bestTop);

    return {
      tiedAtTop: topMatches.length > 1,
      topScore: bestTop,
    };
  }

  const bestPicks = Math.max(...voted.map((row) => row.picks));
  const pickMatches = voted.filter((row) => row.picks === bestPicks);

  return {
    tiedAtTop: pickMatches.length > 1,
    topScore: bestPicks,
  };
};
