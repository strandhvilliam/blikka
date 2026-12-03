import type { MarathonPhotoExportParticipantRow } from '@blikka/db'

export type PhotoArchiveBucket = 'submissions' | 'thumbnails' | 'contact-sheets'

export interface PhotoArchiveFileEntry {
  bucket: PhotoArchiveBucket
  key: string
  path: string
}

export interface PhotoArchiveTextFile {
  path: string
  content: string
}

export interface MarathonPhotoArchivePlan {
  rootFolder: string
  files: PhotoArchiveFileEntry[]
  textFiles: PhotoArchiveTextFile[]
  participantCount: number
  photoCount: number
  contactSheetCount: number
}

export interface ByCameraTopicArchivePlan {
  rootFolder: string
  files: PhotoArchiveFileEntry[]
  textFiles: PhotoArchiveTextFile[]
  photoCount: number
}

function slug(value: string | null | undefined, fallback: string): string {
  const sanitized = (value ?? '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

  return sanitized || fallback
}

function compareReferences(left: string, right: string): number {
  const leftNum = Number(left)
  const rightNum = Number(right)
  if (!Number.isNaN(leftNum) && !Number.isNaN(rightNum) && leftNum !== rightNum) {
    return leftNum - rightNum
  }
  return left.localeCompare(right, undefined, { numeric: true })
}

function fileExtension(key: string, mimeType: string | null): string {
  const match = /\.[a-z0-9]+$/i.exec(key)
  if (match) return match[0].toLowerCase()

  switch (mimeType) {
    case 'image/png':
      return '.png'
    case 'image/webp':
      return '.webp'
    case 'image/heic':
      return '.heic'
    case 'image/heif':
      return '.heif'
    case 'image/tiff':
      return '.tif'
    default:
      return '.jpg'
  }
}

export function buildMarathonPhotoArchivePlan(
  participants: readonly MarathonPhotoExportParticipantRow[],
  options: {
    domain: string
    dateStamp: string
    competitionClassId?: number
    includeContactSheets?: boolean
  },
): MarathonPhotoArchivePlan {
  const includeContactSheets = options.includeContactSheets ?? true
  const filtered = participants
    .filter((participant) => {
      if (!participant.competitionClass) return false
      if (
        options.competitionClassId !== undefined &&
        participant.competitionClass.id !== options.competitionClassId
      ) {
        return false
      }
      return participant.submissions.length > 0
    })
    .toSorted((left, right) => {
      const classDiff = (left.competitionClass?.name ?? '').localeCompare(
        right.competitionClass?.name ?? '',
      )
      if (classDiff !== 0) return classDiff
      return compareReferences(left.reference, right.reference)
    })

  const classScopeLabel =
    options.competitionClassId !== undefined && filtered[0]?.competitionClass
      ? `-${slug(filtered[0].competitionClass.name, 'class')}`
      : ''
  const rootFolder = `${slug(options.domain, 'marathon')}-photos${classScopeLabel}-${options.dateStamp}`

  const files: PhotoArchiveFileEntry[] = []
  let photoCount = 0
  let contactSheetCount = 0

  for (const participant of filtered) {
    const classFolder = slug(participant.competitionClass?.name, 'class')
    const participantFolder = `${rootFolder}/${classFolder}/${participant.reference}`

    const sortedSubmissions = participant.submissions.toSorted(
      (a, b) => a.topicOrderIndex - b.topicOrderIndex,
    )

    for (const submission of sortedSubmissions) {
      const paddedOrder = String(submission.topicOrderIndex + 1).padStart(2, '0')
      const ext = fileExtension(submission.key, submission.mimeType)
      files.push({
        bucket: 'submissions',
        key: submission.key,
        path: `${participantFolder}/${participant.reference}_${paddedOrder}${ext}`,
      })
      photoCount += 1
    }

    if (includeContactSheets && participant.latestContactSheetKey) {
      files.push({
        bucket: 'contact-sheets',
        key: participant.latestContactSheetKey,
        path: `${participantFolder}/contact-sheet-${participant.reference}.jpg`,
      })
      contactSheetCount += 1
    }
  }

  const readmeLines = [
    `Marathon photo archive — ${options.domain}`,
    `Generated ${options.dateStamp}`,
    '',
    'LAYOUT',
    '  <competition-class>/<reference>/<reference>_<topic-number>.<ext>',
    ...(includeContactSheets
      ? ['  <competition-class>/<reference>/contact-sheet-<reference>.jpg (when available)']
      : []),
    '',
    'CONTENTS',
    `  Participants: ${filtered.length}`,
    `  Photos: ${photoCount}`,
    ...(includeContactSheets ? [`  Contact sheets: ${contactSheetCount}`] : []),
    '',
    'Any photo that could not be downloaded is listed in the browser when the export finishes.',
    '',
  ]

  const textFiles: PhotoArchiveTextFile[] = [
    {
      path: `${rootFolder}/README.txt`,
      content: readmeLines.join('\n'),
    },
  ]

  return {
    rootFolder,
    files,
    textFiles,
    participantCount: filtered.length,
    photoCount,
    contactSheetCount,
  }
}

export function buildByCameraTopicArchivePlan(
  topicName: string,
  submissions: ReadonlyArray<{
    id: number
    key: string
    mimeType: string | null
    participant: { reference: string }
  }>,
  options: {
    domain: string
    dateStamp: string
  },
): ByCameraTopicArchivePlan {
  const topicSlug = slug(topicName, 'active-topic')
  const rootFolder = `${slug(options.domain, 'marathon')}-${topicSlug}-${options.dateStamp}`

  const files: PhotoArchiveFileEntry[] = submissions.map((submission) => {
    const refPadded = submission.participant.reference.padStart(4, '0')
    const ext = fileExtension(submission.key, submission.mimeType)
    return {
      bucket: 'submissions',
      key: submission.key,
      path: `${rootFolder}/${refPadded}-${submission.id}${ext}`,
    }
  })

  const textFiles: PhotoArchiveTextFile[] = [
    {
      path: `${rootFolder}/README.txt`,
      content: [
        `Topic photo archive — ${options.domain}`,
        `Topic: ${topicName}`,
        `Generated ${options.dateStamp}`,
        '',
        `Photos: ${files.length}`,
        '',
      ].join('\n'),
    },
  ]

  return {
    rootFolder,
    files,
    textFiles,
    photoCount: files.length,
  }
}
