import type * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";
import { clearGuestCookieIfPresent, setGuestCookie } from "./auth/Auth.ts";
import { BallotCaller } from "./auth/BallotSession.ts";
import { CurrentUser } from "./auth/CurrentUser.ts";
import { ExportCaller } from "./auth/ExportSession.ts";
import { LiveCaller } from "./auth/LiveSession.ts";
import { BallotsService } from "./ballots/service.ts";
import { ClassesService } from "./classes/service.ts";
import { CompetitionsService } from "./competitions/service.ts";
import { ContactSheetsService } from "./contactSheets/service.ts";
import { Api, type User } from "./contract.ts";
import { DivisionsService } from "./divisions/service.ts";
import { ExportsService } from "./exports/service.ts";
import { InvitationsService } from "./invitations/service.ts";
import { LiveService } from "./live/service.ts";
import { MembersService } from "./members/service.ts";
import { OrganizationsService } from "./organizations/service.ts";
import { ParticipantsService } from "./participants/service.ts";
import { RoundsService } from "./rounds/service.ts";
import { SponsorsService } from "./sponsors/service.ts";
import { SubmissionsService } from "./submissions/service.ts";
import { TopicsService } from "./topics/service.ts";
import { UploadsService } from "./uploads/service.ts";
import { ValidationsService } from "./validations/service.ts";
import { JurorsService } from "./jurors/service.ts";

const authed = <I, S, A, E, R>(service: Context.Key<I, S>, fn: (s: S, user: User) => Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const s = yield* service;
    const user = yield* CurrentUser;

    return yield* fn(s, user);
  });

const withLive = <A, E, R>(
  fn: (live: LiveService["Service"], caller: LiveCaller["Service"]) => Effect.Effect<A, E, R>,
) =>
  Effect.gen(function* () {
    const live = yield* LiveService;
    const caller = yield* LiveCaller;

    return yield* fn(live, caller);
  });

const withUploads = <A, E, R>(
  fn: (uploads: UploadsService["Service"], caller: LiveCaller["Service"]) => Effect.Effect<A, E, R>,
) =>
  Effect.gen(function* () {
    const uploads = yield* UploadsService;
    const caller = yield* LiveCaller;

    return yield* fn(uploads, caller);
  });

const withLiveContactSheets = <A, E, R>(
  fn: (sheets: ContactSheetsService["Service"], caller: LiveCaller["Service"]) => Effect.Effect<A, E, R>,
) =>
  Effect.gen(function* () {
    const sheets = yield* ContactSheetsService;
    const caller = yield* LiveCaller;

    return yield* fn(sheets, caller);
  });

const withBallot = <A, E, R>(
  fn: (ballots: BallotsService["Service"], caller: BallotCaller["Service"]) => Effect.Effect<A, E, R>,
) =>
  Effect.gen(function* () {
    const ballots = yield* BallotsService;
    const caller = yield* BallotCaller;

    return yield* fn(ballots, caller);
  });

const withExportToken = <A, E, R>(
  fn: (exportsService: ExportsService["Service"], token: string) => Effect.Effect<A, E, R>,
) =>
  Effect.gen(function* () {
    const exportsService = yield* ExportsService;
    const caller = yield* ExportCaller;

    return yield* fn(exportsService, caller.exportToken);
  });

const UsersHandlers = HttpApiBuilder.group(Api, "users", (handlers) =>
  handlers.handle("me", () => CurrentUser.useSync((user) => user)),
);

const OrganizationsHandlers = HttpApiBuilder.group(Api, "organizations", (handlers) =>
  handlers
    .handle("list", ({ query }) => authed(OrganizationsService, (s, user) => s.list(user, query)))
    .handle("create", ({ payload }) => authed(OrganizationsService, (s, user) => s.create(user, payload.name)))
    .handle("getBySlug", ({ params }) => authed(OrganizationsService, (s, user) => s.getBySlug(user, params.slug)))
    .handle("get", ({ params }) => authed(OrganizationsService, (s, user) => s.get(user, params.id)))
    .handle("update", ({ params, payload }) =>
      authed(OrganizationsService, (s, user) => s.update(user, params.id, payload.name)),
    )
    .handle("remove", ({ params }) => authed(OrganizationsService, (s, user) => s.remove(user, params.id)))
    .handle("transferOwnership", ({ params, payload }) =>
      authed(MembersService, (s, user) => s.transferOwnership(user, params.id, payload.member_id)),
    )
    .handle("prepareAvatar", ({ params, payload }) =>
      authed(OrganizationsService, (s, user) => s.prepareAvatar(user, params.id, payload)),
    )
    .handle("commitAvatar", ({ params, payload }) =>
      authed(OrganizationsService, (s, user) => s.commitAvatar(user, params.id, payload)),
    )
    .handle("removeAvatar", ({ params }) => authed(OrganizationsService, (s, user) => s.removeAvatar(user, params.id)))
    .handle("getTerms", ({ params }) => authed(OrganizationsService, (s, user) => s.getTerms(user, params.id)))
    .handle("saveTerms", ({ params, payload }) =>
      authed(OrganizationsService, (s, user) => s.saveTerms(user, params.id, payload)),
    )
    .handle("clearTerms", ({ params }) => authed(OrganizationsService, (s, user) => s.clearTerms(user, params.id))),
);

