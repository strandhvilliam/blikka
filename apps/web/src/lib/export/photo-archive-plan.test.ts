import { describe, expect, it } from 'vitest'
import type { MarathonPhotoExportParticipantRow } from '@blikka/db'
import {
  buildByCameraTopicArchivePlan,
  buildMarathonPhotoArchivePlan,
} from './photo-archive-plan'

const sampleParticipants: MarathonPhotoExportParticipantRow[] = [
  {
    reference: '12',
    firstname: 'Grace',
    lastname: 'Hopper',
    competitionClass: { id: 2, name: '24 Hour' },
    submissions: [
      { key: 'demo/12/02/p2.jpg', mimeType: 'image/jpeg', topicOrderIndex: 1, topicName: 'Two' },
      { key: 'demo/12/01/p1.png', mimeType: 'image/png', topicOrderIndex: 0, topicName: 'One' },
    ],
    latestContactSheetKey: 'demo/12/contact_sheet_12.jpg',
  },
  {
    reference: '2',
    firstname: 'Ada',
    lastname: 'Lovelace',
    competitionClass: { id: 2, name: '24 Hour' },
    submissions: [
      { key: 'demo/2/01/p1.jpg', mimeType: 'image/jpeg', topicOrderIndex: 0, topicName: 'One' },
    ],
    latestContactSheetKey: null,
  },
  {
    reference: '5',
    firstname: 'Alan',
    lastname: 'Turing',
    competitionClass: { id: 1, name: '8 Hour' },
    submissions: [
      { key: 'demo/5/01/p1.webp', mimeType: 'image/webp', topicOrderIndex: 0, topicName: 'One' },
    ],
    latestContactSheetKey: 'demo/5/contact_sheet_5.jpg',
  },
]

describe('buildMarathonPhotoArchivePlan', () => {
  it('groups photos by competition class, sorts participants numerically, and includes contact sheets', () => {
    const plan = buildMarathonPhotoArchivePlan(sampleParticipants, {
      domain: 'demo',
      dateStamp: '2026-06-15',
    })

    expect(plan.rootFolder).toBe('demo-photos-2026-06-15')
    expect(plan.participantCount).toBe(3)
    expect(plan.photoCount).toBe(4)
    expect(plan.contactSheetCount).toBe(2)
    expect(plan.files.map((f) => f.path)).toEqual([
      'demo-photos-2026-06-15/24-hour/2/2_01.jpg',
      'demo-photos-2026-06-15/24-hour/12/12_01.png',
      'demo-photos-2026-06-15/24-hour/12/12_02.jpg',
      'demo-photos-2026-06-15/24-hour/12/contact-sheet-12.jpg',
      'demo-photos-2026-06-15/8-hour/5/5_01.webp',
      'demo-photos-2026-06-15/8-hour/5/contact-sheet-5.jpg',
    ])
    expect(plan.textFiles.map((t) => t.path)).toEqual(['demo-photos-2026-06-15/README.txt'])
  })

  it('filters by competitionClassId and respects includeContactSheets=false', () => {
    const plan = buildMarathonPhotoArchivePlan(sampleParticipants, {
      domain: 'demo',
      dateStamp: '2026-06-15',
      competitionClassId: 1,
      includeContactSheets: false,
    })

    expect(plan.rootFolder).toBe('demo-photos-8-hour-2026-06-15')
    expect(plan.participantCount).toBe(1)
    expect(plan.photoCount).toBe(1)
    expect(plan.contactSheetCount).toBe(0)
    expect(plan.files).toEqual([
      {
        bucket: 'submissions',
        key: 'demo/5/01/p1.webp',
        path: 'demo-photos-8-hour-2026-06-15/8-hour/5/5_01.webp',
      },
    ])
  })
})

describe('buildByCameraTopicArchivePlan', () => {
  it('lays out active topic photos in a flat folder', () => {
    const plan = buildByCameraTopicArchivePlan(
      'Golden Hour',
      [
        {
          id: 99,
          key: 'demo/42/01/photo.jpg',
          mimeType: 'image/jpeg',
          participant: { reference: '42' },
        },
      ],
      { domain: 'demo', dateStamp: '2026-06-15' },
    )

    expect(plan.rootFolder).toBe('demo-golden-hour-2026-06-15')
    expect(plan.photoCount).toBe(1)
    expect(plan.files).toEqual([
      {
        bucket: 'submissions',
        key: 'demo/42/01/photo.jpg',
        path: 'demo-golden-hour-2026-06-15/0042-99.jpg',
      },
    ])
  })
})
