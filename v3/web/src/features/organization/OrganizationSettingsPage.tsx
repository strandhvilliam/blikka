import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import {
  deleteOrganizationMutation,
  type Organization,
  organizationKey,
  renameOrganizationMutation,
} from "@/api/organizations.ts";
import { ConfirmDialog } from "@/components/ConfirmDialog.tsx";
import { PageHeader } from "@/components/PageHeader.tsx";
import { Section, SettingsForm } from "@/components/Section.tsx";
import { useCan, useOrganization } from "@/lib/useOrganization.ts";

export function OrganizationSettingsPage() {
  const organization = useOrganization();

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 md:px-8">
      <PageHeader title="Settings" description="The organization's name, and deleting it." />
      <div className="flex flex-col gap-6">
        <Rename key={organization.id} organization={organization} />
        {organization.role === "owner" && <Delete organization={organization} />}
      </div>
    </main>
  );
}

function Rename({ organization }: { organization: Organization }) {
  const rename = useMutation(renameOrganizationMutation(organization.id));
  const canWrite = useCan("organization:write");
  const [name, setName] = useState(organization.name);
  const unchanged = name.trim() === organization.name;

  return (
    <SettingsForm
      title="Name"
      description="Shown to members and on every event's page."
      canWrite={canWrite}
      saved={rename.isSuccess && unchanged}
      error={rename.isError && "Couldn't save the name. Try again."}
      disabled={rename.isPending || unchanged || !name.trim()}
      onSubmit={() => rename.mutate(name.trim())}
      onChange={() => rename.isError && rename.reset()}
    >
      <Field disabled={!canWrite} invalid={rename.isError ? true : undefined} className="max-w-md">
        <FieldLabel className="sr-only">Organization name</FieldLabel>
        <Input required maxLength={100} value={name} onValueChange={setName} />
      </Field>
    </SettingsForm>
  );
}

function Delete({ organization }: { organization: Organization }) {
  const remove = useMutation(deleteOrganizationMutation(organization.id));
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Section
        tone="danger"
        title="Delete organization"
        description="Its events and everyone's access to them go with it."
        footer={
          <Button data-variant="destructive" onClick={() => setOpen(true)}>
            Delete organization
          </Button>
        }
      />
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Delete ${organization.name}?`}
        description="Its events go with it, and no member can reach it any more. This can't be undone here."
        action="Delete organization"
        onConfirm={async () => {
          await remove.mutateAsync();
          await navigate({ to: "/dashboard" });
          queryClient.removeQueries({ queryKey: organizationKey(organization.id) });
        }}
        failure="Couldn't delete the organization. Try again."
      />
    </>
  );
}
