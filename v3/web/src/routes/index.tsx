import { Link, createFileRoute, getRouteApi } from "@tanstack/react-router";
import { Button } from "@ui-sdk/react/button";
import { useSignOut } from "@/api/session.ts";

export const Route = createFileRoute("/")({ component: Home });

const rootRoute = getRouteApi("__root__");

function Home() {
  const { apiUrl } = rootRoute.useLoaderData();
  const { session } = Route.useRouteContext();
  const signOut = useSignOut();

  return (
    <main>
      <h1>Blikka</h1>
      {session ? (
        <>
          <p>Signed in as {session.email}</p>
          <a href={`${apiUrl}/users/me`}>/users/me</a> <Button onClick={signOut}>Sign out</Button>
        </>
      ) : (
        <Link to="/login">Sign in</Link>
      )}
    </main>
  );
}