const CompetitionsHandlers = HttpApiBuilder.group(Api, "competitions", (handlers) =>
  handlers
    .handle("list", ({ query }) => authed(CompetitionsService, (s, user) => s.list(user, query)))
    .handle("create", ({ payload }) => authed(CompetitionsService, (s, user) => s.create(user, payload)))
    .handle("getBySlug", ({ params }) => authed(CompetitionsService, (s, user) => s.getBySlug(user, params.slug)))
    .handle("get", ({ params }) => authed(CompetitionsService, (s, user) => s.get(user, params.id)))
    .handle("overview", ({ params }) => authed(CompetitionsService, (s, user) => s.overview(user, params.id)))
    .handle("update", ({ params, payload }) =>
      authed(CompetitionsService, (s, user) => s.update(user, params.id, payload)),
    )
    .handle("publish", ({ params }) => authed(CompetitionsService, (s, user) => s.publish(user, params.id)))
    .handle("unpublish", ({ params }) => authed(CompetitionsService, (s, user) => s.unpublish(user, params.id)))
    .handle("remove", ({ params }) => authed(CompetitionsService, (s, user) => s.remove(user, params.id))),
);

const TopicsHandlers = HttpApiBuilder.group(Api, "topics", (handlers) =>
  handlers
    .handle("list", ({ query }) => authed(TopicsService, (s, user) => s.list(user, query)))
    .handle("get", ({ params }) => authed(TopicsService, (s, user) => s.get(user, params.id)))
    .handle("create", ({ payload }) =>
      authed(TopicsService, (s, user) => s.create(user, payload.competition_id, payload.name)),
    )
    .handle("update", ({ params, payload }) => authed(TopicsService, (s, user) => s.update(user, params.id, payload)))
    .handle("remove", ({ params }) => authed(TopicsService, (s, user) => s.remove(user, params.id))),
);

const ClassesHandlers = HttpApiBuilder.group(Api, "classes", (handlers) =>
  handlers
    .handle("list", ({ query }) => authed(ClassesService, (s, user) => s.list(user, query)))
    .handle("get", ({ params }) => authed(ClassesService, (s, user) => s.get(user, params.id)))
    .handle("create", ({ payload }) => authed(ClassesService, (s, user) => s.create(user, payload)))
    .handle("update", ({ params, payload }) => authed(ClassesService, (s, user) => s.update(user, params.id, payload)))
    .handle("remove", ({ params }) => authed(ClassesService, (s, user) => s.remove(user, params.id))),
);

const DivisionsHandlers = HttpApiBuilder.group(Api, "divisions", (handlers) =>
  handlers
    .handle("list", ({ query }) => authed(DivisionsService, (s, user) => s.list(user, query)))
    .handle("get", ({ params }) => authed(DivisionsService, (s, user) => s.get(user, params.id)))
    .handle("create", ({ payload }) => authed(DivisionsService, (s, user) => s.create(user, payload)))
    .handle("update", ({ params, payload }) =>
      authed(DivisionsService, (s, user) => s.update(user, params.id, payload)),
    )
    .handle("remove", ({ params }) => authed(DivisionsService, (s, user) => s.remove(user, params.id))),
);

const ParticipantsHandlers = HttpApiBuilder.group(Api, "participants", (handlers) =>
  handlers
    .handle("list", ({ query }) => authed(ParticipantsService, (s, user) => s.list(user, query)))
    .handle("get", ({ params }) => authed(ParticipantsService, (s, user) => s.get(user, params.id)))
    .handle("create", ({ payload }) => authed(ParticipantsService, (s, user) => s.create(user, payload)))
    .handle("update", ({ params, payload }) =>
      authed(ParticipantsService, (s, user) => s.update(user, params.id, payload)),
    )
    .handle("remove", ({ params }) => authed(ParticipantsService, (s, user) => s.remove(user, params.id)))
    .handle("resendGuestLink", ({ params }) =>
      authed(ParticipantsService, (s, user) => s.resendGuestLink(user, params.id)),
    ),
);

