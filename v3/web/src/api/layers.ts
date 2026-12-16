import * as Layer from "effect/Layer";
import { BallotsLayer } from "./ballots.ts";
import { ClassesLayer } from "./classes.ts";
import { CompetitionsLayer } from "./competitions.ts";
import { DivisionsLayer } from "./divisions.ts";
import { InvitationsLayer } from "./invitations.ts";
import { LiveLayer } from "./live.ts";
import { MembersLayer } from "./members.ts";
import { OrganizationsLayer } from "./organizations.ts";
import { ParticipantsLayer } from "./participants.ts";
import { RoundsLayer } from "./rounds.ts";
import { SessionLayer } from "./session.ts";
import { TopicsLayer } from "./topics.ts";
import { UploadsLayer } from "./uploads.ts";

export const ApiLayers = Layer.mergeAll(
  SessionLayer,
  OrganizationsLayer,
  MembersLayer,
  InvitationsLayer,
  CompetitionsLayer,
  TopicsLayer,
  ClassesLayer,
  DivisionsLayer,
  ParticipantsLayer,
  RoundsLayer,
  LiveLayer,
  UploadsLayer,
  BallotsLayer,
);
