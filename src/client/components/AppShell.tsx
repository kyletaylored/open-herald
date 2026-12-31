import { Link, useRouterState } from "@tanstack/react-router";
import {
  Activity,
  CalendarDays,
  ChevronLeft,
  PenSquare,
  Radio,
} from "lucide-react";
import type { ReactNode } from "react";
import { ThemePreferenceRadio } from "@/client/components/ThemePreferenceMenuItems";

const NAV_ITEMS = [
  { to: "/", label: "Calendar", icon: CalendarDays },
  { to: "/composer", label: "Composer", icon: PenSquare },
  { to: "/channels", label: "Channels", icon: Radio },
  { to: "/activity", label: "Activity", icon: Activity },
] as const;

export function OpenHeraldNav() {
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });

  return (
    <nav
      aria-label="OpenHerald navigation"
      className="flex min-w-0 items-center gap-1 overflow-x-auto"
    >
      {NAV_ITEMS.map(({ to, label, icon: Icon }) => {
        const active =
          to === "/" ? pathname === "/" : pathname.startsWith(to);
        return (
          <Link
            key={to}
            to={to}
            className={
              active
                ? "inline-flex shrink-0 items-center gap-1.5 rounded-md bg-muted px-2.5 py-1.5 text-sm font-medium text-foreground"
                : "inline-flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
            }
          >
            <Icon className="size-3.5" aria-hidden />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/**
 * The frame every page sits in: a bar with the way back to the Gateway,
 * navigation tabs, and the theme pick, then one scrolling column.
 */
export function AppShell({
  nav,
  children,
}: {
  nav?: ReactNode;
  children: ReactNode;
}) {
  const gatewayUrl = useRouterState({
    select: (state) => {
      const root = state.matches[0]?.loaderData;
      return root && "gatewayUrl" in root ? root.gatewayUrl : null;
    },
  });
  return (
    <div className="flex h-dvh flex-col">
      <header className="shrink-0 border-b border-border bg-background">
        <div
          className={`${COLUMN} flex h-12 items-center justify-between gap-3`}
        >
          <div className="flex min-w-0 items-center gap-4">
            {gatewayUrl ? (
              <a
                href={gatewayUrl}
                className="inline-flex shrink-0 items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                <ChevronLeft className="size-4" aria-hidden />
                <span className="hidden sm:inline">All apps</span>
              </a>
            ) : null}
            <Link
              to="/"
              className="inline-flex shrink-0 items-center gap-2 text-sm font-semibold tracking-tight text-foreground"
            >
              <img
                src="/everyapp-icon.svg"
                alt="OpenHerald"
                className="size-6 rounded-md border border-border object-cover"
              />
              <span className="hidden sm:inline">OpenHerald</span>
            </Link>
            {nav ?? <OpenHeraldNav />}
          </div>
          <ThemePreferenceRadio />
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <main className={`${COLUMN} space-y-8 pt-6 pb-24 md:pt-8`}>
          {children}
        </main>
      </div>
    </div>
  );
}

const COLUMN = "mx-auto w-full max-w-6xl px-4 md:px-8";
