'use client'

import { FolderDown, Images, Loader2 } from 'lucide-react'

import { useDomain } from '@/lib/domain-provider'
import { cn } from '@/lib/utils'
import { PrimaryButton } from '@/components/ui/primary-button'
import { useFolderDownload } from '../_lib/use-folder-download'
import { FolderDownloadDialog } from './folder-download-dialog'

interface TopicImagesZipCardProps {
  disabled?: boolean
  topicName: string | null
}

export function TopicImagesZipCard({ disabled = false, topicName }: TopicImagesZipCardProps) {
  const domain = useDomain()
  const folderDownload = useFolderDownload()
  const isRunning = folderDownload.state.status !== 'idle'

  const handleDownload = () => {
    void folderDownload.start({
      manifestUrl: `/api/${domain}/export/by_camera_topic_images_manifest`,
      label: topicName ?? 'the active topic',
      pickerId: 'by-camera-topic-images',
    })
  }

  return (
    <div
      className={cn(
        'group relative rounded-xl border bg-white transition-shadow duration-200',
        disabled
          ? 'border-border/60 opacity-60 cursor-not-allowed'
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
              <h3 className="text-[15px] font-semibold tracking-tight text-foreground/70">
                Topic Images Folder
              </h3>
              <p className="text-[13px] text-muted-foreground leading-relaxed mt-0.5">
                Save all original images uploaded for the active topic directly into a folder on
                your computer.
              </p>
            </div>
            <span className="inline-flex shrink-0 items-center rounded-full border border-border bg-muted/50 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
              FOLDER
            </span>
          </div>
        </div>
      </div>

      <div className="mx-5 mb-5 pt-4 border-t border-border/50">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[11px] text-muted-foreground/70">
            Needs Chrome or Edge. Keep the tab open while it saves.
          </p>
          <PrimaryButton
            onClick={handleDownload}
            disabled={isRunning || disabled}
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
                Save to folder
              </>
            )}
          </PrimaryButton>
        </div>
      </div>

      <FolderDownloadDialog
        state={folderDownload.state}
        onCancel={folderDownload.cancel}
        onClose={folderDownload.reset}
      />
    </div>
  )
}
