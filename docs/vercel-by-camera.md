# Running Blikka on Vercel

Set `DEPLOYMENT_PROFILE=vercel` (the legacy value `vercel-by-camera` also activates the same profile). AWS remains the default when `DEPLOYMENT_PROFILE` is unset.

This profile supports both **classic marathons** (medium-sized events) and **by-camera** events without AWS S3, SQS, EventBridge, Lambda, or ECS Fargate.

## What runs where

```mermaid
flowchart LR
  Browser --> Web[Next.js on Vercel]
  Browser -- Direct upload with scoped token --> Blob[Vercel Blob]
  Blob -- Signed completion callback --> Web
  Web --> UploadQ[Queue: by-camera-uploads]
  UploadQ --> Processor[Upload worker: EXIF + thumbnail]
  Processor -- Last photo finalized --> FinalizeQ[Queue: marathon-finalize]
  Processor -- Last photo finalized --> SheetQ[Queue: marathon-contact-sheet]
  FinalizeQ --> Finalizer[Finalize DB + Validation]
  SheetQ --> Sheets[Contact sheet builder + Resend email]
  Web --> SmsQ[Queue: by-camera-sms]
  SmsQ --> SMS[Twilio SMS]
  Browser -- Direct folder export (File System Access API) --> Blob
  Processor --> DB[Existing Postgres]
  Processor --> Redis[Existing Upstash Redis + realtime]
  Finalizer --> DB
  Finalizer --> Redis
  Sheets --> Blob
  Sheets --> DB
  Sheets --> Resend[Existing Resend email]
```

- **Uploads:** Both classic marathon (8 or 24 photos) and by-camera (1 photo) uploads go directly from the browser to Vercel Blob using scoped client tokens, avoiding Vercel Function body limits. The signed completion webhook (`/api/blob/upload`) enqueues each key onto `by-camera-uploads`.
- **Per-photo processing (`src/app/api/queues/by-camera/route.ts`, 3008 MB, 300 s, `maxConcurrency: 6`):** Extracts EXIF, writes a 512 px thumbnail to Blob, and atomically increments the participant's Redis counter. Once the last expected photo finishes, `BusService` publishes to `marathon-finalize` (and `marathon-contact-sheet` when `expectedCount > 1`) with session-scoped idempotency keys.
- **Finalization and validation (`src/app/api/queues/finalize/route.ts`, 1024 MB, 120 s, `maxConcurrency: 5`):** Persists submission metadata to Postgres, runs validation rules, settles participant status (`completed` / `verified`), and emits realtime events.
- **Automatic contact sheets (`src/app/api/queues/contact-sheet/route.ts`, 4096 MB, 300 s, `maxConcurrency: 3`):** Generates 8- or 24-photo contact sheets with bundled Liberation Sans fonts, saves the JPEG to Blob, records the DB row, and emails the participant via Resend. Never invoked for single-photo (`by-camera`) sessions.
- **Manual and custom contact sheets:** Admin regeneration runs on a dedicated 4096 MB / 180 s route (`/api/admin/[domain]/contact-sheet/generate`) so `/api/trpc` stays at default memory (1024 MB) for all other traffic. The custom contact-sheet builder stages input photos directly to Blob via `/api/admin/[domain]/contact-sheet/custom/prepare`, builds the sheet on `/api/admin/[domain]/contact-sheet/custom` (4096 MB, 180 s), cleans up staging objects, and returns a direct Blob download URL so neither requests nor responses hit Vercel's 4.5 MB body limit.
- **Bulk photo downloads (browser-based):** Marathon photo archives and by-camera topic images download directly in Chrome/Edge via the File System Access API (`marathon_photos_manifest` / `by_camera_topic_images_manifest`). Files stream directly from Vercel Blob to disk with concurrency 4 and skip already-saved files if resumed. Server-side Fargate bulk ZIP jobs remain disabled on Vercel.

## Manual Vercel setup

