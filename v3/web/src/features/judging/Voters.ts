import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { ApiError, errorText, trustedJson } from "@/api/client.ts";
import { InviteJuror, jurorLink, RenewLink, RevokeVoter, type Round, type Voter } from "@/api/rounds.ts";
import { ActionsMenuView } from "@/components/ActionsMenu.ts";
import { Counter } from "@/components/Counter.ts";
import { Count } from "@/components/EmptyState.ts";
import { FormError } from "@/components/FormError.ts";
import { IconCopy } from "@/components/icons.ts";
import { Section } from "@/components/Section.ts";
import { UiButton, UiField, UiInput } from "@/components/ui/kit.ts";
import { copyWithToast, toastError } from "@/components/ui/toast.ts";

const VotersProps = Schema.Struct({
  round: trustedJson<Round>(),
  voters: trustedJson<ReadonlyArray<Voter>>(),
  canWrite: Schema.Boolean,
});

const VotersModel = Schema.Struct({
  link: Schema.NullOr(Schema.Struct({ name: Schema.String, url: Schema.String })),
  openMenuVoterId: Schema.NullOr(Schema.String),
  pendingVoterId: Schema.NullOr(Schema.String),
  inviteName: Schema.String,
  inviteEmail: Schema.String,
  inviteError: Schema.NullOr(Schema.String),
});

const VotersMessage = UiSchema.TaggedEnum({
  ClickedCopyLink: { url: Schema.String },
  SetMenuOpen: { voterId: Schema.String, open: Schema.Boolean },
  PickedVoterAction: { voterId: Schema.String, voterName: Schema.String, action: Schema.String },
  SucceededRenewLink: { voterName: Schema.String, token: Schema.String },
  FailedRenewLink: {},
  SucceededRevokeVoter: {},
  FailedRevokeVoter: {},
  UpdatedInviteName: { value: Schema.String },
  UpdatedInviteEmail: { value: Schema.String },
  SubmittedInvite: {},
  SucceededInvite: { name: Schema.String, token: Schema.String },
  FailedInvite: { error: ApiError },
});

