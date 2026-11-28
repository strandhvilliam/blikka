import { Link, useRouter } from "@tanstack/react-router";
import { Button } from "@ui-sdk/react/button";

const frame = "flex min-h-[50svh] flex-col items-center justify-center gap-2 p-6 text-center";

export function RoutePending() {
  return (
    <div role="status" className={`${frame} text-sm text-muted-foreground`}>
      Loading…
    </div>
  );
}

export function RouteNotFound() {
  return (
    <div className={frame}>
      <h1 className="text-xl font-semibold">Page not found</h1>
      <p className="max-w-sm text-sm text-muted-foreground">It may have been moved or deleted.</p>
      <Link to="/" className="mt-2 text-sm font-medium">
        Go to the start
      </Link>
    </div>
  );
}

export function RouteError() {
  const router = useRouter();

  return (
    <div className={frame}>
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="max-w-sm text-sm text-muted-foreground">The page couldn't be loaded.</p>
      <Button className="mt-2" onClick={() => router.invalidate()}>
        Try again
      </Button>
    </div>
  );
}
