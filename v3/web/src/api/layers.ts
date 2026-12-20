import * as Layer from "effect/Layer";
import { ClassesLayer } from "./classes.ts";
import { CompetitionsLayer } from "./competitions.ts";
import { ContactSheetsLayer } from "./contactSheets.ts";
import { DivisionsLayer } from "./divisions.ts";
import { ExportsLayer } from "./exports.ts";
import { InvitationsLayer } from "./invitations.ts";
import { JurorsLayer } from "./jurors.ts";
import { MembersLayer } from "./members.ts";
import { OrganizationsLayer } from "./organizations.ts";
import { ParticipantsLayer } from "./participants.ts";
import { RoundsLayer } from "./rounds.ts";
import { SponsorsLayer } from "./sponsors.ts";
import { TopicsLayer } from "./topics.ts";
import { ValidationsLayer } from "./validations.ts";

export const DashboardApiLayers = Layer.mergeAll(
  OrganizationsLayer,
  MembersLayer,
  InvitationsLayer,
  CompetitionsLayer,
  TopicsLayer,
  ClassesLayer,
  DivisionsLayer,
  ParticipantsLayer,
  ValidationsLayer,
  ContactSheetsLayer,
  ExportsLayer,
  RoundsLayer,
  JurorsLayer,
  SponsorsLayer,
);

export const SetupApiLayers = Layer.mergeAll(CompetitionsLayer, TopicsLayer, ClassesLayer, DivisionsLayer);