const SubmissionsHandlers = HttpApiBuilder.group(Api, "submissions", (handlers) =>
  handlers
    .handle("list", ({ query }) => authed(SubmissionsService, (s, user) => s.list(user, query)))
    .handle("get", ({ params }) => authed(SubmissionsService, (s, user) => s.get(user, params.id))),
);

const InvitationsHandlers = HttpApiBuilder.group(Api, "invitations", (handlers) =>
  handlers
    .handle("list", ({ query }) => authed(InvitationsService, (s, user) => s.list(user, query)))
    .handle("create", ({ payload }) =>
      authed(InvitationsService, (s, user) => s.create(user, payload.organization_id, payload.email)),
    )
    .handle("received", ({ query }) => authed(InvitationsService, (s, user) => s.received(user, query)))
    .handle("get", ({ params }) => authed(InvitationsService, (s, user) => s.get(user, params.id)))
    .handle("accept", ({ params }) => authed(InvitationsService, (s, user) => s.accept(user, params.id)))
    .handle("revoke", ({ params }) => authed(InvitationsService, (s, user) => s.revoke(user, params.id))),
);

const MembersHandlers = HttpApiBuilder.group(Api, "members", (handlers) =>
  handlers
    .handle("list", ({ query }) => authed(MembersService, (s, user) => s.list(user, query)))
    .handle("get", ({ params }) => authed(MembersService, (s, user) => s.get(user, params.id)))
    .handle("remove", ({ params }) => authed(MembersService, (s, user) => s.remove(user, params.id))),
);

const RoundsHandlers = HttpApiBuilder.group(Api, "rounds", (handlers) =>
  handlers
    .handle("list", ({ query }) => authed(RoundsService, (s, user) => s.list(user, query)))
    .handle("create", ({ payload }) => authed(RoundsService, (s, user) => s.create(user, payload)))
    .handle("createBatch", ({ payload }) => authed(RoundsService, (s, user) => s.createBatch(user, payload)))
    .handle("get", ({ params }) => authed(RoundsService, (s, user) => s.get(user, params.id)))
    .handle("update", ({ params, payload }) => authed(RoundsService, (s, user) => s.update(user, params.id, payload)))
    .handle("open", ({ params, payload }) =>
      authed(RoundsService, (s, user) => s.open(user, params.id, payload.closes_at ?? null)),
    )
    .handle("close", ({ params }) => authed(RoundsService, (s, user) => s.close(user, params.id)))
    .handle("reopen", ({ params, payload }) =>
      authed(RoundsService, (s, user) => s.reopen(user, params.id, payload.closes_at)),
    )
    .handle("setJurors", ({ params, payload }) =>
      authed(RoundsService, (s, user) => s.setJurors(user, params.id, payload.juror_ids)),
    )
    .handle("unlockJurorBallot", ({ params }) =>
      authed(RoundsService, (s, user) => s.unlockJurorBallot(user, params.id, params.juror_id)),
    )
    .handle("syncEntries", ({ params }) => authed(RoundsService, (s, user) => s.syncEntries(user, params.id)))
    .handle("removeEntry", ({ params }) =>
      authed(RoundsService, (s, user) => s.removeEntry(user, params.id, params.entry_id)),
    )
    .handle("remove", ({ params }) => authed(RoundsService, (s, user) => s.remove(user, params.id)))
    .handle("results", ({ params, query }) => authed(RoundsService, (s, user) => s.results(user, params.id, query)))
    .handle("voters", ({ params, query }) => authed(RoundsService, (s, user) => s.voters(user, params.id, query))),
);

const JurorsHandlers = HttpApiBuilder.group(Api, "jurors", (handlers) =>
  handlers
    .handle("list", ({ query }) => authed(JurorsService, (s, user) => s.list(user, query)))
    .handle("get", ({ params }) => authed(JurorsService, (s, user) => s.get(user, params.id)))
    .handle("votes", ({ params }) => authed(JurorsService, (s, user) => s.votes(user, params.id)))
    .handle("invite", ({ payload }) => authed(JurorsService, (s, user) => s.invite(user, payload)))
    .handle("update", ({ params, payload }) => authed(JurorsService, (s, user) => s.update(user, params.id, payload)))
    .handle("renewToken", ({ params }) => authed(JurorsService, (s, user) => s.renewToken(user, params.id)))
    .handle("revoke", ({ params }) => authed(JurorsService, (s, user) => s.revoke(user, params.id))),
);

