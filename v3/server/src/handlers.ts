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
import { Api } from "./contract.ts";
import { DivisionsService } from "./divisions/service.ts";
import { ExportsService } from "./exports/service.ts";
import { InvitationsService } from "./invitations/service.ts";
import { JurorsService } from "./jurors/service.ts";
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

const UsersHandlers = HttpApiBuilder.group(Api, "users", (handlers) =>
  handlers.handle("me", () => CurrentUser.useSync((user) => user)),
);

const OrganizationsHandlers = HttpApiBuilder.group(
  Api,
  "organizations",
  Effect.fn(function* (handlers) {
    const organizations = yield* OrganizationsService;
    const members = yield* MembersService;

    return handlers
      .handle("list", ({ query }) => CurrentUser.use((user) => organizations.list(user, query)))
      .handle("create", ({ payload }) => CurrentUser.use((user) => organizations.create(user, payload.name)))
      .handle("getBySlug", ({ params }) => CurrentUser.use((user) => organizations.getBySlug(user, params.slug)))
      .handle("get", ({ params }) => CurrentUser.use((user) => organizations.get(user, params.id)))
      .handle("update", ({ params, payload }) =>
        CurrentUser.use((user) => organizations.update(user, params.id, payload.name)),
      )
      .handle("remove", ({ params }) => CurrentUser.use((user) => organizations.remove(user, params.id)))
      .handle("transferOwnership", ({ params, payload }) =>
        CurrentUser.use((user) => members.transferOwnership(user, params.id, payload.member_id)),
      )
      .handle("prepareAvatar", ({ params, payload }) =>
        CurrentUser.use((user) => organizations.prepareAvatar(user, params.id, payload)),
      )
      .handle("commitAvatar", ({ params, payload }) =>
        CurrentUser.use((user) => organizations.commitAvatar(user, params.id, payload)),
      )
      .handle("removeAvatar", ({ params }) => CurrentUser.use((user) => organizations.removeAvatar(user, params.id)))
      .handle("getTerms", ({ params }) => CurrentUser.use((user) => organizations.getTerms(user, params.id)))
      .handle("saveTerms", ({ params, payload }) =>
        CurrentUser.use((user) => organizations.saveTerms(user, params.id, payload)),
      )
      .handle("clearTerms", ({ params }) => CurrentUser.use((user) => organizations.clearTerms(user, params.id)));
  }),
);

const CompetitionsHandlers = HttpApiBuilder.group(
  Api,
  "competitions",
  Effect.fn(function* (handlers) {
    const competitions = yield* CompetitionsService;

    return handlers
      .handle("list", ({ query }) => CurrentUser.use((user) => competitions.list(user, query)))
      .handle("create", ({ payload }) => CurrentUser.use((user) => competitions.create(user, payload)))
      .handle("getBySlug", ({ params }) => CurrentUser.use((user) => competitions.getBySlug(user, params.slug)))
      .handle("get", ({ params }) => CurrentUser.use((user) => competitions.get(user, params.id)))
      .handle("overview", ({ params }) => CurrentUser.use((user) => competitions.overview(user, params.id)))
      .handle("update", ({ params, payload }) =>
        CurrentUser.use((user) => competitions.update(user, params.id, payload)),
      )
      .handle("publish", ({ params }) => CurrentUser.use((user) => competitions.publish(user, params.id)))
      .handle("unpublish", ({ params }) => CurrentUser.use((user) => competitions.unpublish(user, params.id)))
      .handle("remove", ({ params }) => CurrentUser.use((user) => competitions.remove(user, params.id)));
  }),
);

const TopicsHandlers = HttpApiBuilder.group(
  Api,
  "topics",
  Effect.fn(function* (handlers) {
    const topics = yield* TopicsService;

    return handlers
      .handle("list", ({ query }) => CurrentUser.use((user) => topics.list(user, query)))
      .handle("get", ({ params }) => CurrentUser.use((user) => topics.get(user, params.id)))
      .handle("create", ({ payload }) =>
        CurrentUser.use((user) => topics.create(user, payload.competition_id, payload.name)),
      )
      .handle("update", ({ params, payload }) => CurrentUser.use((user) => topics.update(user, params.id, payload)))
      .handle("remove", ({ params }) => CurrentUser.use((user) => topics.remove(user, params.id)));
  }),
);

