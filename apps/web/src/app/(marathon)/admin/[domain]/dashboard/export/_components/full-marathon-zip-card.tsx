'use client'

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, FolderDown, Images, Loader2, TriangleAlert } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { PrimaryButton } from '@/components/ui/primary-button'
import { Switch } from '@/components/ui/switch'
import { useDomain } from '@/lib/domain-provider'
import { useTRPC } from '@/lib/trpc/client'
import { cn } from '@/lib/utils'
import { useFolderDownload } from '../_lib/use-folder-download'
import { FolderDownloadDialog } from './folder-download-dialog'

interface FullMarathonZipCardProps {
  exportLocked?: boolean
  marathonEndDate?: Date | string | null
}

function formatMarathonEndDate(value: Date | string | null | undefined): string | null {
  if (!value) return null
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleDateString(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
}

export function FullMarathonZipCard({
  exportLocked = false,
  marathonEndDate,
}: FullMarathonZipCardProps) {
  const domain = useDomain()
  const trpc = useTRPC()
  const [includeContactSheets, setIncludeContactSheets] = useState(true)
  const folderDownload = useFolderDownload()

  const previewQuery = useQuery({
    ...trpc.zipFiles.getExportPreview.queryOptions({ domain }),
    staleTime: 30_000,
  })

  const preview = previewQuery.data ?? null
  const isRunning = folderDownload.state.status !== 'idle'
  const formattedEndDate = formatMarathonEndDate(marathonEndDate)

  const startDownload = (options?: { classId?: number; label?: string }) => {
    const params = new URLSearchParams()
    if (options?.classId !== undefined) {
      params.set('classId', String(options.classId))
    }
    params.set('includeContactSheets', includeContactSheets ? 'true' : 'false')
    const manifestUrl = `/api/${domain}/export/marathon_photos_manifest?${params.toString()}`
    void folderDownload.start({
      manifestUrl,
      label: options?.label ?? 'all competition classes',
      pickerId: 'marathon-photo-archive',
    })
  }

  return (
    <div
      className={cn(
        'group relative rounded-xl border bg-white transition-shadow duration-200',
        exportLocked
          ? 'border-border/60'
          : 'border-border hover:border-border/80 hover:shadow-[0_2px_8px_-2px_rgba(0,0,0,0.04)]',
      )}
    >
      <div className="flex items-start gap-4 p-5">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-muted/80 text-muted-foreground/60">
          <Images className="h-[18px] w-[18px]" strokeWidth={1.8} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="text-[15px] font-semibold tracking-tight text-foreground">
                Participant photo folders
              </h3>
              <p className="text-[13px] text-muted-foreground leading-relaxed mt-0.5">
                Download every completed participant&apos;s uploaded photos straight to a folder on
                your computer, organized by competition class and participant reference.
              </p>
            </div>
            <span className="inline-flex shrink-0 items-center rounded-full border border-border bg-muted/50 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
              FOLDER
            </span>
          </div>
        </div>
      </div>

      <div className="mx-5 mb-5 space-y-4 pt-4 border-t border-border/50">
        {exportLocked && (
          <div className="rounded-lg border border-red-200/80 bg-red-50/40 px-3 py-2.5 text-sm text-red-900">
            Photo exports are available after the marathon ends
            {formattedEndDate ? ` on ${formattedEndDate}` : ''}.
          </div>
        )}

        {previewQuery.isLoading && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
            <Loader2 className="h-4 w-4 animate-spin text-brand-primary" />
            <span>Loading participant counts…</span>
          </div>
        )}

        {!previewQuery.isLoading && (
          <div className="space-y-4">
            {preview && preview.completedParticipants > 0 ? (
              <>
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    <span>
                      {preview.completedParticipants.toLocaleString()} completed participant
                      {preview.completedParticipants === 1 ? '' : 's'} · {preview.classes.length}{' '}
                      {preview.classes.length === 1 ? 'class' : 'classes'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch
                      id="include-contact-sheets"
                      checked={includeContactSheets}
                      onCheckedChange={setIncludeContactSheets}
                      disabled={exportLocked || isRunning}
                    />
                    <Label
                      htmlFor="include-contact-sheets"
                      className="text-xs text-muted-foreground cursor-pointer"
                    >
                      Include contact sheets
                    </Label>
                  </div>
                </div>

                {preview.classes.length > 1 && (
                  <ul className="divide-y divide-border/60 rounded-lg border border-border/60 overflow-hidden">
                    {preview.classes.map((cls) => (
                      <li
                        key={cls.competitionClassId}
                        className="flex items-center justify-between gap-3 px-3 py-2.5 bg-muted/20"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-foreground">
                            {cls.competitionClassName}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {cls.participantCount.toLocaleString()}{' '}
                            {cls.participantCount === 1 ? 'participant' : 'participants'}
                          </p>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 shrink-0 text-xs"
                          disabled={exportLocked || isRunning}
                          onClick={() =>
                            startDownload({
                              classId: cls.competitionClassId,
                              label: cls.competitionClassName,
                            })
                          }
                        >
                          <FolderDown className="h-3.5 w-3.5" />
                          Save class
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            ) : (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <TriangleAlert className="h-4 w-4 text-amber-500" />
                <span>No participants have finished uploading yet.</span>
              </div>
            )}

            <div className="flex items-center justify-between gap-3">
              <p className="text-[11px] text-muted-foreground/70">
                Needs Chrome or Edge. Keep the tab open while it saves. Picking the same folder
                again skips files already downloaded.
              </p>
              <PrimaryButton
                onClick={() => startDownload()}
                disabled={
                  exportLocked || isRunning || !preview || preview.completedParticipants === 0
                }
                className="shrink-0 h-8 px-3 text-xs"
              >
                {isRunning ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Saving…
                  </>
                ) : (
                  <>
                    <FolderDown className="h-3.5 w-3.5" />
                    Save all to folder
                  </>
                )}
              </PrimaryButton>
            </div>
          </div>
        )}
      </div>

      <FolderDownloadDialog
        state={folderDownload.state}
        onCancel={folderDownload.cancel}
        onClose={folderDownload.reset}
      />
    </div>
  )
}