const LiveHandlers = HttpApiBuilder.group(Api, "live", (handlers) =>
  handlers
    .handle("competition", ({ query }) => LiveService.use((live) => live.getPublished(query.slug)))
    .handle("reference", ({ params }) => LiveService.use((live) => live.referenceState(params.id, params.reference)))
    .handle("register", ({ payload }) =>
      withLive((live, caller) =>
        Effect.gen(function* () {
          const { participant, guest_token } = yield* live.register(caller.user, payload.competition_id, payload);

          if (guest_token) {
            yield* setGuestCookie(payload.competition_id, guest_token);
          } else {
            yield* clearGuestCookieIfPresent(payload.competition_id);
          }

          return participant;
        }),
      ),
    )
    .handle("events", ({ query }) => withLive((live, caller) => live.listEvents(caller, query)))
    .handle("list", ({ query }) =>
      withLive((live, caller) =>
        Effect.gen(function* () {
          const result = yield* live.listOwn(caller, query);

          if (query.competition_id && caller.user === null && result.items.length === 0) {
            yield* clearGuestCookieIfPresent(query.competition_id);
          }

          return result;
        }),
      ),
    )
    .handle("get", ({ params }) => withLive((live, caller) => live.requireParticipantOwner(caller, params.id)))
    .handle("update", ({ params, payload }) => withLive((live, caller) => live.update(caller, params.id, payload)))
    .handle("remove", ({ params }) =>
      withLive((live, caller) =>
        Effect.gen(function* () {
          const { competition_id } = yield* live.remove(caller, params.id);
          yield* clearGuestCookieIfPresent(competition_id);
        }),
      ),
    )
    .handle("topics", ({ query }) => withLive((live, caller) => live.listTopics(caller, query.participant_id, query)))
    .handle("submit", ({ payload }) =>
      withLive((live, caller) => live.submit(caller, payload.participant_id, payload.topic_id)),
    )
    .handle("redeemGuestLink", ({ payload }) =>
      Effect.gen(function* () {
        const live = yield* LiveService;
        const result = yield* live.redeemGuestLink(payload.token);
        yield* setGuestCookie(result.competition_id, payload.token);

        return result;
      }),
    ),
);

const UploadsHandlers = HttpApiBuilder.group(Api, "uploads", (handlers) =>
  handlers
    .handle("prepare", ({ payload }) => withUploads((uploads, caller) => uploads.prepare(caller, payload)))
    .handle("commit", ({ payload }) => withUploads((uploads, caller) => uploads.commit(caller, payload))),
);

const ValidationsHandlers = HttpApiBuilder.group(Api, "validations", (handlers) =>
  handlers
    .handle("getParticipant", ({ params }) =>
      authed(ValidationsService, (s, user) => s.getParticipant(user, params.participant_id)),
    )
    .handle("overruleFinding", ({ params, payload }) =>
      authed(ValidationsService, (s, user) => s.overruleFinding(user, params.id, payload.overruled)),
    )
    .handle("rerunCompetition", ({ params }) =>
      authed(ValidationsService, (s, user) => s.rerunCompetition(user, params.competition_id)),
    ),
);

const ContactSheetsHandlers = HttpApiBuilder.group(Api, "contactSheets", (handlers) =>
  handlers
    .handle("competitionSummary", ({ params }) =>
      authed(ContactSheetsService, (s, user) => s.getCompetitionSummary(user, params.competition_id)),
    )
    .handle("generateCompetition", ({ params, payload }) =>
      authed(ContactSheetsService, (s, user) => s.generateForCompetition(user, params.competition_id, payload)),
    )
    .handle("listParticipant", ({ params }) =>
      authed(ContactSheetsService, (s, user) => s.listForParticipant(user, params.participant_id)),
    )
    .handle("participantPreview", ({ params }) =>
      authed(ContactSheetsService, (s, user) => s.getParticipantPreview(user, params.participant_id)),
    )
    .handle("generateParticipant", ({ params }) =>
      authed(ContactSheetsService, (s, user) => s.generateForParticipant(user, params.participant_id)),
    )
    .handle("download", ({ params }) => authed(ContactSheetsService, (s, user) => s.getDownload(user, params.id))),
);

const LiveContactSheetsHandlers = HttpApiBuilder.group(Api, "liveContactSheets", (handlers) =>
  handlers
    .handle("listParticipant", ({ params }) =>
      withLiveContactSheets((s, caller) => s.listOwnForParticipant(caller, params.participant_id)),
    )
    .handle("download", ({ params }) => withLiveContactSheets((s, caller) => s.getOwnDownload(caller, params.id))),
);