const ClassesHandlers = HttpApiBuilder.group(
  Api,
  "classes",
  Effect.fn(function* (handlers) {
    const classes = yield* ClassesService;

    return handlers
      .handle("list", ({ query }) => CurrentUser.use((user) => classes.list(user, query)))
      .handle("get", ({ params }) => CurrentUser.use((user) => classes.get(user, params.id)))
      .handle("create", ({ payload }) => CurrentUser.use((user) => classes.create(user, payload)))
      .handle("update", ({ params, payload }) => CurrentUser.use((user) => classes.update(user, params.id, payload)))
      .handle("remove", ({ params }) => CurrentUser.use((user) => classes.remove(user, params.id)));
  }),
);

const DivisionsHandlers = HttpApiBuilder.group(
  Api,
  "divisions",
  Effect.fn(function* (handlers) {
    const divisions = yield* DivisionsService;

    return handlers
      .handle("list", ({ query }) => CurrentUser.use((user) => divisions.list(user, query)))
      .handle("get", ({ params }) => CurrentUser.use((user) => divisions.get(user, params.id)))
      .handle("create", ({ payload }) => CurrentUser.use((user) => divisions.create(user, payload)))
      .handle("update", ({ params, payload }) => CurrentUser.use((user) => divisions.update(user, params.id, payload)))
      .handle("remove", ({ params }) => CurrentUser.use((user) => divisions.remove(user, params.id)));
  }),
);

const ParticipantsHandlers = HttpApiBuilder.group(
  Api,
  "participants",
  Effect.fn(function* (handlers) {
    const participants = yield* ParticipantsService;

    return handlers
      .handle("list", ({ query }) => CurrentUser.use((user) => participants.list(user, query)))
      .handle("get", ({ params }) => CurrentUser.use((user) => participants.get(user, params.id)))
      .handle("create", ({ payload }) => CurrentUser.use((user) => participants.create(user, payload)))
      .handle("update", ({ params, payload }) =>
        CurrentUser.use((user) => participants.update(user, params.id, payload)),
      )
      .handle("remove", ({ params }) => CurrentUser.use((user) => participants.remove(user, params.id)))
      .handle("resendGuestLink", ({ params }) =>
        CurrentUser.use((user) => participants.resendGuestLink(user, params.id)),
      );
  }),
);

const SubmissionsHandlers = HttpApiBuilder.group(
  Api,
  "submissions",
  Effect.fn(function* (handlers) {
    const submissions = yield* SubmissionsService;

    return handlers
      .handle("list", ({ query }) => CurrentUser.use((user) => submissions.list(user, query)))
      .handle("get", ({ params }) => CurrentUser.use((user) => submissions.get(user, params.id)));
  }),
);

const InvitationsHandlers = HttpApiBuilder.group(
  Api,
  "invitations",
  Effect.fn(function* (handlers) {
    const invitations = yield* InvitationsService;

    return handlers
      .handle("list", ({ query }) => CurrentUser.use((user) => invitations.list(user, query)))
      .handle("create", ({ payload }) =>
        CurrentUser.use((user) => invitations.create(user, payload.organization_id, payload.email)),
      )
      .handle("received", ({ query }) => CurrentUser.use((user) => invitations.received(user, query)))
      .handle("get", ({ params }) => CurrentUser.use((user) => invitations.get(user, params.id)))
      .handle("accept", ({ params }) => CurrentUser.use((user) => invitations.accept(user, params.id)))
      .handle("revoke", ({ params }) => CurrentUser.use((user) => invitations.revoke(user, params.id)));
  }),
);

const MembersHandlers = HttpApiBuilder.group(
  Api,
  "members",
  Effect.fn(function* (handlers) {
    const members = yield* MembersService;

    return handlers
      .handle("list", ({ query }) => CurrentUser.use((user) => members.list(user, query)))
      .handle("get", ({ params }) => CurrentUser.use((user) => members.get(user, params.id)))
      .handle("remove", ({ params }) => CurrentUser.use((user) => members.remove(user, params.id)));
  }),
);

