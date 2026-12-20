import { expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import * as Layer from "effect/Layer";
import { CompetitionsService } from "../competitions/service.ts";
import * as model from "../db/model.ts";
import { createOrganization, createUser, rolledBack, runner } from "../db/testDb.ts";
import { LiveService } from "../live/service.ts";
import { ImageTransformer } from "../media/ImageTransformer.ts";
import { MediaService } from "../media/service.ts";
import { ParticipantsService } from "../participants/service.ts";
import { Storage } from "../storage/Storage.ts";
import { TopicsService } from "../topics/service.ts";
import { SubmissionsService } from "./service.ts";

const liveLayer = LiveService.layer.pipe(Layer.provide(ParticipantsService.layer));
const storageLayer = Storage.memory();

const mediaLayer = MediaService.layer({
  secret: "test-media-signing-secret-at-least-32-chars",
  baseUrl: "https://api.blikka.test",
}).pipe(Layer.provide(Layer.mergeAll(storageLayer, ImageTransformer.passthrough)));

const submissionsLayer = SubmissionsService.layer.pipe(Layer.provide(Layer.mergeAll(storageLayer, mediaLayer)));

test("submissions list filters by competition_id, topic_id, and participant_id within caller scope", () =>
  rolledBack(async (tx) => {
    const owner = await createUser(tx, "Owner");
    const stranger = await createUser(tx, "Stranger");
    const organizationId = await createOrganization(tx, owner);

    const competitions = runner(tx, CompetitionsService, CompetitionsService.layer);
    const topics = runner(tx, TopicsService, TopicsService.layer);
    const live = runner(tx, LiveService, liveLayer);
    const submissions = runner(tx, SubmissionsService, submissionsLayer);

    const open = new Date(Date.now() - 1000);

    const compA = await competitions.run((c) =>
      c.create(owner, { organization_id: organizationId, name: "Event A", time_zone: "UTC" }),
    );

    const topicA1 = await topics.run((t) => t.create(owner, compA.id, "Topic A1"));
    const topicA2 = await topics.run((t) => t.create(owner, compA.id, "Topic A2"));
    await competitions.run((c) => c.publish(owner, compA.id));
    await competitions.run((c) => c.update(owner, compA.id, { opens_at: open }));

    const compB = await competitions.run((c) =>
      c.create(owner, { organization_id: organizationId, name: "Event B", time_zone: "UTC" }),
    );

    const topicB1 = await topics.run((t) => t.create(owner, compB.id, "Topic B1"));
    await competitions.run((c) => c.publish(owner, compB.id));
    await competitions.run((c) => c.update(owner, compB.id, { opens_at: open }));

    const ada = await live.run((l) =>
      l.register(null, compA.id, { first_name: "Ada", last_name: "Lovelace", email: "ada@example.com" }),
    );

    const grace = await live.run((l) =>
      l.register(null, compA.id, { first_name: "Grace", last_name: "Hopper", email: "grace@example.com" }),
    );

    const linus = await live.run((l) =>
      l.register(null, compB.id, { first_name: "Linus", last_name: "Torvalds", email: "linus@example.com" }),
    );

    const subAdaA1 = await live.run((l) =>
      l.submit({ user: null, guestTokens: [ada.guest_token!] }, ada.participant.id, topicA1.id),
    );

    const subAdaA2 = await live.run((l) =>
      l.submit({ user: null, guestTokens: [ada.guest_token!] }, ada.participant.id, topicA2.id),
    );

    const subGraceA1 = await live.run((l) =>
      l.submit({ user: null, guestTokens: [grace.guest_token!] }, grace.participant.id, topicA1.id),
    );

    const subLinusB1 = await live.run((l) =>
      l.submit({ user: null, guestTokens: [linus.guest_token!] }, linus.participant.id, topicB1.id),
    );

    const ids = (page: { readonly items: ReadonlyArray<{ id: string }> }) =>
      page.items.map((item) => item.id).toSorted();

    expect(ids(await submissions.run((s) => s.list(owner)))).toEqual(
      [subAdaA1.id, subAdaA2.id, subGraceA1.id, subLinusB1.id].toSorted(),
    );
    expect(ids(await submissions.run((s) => s.list(owner, { competition_id: compA.id })))).toEqual(
      [subAdaA1.id, subAdaA2.id, subGraceA1.id].toSorted(),
    );
    expect(ids(await submissions.run((s) => s.list(owner, { competition_id: compB.id })))).toEqual([subLinusB1.id]);
    expect(ids(await submissions.run((s) => s.list(owner, { topic_id: topicA1.id })))).toEqual(
      [subAdaA1.id, subGraceA1.id].toSorted(),
    );
    expect(
      ids(
        await submissions.run((s) => s.list(owner, { competition_id: compA.id, participant_id: ada.participant.id })),
      ),
    ).toEqual([subAdaA1.id, subAdaA2.id].toSorted());
    expect(
      ids(await submissions.run((s) => s.list(owner, { participant_id: ada.participant.id, topic_id: topicA2.id }))),
    ).toEqual([subAdaA2.id]);
    expect((await submissions.run((s) => s.list(stranger, { competition_id: compA.id }))).items).toEqual([]);
    expect((await submissions.run((s) => s.list(stranger, { topic_id: topicA1.id }))).items).toEqual([]);
    expect(await submissions.run((s) => s.get(owner, subAdaA1.id))).toMatchObject({
      id: subAdaA1.id,
      participant_id: ada.participant.id,
      topic_id: topicA1.id,
    });
    expect(await submissions.fails((s) => s.get(stranger, subAdaA1.id))).toBe("SubmissionNotFound");

    const objectKey = `photos/${compA.id}/${ada.participant.id}/real-photo.jpg`;

    const [insertedPhoto] = await tx
      .insert(model.photos)
      .values({
        participantId: ada.participant.id,
        objectKey,
        contentType: "image/jpeg",
        byteSize: 123_456,
        etag: "etag-1",
      })
      .returning();

    await tx.update(model.submissions).set({ photoId: insertedPhoto!.id }).where(eq(model.submissions.id, subAdaA1.id));

    const fetched = await submissions.run((s) => s.get(owner, subAdaA1.id));

    expect(fetched.photo?.id).toBe(insertedPhoto!.id);
    expect(fetched.photo?.url).toContain(encodeURIComponent("real-photo.jpg"));
    expect(fetched.photo?.thumb_url).toContain("/media/thumb/photos/");
    expect(fetched.photo?.view_url).toContain("/media/view/photos/");

    const listed = await submissions.run((s) =>
      s.list(owner, { participant_id: ada.participant.id, topic_id: topicA1.id }),
    );

    expect(listed.items[0]?.photo?.url).toBe(fetched.photo?.url);
    expect(listed.items[0]?.photo?.thumb_url).toBe(fetched.photo?.thumb_url);
    expect(listed.items[0]?.photo?.view_url).toBe(fetched.photo?.view_url);
  }));