const ExportsHandlers = HttpApiBuilder.group(Api, "exports", (handlers) =>
  handlers
    .handle("list", ({ params }) => authed(ExportsService, (s, user) => s.list(user, params.competition_id)))
    .handle("create", ({ params, payload }) =>
      authed(ExportsService, (s, user) => s.create(user, params.competition_id, payload)),
    )
    .handle("revoke", ({ params }) => authed(ExportsService, (s, user) => s.revoke(user, params.id))),
);

const ExportPullHandlers = HttpApiBuilder.group(Api, "exportPull", (handlers) =>
  handlers
    .handle("current", () => withExportToken((s, token) => s.current(token)))
    .handle("page", ({ params }) => withExportToken((s, token) => s.page(token, params.page))),
);

const BallotsHandlers = HttpApiBuilder.group(Api, "ballots", (handlers) =>
  handlers
    .handle("list", ({ query }) => withBallot((ballots, caller) => ballots.list(caller, query)))
    .handle("get", ({ params }) => withBallot((ballots, caller) => ballots.get(caller, params.id)))
    .handle("vote", ({ params, payload }) =>
      withBallot((ballots, caller) => ballots.vote(caller, params.id, params.entry_id, payload)),
    )
    .handle("unvote", ({ params }) =>
      withBallot((ballots, caller) => ballots.unvote(caller, params.id, params.entry_id)),
    )
    .handle("reorder", ({ params, payload }) =>
      withBallot((ballots, caller) => ballots.reorder(caller, params.id, payload.entry_ids)),
    )
    .handle("setStar", ({ params, payload }) =>
      withBallot((ballots, caller) => ballots.setStar(caller, params.id, params.entry_id, payload.stars)),
    )
    .handle("clearStar", ({ params }) =>
      withBallot((ballots, caller) => ballots.clearStar(caller, params.id, params.entry_id)),
    )
    .handle("submit", ({ params }) => withBallot((ballots, caller) => ballots.submit(caller, params.id))),
);

const SponsorsHandlers = HttpApiBuilder.group(Api, "sponsors", (handlers) =>
  handlers
    .handle("list", ({ query }) => authed(SponsorsService, (s, user) => s.list(user, query)))
    .handle("create", ({ payload }) => authed(SponsorsService, (s, user) => s.create(user, payload)))
    .handle("get", ({ params }) => authed(SponsorsService, (s, user) => s.get(user, params.id)))
    .handle("update", ({ params, payload }) => authed(SponsorsService, (s, user) => s.update(user, params.id, payload)))
    .handle("remove", ({ params }) => authed(SponsorsService, (s, user) => s.remove(user, params.id)))
    .handle("prepareLogo", ({ params, payload }) =>
      authed(SponsorsService, (s, user) => s.prepareLogo(user, params.id, payload)),
    )
    .handle("commitLogo", ({ params, payload }) =>
      authed(SponsorsService, (s, user) => s.commitLogo(user, params.id, payload)),
    )
    .handle("removeLogo", ({ params }) =>
      authed(SponsorsService, (s, user) => s.removeLogo(user, params.id, params.variant)),
    ),
);

const CompetitionSponsorsHandlers = HttpApiBuilder.group(Api, "competitionSponsors", (handlers) =>
  handlers
    .handle("list", ({ query }) => authed(SponsorsService, (s, user) => s.listForCompetition(user, query)))
    .handle("attach", ({ payload }) => authed(SponsorsService, (s, user) => s.attachToCompetition(user, payload)))
    .handle("update", ({ params, payload }) =>
      authed(SponsorsService, (s, user) => s.updateAttachment(user, params.id, payload)),
    )
    .handle("detach", ({ params }) => authed(SponsorsService, (s, user) => s.detachFromCompetition(user, params.id))),
);

export const Handlers = Layer.mergeAll(
  UsersHandlers,
  OrganizationsHandlers,
  CompetitionsHandlers,
  TopicsHandlers,
  ClassesHandlers,
  DivisionsHandlers,
  LiveHandlers,
  LiveContactSheetsHandlers,
  UploadsHandlers,
  ValidationsHandlers,
  ContactSheetsHandlers,
  ExportsHandlers,
  ExportPullHandlers,
  ParticipantsHandlers,
  SubmissionsHandlers,
  InvitationsHandlers,
  MembersHandlers,
  RoundsHandlers,
  JurorsHandlers,
  BallotsHandlers,
  SponsorsHandlers,
  CompetitionSponsorsHandlers,
);