const RoundsHandlers = HttpApiBuilder.group(
  Api,
  "rounds",
  Effect.fn(function* (handlers) {
    const rounds = yield* RoundsService;

    return handlers
      .handle("list", ({ query }) => CurrentUser.use((user) => rounds.list(user, query)))
      .handle("create", ({ payload }) => CurrentUser.use((user) => rounds.create(user, payload)))
      .handle("createBatch", ({ payload }) => CurrentUser.use((user) => rounds.createBatch(user, payload)))
      .handle("get", ({ params }) => CurrentUser.use((user) => rounds.get(user, params.id)))
      .handle("update", ({ params, payload }) => CurrentUser.use((user) => rounds.update(user, params.id, payload)))
      .handle("open", ({ params, payload }) =>
        CurrentUser.use((user) => rounds.open(user, params.id, payload.closes_at ?? null)),
      )
      .handle("close", ({ params }) => CurrentUser.use((user) => rounds.close(user, params.id)))
      .handle("reopen", ({ params, payload }) =>
        CurrentUser.use((user) => rounds.reopen(user, params.id, payload.closes_at)),
      )
      .handle("setJurors", ({ params, payload }) =>
        CurrentUser.use((user) => rounds.setJurors(user, params.id, payload.juror_ids)),
      )
      .handle("unlockJurorBallot", ({ params }) =>
        CurrentUser.use((user) => rounds.unlockJurorBallot(user, params.id, params.juror_id)),
      )
      .handle("syncEntries", ({ params }) => CurrentUser.use((user) => rounds.syncEntries(user, params.id)))
      .handle("removeEntry", ({ params }) =>
        CurrentUser.use((user) => rounds.removeEntry(user, params.id, params.entry_id)),
      )
      .handle("remove", ({ params }) => CurrentUser.use((user) => rounds.remove(user, params.id)))
      .handle("results", ({ params, query }) => CurrentUser.use((user) => rounds.results(user, params.id, query)))
      .handle("voters", ({ params, query }) => CurrentUser.use((user) => rounds.voters(user, params.id, query)));
  }),
);

const JurorsHandlers = HttpApiBuilder.group(
  Api,
  "jurors",
  Effect.fn(function* (handlers) {
    const jurors = yield* JurorsService;

    return handlers
      .handle("list", ({ query }) => CurrentUser.use((user) => jurors.list(user, query)))
      .handle("get", ({ params }) => CurrentUser.use((user) => jurors.get(user, params.id)))
      .handle("votes", ({ params }) => CurrentUser.use((user) => jurors.votes(user, params.id)))
      .handle("invite", ({ payload }) => CurrentUser.use((user) => jurors.invite(user, payload)))
      .handle("update", ({ params, payload }) => CurrentUser.use((user) => jurors.update(user, params.id, payload)))
      .handle("renewToken", ({ params }) => CurrentUser.use((user) => jurors.renewToken(user, params.id)))
      .handle("revoke", ({ params }) => CurrentUser.use((user) => jurors.revoke(user, params.id)));
  }),
);

