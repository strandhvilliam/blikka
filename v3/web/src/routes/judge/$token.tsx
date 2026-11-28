import { createFileRoute } from "@tanstack/react-router";
import { JurorPage } from "@/features/live/JurorPage.tsx";

export const Route = createFileRoute("/judge/$token")({
  head: () => ({
    meta: [
      { title: "Judging · Blikka" },
      { name: "robots", content: "noindex" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: JurorPage,
});