export const Voters = Html.component({
  name: "Voters",
  props: VotersProps,
  model: VotersModel,
  message: VotersMessage,
}).make({
  init: () => ({
    link: null,
    openMenuVoterId: null,
    pendingVoterId: null,
    inviteName: "",
    inviteEmail: "",
    inviteError: null,
  }),
  update: {
    ClickedCopyLink: ($, { url }) => $.run(copyWithToast(url, "Juror link copied", "Couldn't copy the link.")),
    SetMenuOpen: ($, { voterId, open }) =>
      $.evolve({
        openMenuVoterId: open ? voterId : $.model.openMenuVoterId === voterId ? null : $.model.openMenuVoterId,
      }),
    PickedVoterAction: ($, { voterId, voterName, action }) => {
      if (action === "renew") {
        return $.evolve({ openMenuVoterId: null, pendingVoterId: voterId }).run(
          RenewLink.make({
            competitionId: $.props.round.competition_id,
            voterId,
          }).pipe(
            Command.match({
              onSuccess: ({ token }) => VotersMessage.SucceededRenewLink({ voterName, token }),
              onFailure: () => VotersMessage.FailedRenewLink(),
            }),
          ),
        );
      }

      if (action === "remove") {
        return $.evolve({ openMenuVoterId: null, pendingVoterId: voterId }).run(
          RevokeVoter.make({
            competitionId: $.props.round.competition_id,
            voterId,
          }).pipe(
            Command.match({
              onSuccess: () => VotersMessage.SucceededRevokeVoter(),
              onFailure: () => VotersMessage.FailedRevokeVoter(),
            }),
          ),
        );
      }

      return $.evolve({ openMenuVoterId: null });
    },
    SucceededRenewLink: ($, { voterName, token }) =>
      $.evolve({ pendingVoterId: null, link: { name: voterName, url: jurorLink(token) } }),
    FailedRenewLink: ($) =>
      $.evolve({ pendingVoterId: null }).run(toastError("Couldn't renew the juror's link. Try again.")),
    SucceededRevokeVoter: ($) => $.evolve({ pendingVoterId: null }),
    FailedRevokeVoter: ($) =>
      $.evolve({ pendingVoterId: null }).run(toastError("Couldn't remove the juror. Try again.")),
    UpdatedInviteName: ($, { value }) => $.evolve({ inviteName: value, inviteError: null }),
    UpdatedInviteEmail: ($, { value }) => $.evolve({ inviteEmail: value, inviteError: null }),
    SubmittedInvite: ($) => {
      const name = $.model.inviteName.trim();
      const email = $.model.inviteEmail.trim();

      if (!name || !email) {
        return $.model;
      }

      return $.evolve({ inviteError: null }).run(
        InviteJuror.make({
          competitionId: $.props.round.competition_id,
          roundId: $.props.round.id,
          name,
          email,
        }).pipe(
          Command.match({
            onSuccess: ({ voter, token }) => VotersMessage.SucceededInvite({ name: voter.name, token }),
            onFailure: (error) => VotersMessage.FailedInvite({ error }),
          }),
        ),
      );
    },
    SucceededInvite: ($, { name, token }) =>
      $.evolve({
        link: { name, url: jurorLink(token) },
        inviteName: "",
        inviteEmail: "",
        inviteError: null,
      }),
    FailedInvite: ($, { error }) =>
      $.evolve({
        inviteError: errorText(
          error,
          { VoterAlreadyInvited: "That email is already on this jury." },
          "Couldn't add the juror. Try again.",
        ),
      }),
  },
  view: (h, model) => {
    const { round, voters, canWrite } = h.props;

    if (round.voters === "participants") {
      return Section(h, {
        title: "Voters",
        description: "Participants vote from the event page while the round is open. Their own photos are left out.",
        aside: h.span
          .class("text-sm text-muted-foreground")
          .children(Counter(h, round.voted), ` ${round.voted === 1 ? "has" : "have"} voted`),
      });
    }

    const inviting = h.isRunning(InviteJuror);
    const nameId = h.id("juror-name");
    const emailId = h.id("juror-email");

    return Section(h, {
      title: h.span.class("flex items-center gap-2").children("Jury", Count(h, String(voters.length))),
      description: "Each juror gets a personal link. Send it to them yourself. Blikka doesn't email it yet.",
      children: [
        model.link
          ? h.div.class("flex flex-col gap-2 rounded-lg border border-border bg-page p-3").children(
              h.p
                .class("text-sm")
                .children(
                  "Link for ",
                  h.span.class("font-medium").children(model.link.name),
                  ". It is shown once. Copy it now.",
                ),
              h.div.class("flex items-center gap-2").children(
                UiInput(h, {
                  readOnly: true,
                  "aria-label": "Juror link",
                  value: model.link.url,
                  class: "font-mono text-xs",
                }),
                UiButton(h, {
                  "aria-label": "Copy link",
                  onClick: VotersMessage.ClickedCopyLink({ url: model.link.url }),
                  children: IconCopy(h),
                }),
              ),
            )
          : null,
        voters.length > 0
          ? h.ul.class("-mx-5 border-y border-border").children(
              ...voters.map((voter) => {
                const rowPending = model.pendingVoterId === voter.id;

                return h.li
                  .key(voter.id)
                  .class("flex items-center gap-3 border-b border-border px-5 py-2.5 last:border-0")
                  .children(
                    h.div
                      .class("flex min-w-0 flex-1 flex-col")
                      .children(
                        h.span.class("text-sm font-medium wrap-anywhere").children(voter.name),
                        h.span.class("truncate text-sm text-muted-foreground").children(voter.email),
                      ),
                    h.span
                      .class("text-sm text-muted-foreground")
                      .children(voter.submitted_at ? "Done" : voter.votes > 0 ? `${voter.votes} votes` : "Not started"),
                    canWrite
                      ? ActionsMenuView(h, {
                          key: `voter-menu-${voter.id}`,
                          open: model.openMenuVoterId === voter.id,
                          label: `Actions for ${voter.name}`,
                          items: [
                            { value: "renew", label: "New link", disabled: rowPending },
                            { value: "remove", label: "Remove", destructive: true, disabled: rowPending },
                          ],
                          onOpenChange: (open) => VotersMessage.SetMenuOpen({ voterId: voter.id, open }),
                          onPick: (action) =>
                            VotersMessage.PickedVoterAction({ voterId: voter.id, voterName: voter.name, action }),
                        })
                      : null,
                  );
              }),
            )
          : null,
        canWrite
          ? h.form
              .class("flex flex-col gap-3")
              .on("submit", VotersMessage.SubmittedInvite())
              .children(
                h.div.class("flex flex-wrap items-end gap-3").children(
                  UiField(h, {
                    id: nameId,
                    label: "Name",
                    class: "min-w-40 flex-1",
                    children: UiInput(h, {
                      id: nameId,
                      required: true,
                      maxLength: 100,
                      value: model.inviteName,
                      onInput: (value) => VotersMessage.UpdatedInviteName({ value }),
                    }),
                  }),
                  UiField(h, {
                    id: emailId,
                    label: "Email",
                    class: "min-w-48 flex-1",
                    children: UiInput(h, {
                      id: emailId,
                      type: "email",
                      required: true,
                      maxLength: 254,
                      autocomplete: "off",
                      placeholder: "name@example.com",
                      value: model.inviteEmail,
                      onInput: (value) => VotersMessage.UpdatedInviteEmail({ value }),
                    }),
                  }),
                  UiButton(h, {
                    type: "submit",
                    disabled: inviting || !model.inviteName.trim() || !model.inviteEmail.trim(),
                    pending: inviting,
                    children: "Add juror",
                  }),
                ),
                FormError(h, model.inviteError),
              )
          : null,
      ],
    });
  },
});