const LiveHandlers = HttpApiBuilder.group(
  Api,
  "live",
  Effect.fn(function* (handlers) {
    const live = yield* LiveService;

    return handlers
      .handle("competition", ({ query }) => live.getPublished(query.slug))
      .handle("reference", ({ params }) => live.referenceState(params.id, params.reference))
      .handle(
        "register",
        Effect.fn(function* ({ payload }) {
          const caller = yield* LiveCaller;
          const { participant, guest_token } = yield* live.register(caller.user, payload.competition_id, payload);

          if (guest_token) {
            yield* setGuestCookie(payload.competition_id, guest_token);
          } else {
            yield* clearGuestCookieIfPresent(payload.competition_id);
          }

          return participant;
        }),
      )
      .handle("events", ({ query }) => LiveCaller.use((caller) => live.listEvents(caller, query)))
      .handle(
        "list",
        Effect.fn(function* ({ query }) {
          const caller = yield* LiveCaller;
          const result = yield* live.listOwn(caller, query);

          if (query.competition_id && caller.user === null && result.items.length === 0) {
            yield* clearGuestCookieIfPresent(query.competition_id);
          }

          return result;
        }),
      )
      .handle("get", ({ params }) => LiveCaller.use((caller) => live.requireParticipantOwner(caller, params.id)))
      .handle("update", ({ params, payload }) => LiveCaller.use((caller) => live.update(caller, params.id, payload)))
      .handle(
        "remove",
        Effect.fn(function* ({ params }) {
          const caller = yield* LiveCaller;
          const { competition_id } = yield* live.remove(caller, params.id);

          yield* clearGuestCookieIfPresent(competition_id);
        }),
      )
      .handle("topics", ({ query }) => LiveCaller.use((caller) => live.listTopics(caller, query.participant_id, query)))
      .handle("submit", ({ payload }) =>
        LiveCaller.use((caller) => live.submit(caller, payload.participant_id, payload.topic_id)),
      )
      .handle(
        "redeemGuestLink",
        Effect.fn(function* ({ payload }) {
          const result = yield* live.redeemGuestLink(payload.token);

          yield* setGuestCookie(result.competition_id, payload.token);

          return result;
        }),
      );
  }),
);

const UploadsHandlers = HttpApiBuilder.group(
  Api,
  "uploads",
  Effect.fn(function* (handlers) {
    const uploads = yield* UploadsService;

    return handlers
      .handle("prepare", ({ payload }) => LiveCaller.use((caller) => uploads.prepare(caller, payload)))
      .handle("commit", ({ payload }) => LiveCaller.use((caller) => uploads.commit(caller, payload)));
  }),
);

const ValidationsHandlers = HttpApiBuilder.group(
  Api,
  "validations",
  Effect.fn(function* (handlers) {
    const validations = yield* ValidationsService;

    return handlers
      .handle("getParticipant", ({ params }) =>
        CurrentUser.use((user) => validations.getParticipant(user, params.participant_id)),
      )
      .handle("overruleFinding", ({ params, payload }) =>
        CurrentUser.use((user) => validations.overruleFinding(user, params.id, payload.overruled)),
      )
      .handle("rerunCompetition", ({ params }) =>
        CurrentUser.use((user) => validations.rerunCompetition(user, params.competition_id)),
      );
  }),
);

const ContactSheetsHandlers = HttpApiBuilder.group(
  Api,
  "contactSheets",
  Effect.fn(function* (handlers) {
    const sheets = yield* ContactSheetsService;

    return handlers
      .handle("competitionSummary", ({ params }) =>
        CurrentUser.use((user) => sheets.getCompetitionSummary(user, params.competition_id)),
      )
      .handle("generateCompetition", ({ params, payload }) =>
        CurrentUser.use((user) => sheets.generateForCompetition(user, params.competition_id, payload)),
      )
      .handle("listParticipant", ({ params }) =>
        CurrentUser.use((user) => sheets.listForParticipant(user, params.participant_id)),
      )
      .handle("participantPreview", ({ params }) =>
        CurrentUser.use((user) => sheets.getParticipantPreview(user, params.participant_id)),
      )
      .handle("generateParticipant", ({ params }) =>
        CurrentUser.use((user) => sheets.generateForParticipant(user, params.participant_id)),
      )
      .handle("download", ({ params }) => CurrentUser.use((user) => sheets.getDownload(user, params.id)));
  }),
);

const LiveContactSheetsHandlers = HttpApiBuilder.group(
  Api,
  "liveContactSheets",
  Effect.fn(function* (handlers) {
    const sheets = yield* ContactSheetsService;

    return handlers
      .handle("listParticipant", ({ params }) =>
        LiveCaller.use((caller) => sheets.listOwnForParticipant(caller, params.participant_id)),
      )
      .handle("download", ({ params }) => LiveCaller.use((caller) => sheets.getOwnDownload(caller, params.id)));
  }),
);

