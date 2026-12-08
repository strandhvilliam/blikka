import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "@ui-sdk/react/button";
import { errorText } from "@/api/client.ts";
import {
  type Competition,
  deleteCompetitionMutation,
  eventKey,
  publishCompetitionMutation,
  unpublishCompetitionMutation,
} from "@/api/competitions.ts";
import { topicsQuery } from "@/api/topics.ts";
import { useCompetition } from "@/api/useCompetition.ts";
import { useCan } from "@/api/useOrganization.ts";
import { DeleteDangerSection } from "@/components/DeleteDangerSection.tsx";
import { FormError } from "@/components/FormError.tsx";
import { PageHeader } from "@/components/PageHeader.tsx";
import { Section } from "@/components/Section.tsx";
import { DetailsSection, NumbersSection, OrderSection, SubmissionsSection } from "./SettingsSections.tsx";

export function SettingsPage() {
  const competition = useCompetition();
  const { data: topics } = useSuspenseQuery(topicsQuery(competition.id));
  const canWrite = useCan("competitions:write");

  return (
    <>
      <PageHeader
        title="Configuration"
        description="When the event runs, what participants submit, and whether it's published."
      />
      <div className="flex flex-col gap-6">
        <DetailsSection competition={competition} canWrite={canWrite} />
        <SubmissionsSection competition={competition} canWrite={canWrite} />
        <NumbersSection competition={competition} canWrite={canWrite} />
        <OrderSection competition={competition} topics={topics} canWrite={canWrite} />
        <Publishing competition={competition} canWrite={canWrite} />
        {canWrite && <Delete competition={competition} />}
      </div>
    </>
  );
}

function Publishing({ competition, canWrite }: { competition: Competition; canWrite: boolean }) {
  const publish = useMutation(publishCompetitionMutation(competition.id));
  const unpublish = useMutation(unpublishCompetitionMutation(competition.id));
  const published = competition.published_at !== null;
  const active = published ? unpublish : publish;

  return (
    <Section
      title="Publishing"
      description={
        published
          ? "The event page is live. Unpublishing hides it from participants; their registrations stay."
          : "Only your organization can see a draft. Publish it so participants can open the event page."
      }
      footer={
        canWrite && (
          <Button
            data-variant={published ? undefined : "solid"}
            data-agent-confirm={published ? "Hides the event page from participants" : "Makes the event page live"}
            disabled={active.isPending}
            onClick={() => active.mutate()}
          >
            {published ? "Unpublish" : "Publish"}
          </Button>
        )
      }
    >
      {active.isError && (
        <FormError>
          {errorText(
            active.error,
            { CompetitionHasNoTopics: "Add at least one topic before publishing." },
            `Couldn't ${published ? "unpublish" : "publish"} the event. Try again.`,
          )}
        </FormError>
      )}
    </Section>
  );
}

function Delete({ competition }: { competition: Competition }) {
  const remove = useMutation(deleteCompetitionMutation(competition));
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  return (
    <DeleteDangerSection
      title="Delete event"
      description="Its participants and photos go with it."
      triggerLabel="Delete event"
      dialogTitle={`Delete ${competition.name}?`}
      dialogDescription="Its participants and photos go with it. This can't be undone here."
      confirmLabel="Delete forever"
      failure="Couldn't delete the event. Try again."
      onConfirm={async () => {
        await remove.mutateAsync();
        await navigate({ to: "/dashboard/$organizationId", params: { organizationId: competition.organization_id } });
        queryClient.removeQueries({ queryKey: eventKey(competition.id) });
      }}
    />
  );
}