1. Create one Vercel project using **Next.js**, root directory **`apps/web`**, and allow source files outside the root directory. Use Node.js 22 and Bun to install the monorepo. Suggested install command: `cd ../.. && bun install --frozen-lockfile --ignore-scripts`. Use `bun run build` as the build command.
2. Use a Vercel plan supporting 4096 MB functions and 300 s duration. `apps/web/vercel.json` places functions in `arn1` and configures `queue/v2beta` triggers for `by-camera-uploads`, `marathon-finalize`, `marathon-contact-sheet`, and `by-camera-sms`. Enable Vercel Queues for the project. Producers and consumers must run in the same region.
3. Create a **public Vercel Blob store** near `arn1` and connect it to the project. Set `BLOB_READ_WRITE_TOKEN` and `NEXT_PUBLIC_BLOB_BASE_URL` (store origin without a bucket suffix, e.g. `https://<store-id>.public.blob.vercel-storage.com`).
4. Set `BLOB_CALLBACK_ORIGIN` to the canonical HTTPS origin of the Vercel deployment (e.g. `https://www.blikka.app`). Blob must reach `/api/blob/upload` without interactive deployment protection.
5. Attach root, `www`, and required tenant subdomains so tenant routing, auth cookies, voting links, and OAuth redirects continue to work.

### Environment variables

| Variable | Value |
| --- | --- |
| `DEPLOYMENT_PROFILE` | `vercel` (or `vercel-by-camera`) |
| `BLOB_READ_WRITE_TOKEN` | Connected Blob store token, server-only |
| `NEXT_PUBLIC_BLOB_BASE_URL` | Public Blob store origin |
| `BLOB_CALLBACK_ORIGIN` | Reachable deployment origin for signed callbacks |
| `UPLOAD_PROCESSOR_QUEUE_URL` | `by-camera-uploads` |
| `VOTING_SMS_QUEUE_URL` | `by-camera-sms` |
| `SUBMISSIONS_BUCKET_NAME` / `NEXT_PUBLIC_SUBMISSIONS_BUCKET_NAME` | Same value in both, e.g. `submissions` |
| `THUMBNAILS_BUCKET_NAME` / `NEXT_PUBLIC_THUMBNAILS_BUCKET_NAME` | Same value in both, e.g. `thumbnails` |
| `SPONSORS_BUCKET_NAME` / `NEXT_PUBLIC_SPONSORS_BUCKET_NAME` | Same value in both, e.g. `sponsors` |
| `MARATHON_SETTINGS_BUCKET_NAME` / `NEXT_PUBLIC_MARATHON_SETTINGS_BUCKET_NAME` | Same value in both, e.g. `settings` |
| `CONTACT_SHEETS_BUCKET_NAME` / `NEXT_PUBLIC_CONTACT_SHEETS_BUCKET_NAME` | Same value in both, e.g. `contact-sheets` |
| `ZIPS_BUCKET_NAME` / `NEXT_PUBLIC_ZIPS_BUCKET_NAME` | Same value in both, e.g. `zips` |
| `DATABASE_URL`, `DATABASE_PROVIDER` | Existing Postgres connection/provider |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Existing upload-session/realtime Redis |
| `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` | Keep existing secret; set URL to canonical auth origin |
| `NEXT_PUBLIC_BLIKKA_PRODUCTION_URL` | Root domain only, e.g. `blikka.app` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Existing OAuth credentials |
| `ENCRYPTION_KEY`, `HMAC_KEY`, `JURY_JWT_SECRET` | Preserve existing keys |
| `RESEND_API_KEY` | Existing verified email setup |
| `SMS_PROVIDER` | `twilio` (no AWS dependency) or `sns` |
| `TWILIO_ACCOUNT_SID`, `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET`, `TWILIO_MESSAGING_SERVICE_SID` | Required when using Twilio |

## Failure recovery and smoke checks

Caught queue failures retry up to five deliveries. Exhausted jobs are saved for 30 days under `vercel:failed-jobs:<messageId>` in Upstash with their payload and error before acknowledgement. Hard crashes or timeouts bypass that handler, so monitor Vercel queue metrics and invocation errors during live events.

Manually verify on the deployed project:

- Classic marathon upload (8 and 24 photos), thumbnail generation, EXIF/validation settlement, automatic contact-sheet creation, and confirmation email delivery.
- By-camera upload, thumbnail generation, validation, and voting SMS.
- Manual contact-sheet regeneration on a participant page and custom contact-sheet generation with full-resolution JPEGs (> 5 MB total).
- Browser folder download for a marathon (all classes and single class, with and without contact sheets) and resume behavior when picking the same folder again.