const ExportsHandlers = HttpApiBuilder.group(
  Api,
  "exports",
  Effect.fn(function* (handlers) {
    const exports = yield* ExportsService;

    return handlers
      .handle("list", ({ params }) => CurrentUser.use((user) => exports.list(user, params.competition_id)))
      .handle("create", ({ params, payload }) =>
        CurrentUser.use((user) => exports.create(user, params.competition_id, payload)),
      )
      .handle("revoke", ({ params }) => CurrentUser.use((user) => exports.revoke(user, params.id)));
  }),
);

const ExportPullHandlers = HttpApiBuilder.group(
  Api,
  "exportPull",
  Effect.fn(function* (handlers) {
    const exports = yield* ExportsService;

    return handlers
      .handle("current", () => ExportCaller.use((caller) => exports.current(caller.exportToken)))
      .handle("page", ({ params }) => ExportCaller.use((caller) => exports.page(caller.exportToken, params.page)));
  }),
);

const BallotsHandlers = HttpApiBuilder.group(
  Api,
  "ballots",
  Effect.fn(function* (handlers) {
    const ballots = yield* BallotsService;

    return handlers
      .handle("list", ({ query }) => BallotCaller.use((caller) => ballots.list(caller, query)))
      .handle("get", ({ params }) => BallotCaller.use((caller) => ballots.get(caller, params.id)))
      .handle("vote", ({ params, payload }) =>
        BallotCaller.use((caller) => ballots.vote(caller, params.id, params.entry_id, payload)),
      )
      .handle("unvote", ({ params }) =>
        BallotCaller.use((caller) => ballots.unvote(caller, params.id, params.entry_id)),
      )
      .handle("reorder", ({ params, payload }) =>
        BallotCaller.use((caller) => ballots.reorder(caller, params.id, payload.entry_ids)),
      )
      .handle("setStar", ({ params, payload }) =>
        BallotCaller.use((caller) => ballots.setStar(caller, params.id, params.entry_id, payload.stars)),
      )
      .handle("clearStar", ({ params }) =>
        BallotCaller.use((caller) => ballots.clearStar(caller, params.id, params.entry_id)),
      )
      .handle("submit", ({ params }) => BallotCaller.use((caller) => ballots.submit(caller, params.id)));
  }),
);

const SponsorsHandlers = HttpApiBuilder.group(
  Api,
  "sponsors",
  Effect.fn(function* (handlers) {
    const sponsors = yield* SponsorsService;

    return handlers
      .handle("list", ({ query }) => CurrentUser.use((user) => sponsors.list(user, query)))
      .handle("create", ({ payload }) => CurrentUser.use((user) => sponsors.create(user, payload)))
      .handle("get", ({ params }) => CurrentUser.use((user) => sponsors.get(user, params.id)))
      .handle("update", ({ params, payload }) => CurrentUser.use((user) => sponsors.update(user, params.id, payload)))
      .handle("remove", ({ params }) => CurrentUser.use((user) => sponsors.remove(user, params.id)))
      .handle("prepareLogo", ({ params, payload }) =>
        CurrentUser.use((user) => sponsors.prepareLogo(user, params.id, payload)),
      )
      .handle("commitLogo", ({ params, payload }) =>
        CurrentUser.use((user) => sponsors.commitLogo(user, params.id, payload)),
      )
      .handle("removeLogo", ({ params }) =>
        CurrentUser.use((user) => sponsors.removeLogo(user, params.id, params.variant)),
      );
  }),
);

const CompetitionSponsorsHandlers = HttpApiBuilder.group(
  Api,
  "competitionSponsors",
  Effect.fn(function* (handlers) {
    const sponsors = yield* SponsorsService;

    return handlers
      .handle("list", ({ query }) => CurrentUser.use((user) => sponsors.listForCompetition(user, query)))
      .handle("attach", ({ payload }) => CurrentUser.use((user) => sponsors.attachToCompetition(user, payload)))
      .handle("update", ({ params, payload }) =>
        CurrentUser.use((user) => sponsors.updateAttachment(user, params.id, payload)),
      )
      .handle("detach", ({ params }) => CurrentUser.use((user) => sponsors.detachFromCompetition(user, params.id)));
  }),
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
