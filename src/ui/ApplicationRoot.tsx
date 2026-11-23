import { isPending, Match, Switch } from "solid-js"
import { LoginPage } from "../identity/ui/LoginPage.js"
import { App } from "./App.js"
import { apiFetchContext as ApiFetchContext } from "./apiFetchContext.js"
import { applicationAccountContext as ApplicationAccountContext } from "./applicationAccountContext.js"
import { applicationRootStateCreate } from "./applicationRootStateCreate.js"
import { eventFeedCoordinatorContext as EventFeedCoordinatorContext } from "./eventFeedCoordinatorContext.js"
import { signedInApplicationStateCreate } from "./signedInApplicationStateCreate.js"
import { signedOutApplicationStateCreate } from "./signedOutApplicationStateCreate.js"
import { type JSX } from "@solidjs/web"

export function ApplicationRoot(props: { children?: JSX.Element }) {
  const fetcher = fetch
  const session = applicationRootStateCreate({ fetcher })

  return (
    <ApiFetchContext value={fetcher}>
      <Switch>
        <Match when={session.status() === "loading"}>
          <main class="grid min-h-screen place-items-center px-6 py-12" aria-busy="true">
            <p class="text-[13px] text-[var(--muted-foreground)]" role="status">
              {isPending(session.status) ? "Opening your workspace…" : "Checking your session…"}
            </p>
          </main>
        </Match>
        <Match
          when={
            session.status() === "error" || (session.status() === "offline" && !session.isSignedOutCachedBrowsing())
          }
        >
          <main class="grid min-h-screen place-items-center px-6 py-12">
            <div class="max-w-sm text-center" role="alert">
              <h1 class="font-semibold text-[var(--foreground)] text-lg">Session check failed</h1>
              <p class="mt-2 text-[13px] text-[var(--muted-foreground)]">
                Codeline could not confirm your session. Check your connection and try again.
              </p>
              <button
                class="mt-6 rounded-lg border border-[var(--border)] px-4 py-2 text-[13px]"
                type="button"
                onClick={session.retry}
              >
                Try again
              </button>
            </div>
          </main>
        </Match>
        <Match when={session.isSignedOutCachedBrowsing()}>
          <SignedOutCachedShell offline={session.status() === "offline" || session.status() === "error"}>
            {props.children}
          </SignedOutCachedShell>
        </Match>
        <Match when={session.status() === "signed-out"}>
          <LoginPage />
        </Match>
        <Match
          when={
            session.status() === "signed-in" && session.userId() !== undefined && session.displayName() !== undefined
              ? {
                  displayName: session.displayName() as string,
                  userId: session.userId() as string,
                }
              : undefined
          }
          keyed
        >
          {(user) => (
            <ProtectedShell
              displayName={user.displayName}
              fetcher={fetcher}
              userId={user.userId}
              sessionClear={session.signOut}
            >
              {props.children}
            </ProtectedShell>
          )}
        </Match>
      </Switch>
    </ApiFetchContext>
  )
}

function ProtectedShell(props: {
  children?: JSX.Element
  displayName: string
  fetcher: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
  sessionClear: () => void
  userId: string
}) {
  const state = signedInApplicationStateCreate({
    displayName: () => props.displayName,
    fetch: props.fetcher,
    sessionClear: () => props.sessionClear(),
    userId: () => props.userId,
  })

  const account = { userId: () => props.userId }

  return (
    <ApplicationAccountContext value={account}>
      <EventFeedCoordinatorContext value={state.eventFeed}>
        <App applicationShell={state.applicationShell} auth={state.auth} state={state.state}>
          {props.children}
        </App>
      </EventFeedCoordinatorContext>
    </ApplicationAccountContext>
  )
}

/**
 * Read-only shell for a signed-out visitor browsing the last locally active
 * account's cached settled sessions. No event feed is opened and no
 * authenticated identity is exposed, so every mutation path stays disabled.
 */
function SignedOutCachedShell(props: { children?: JSX.Element; offline: boolean }) {
  const state = signedOutApplicationStateCreate({ offline: props.offline })

  return (
    <ApplicationAccountContext value={state.account}>
      <App applicationShell={state.applicationShell} state={state.state}>
        {props.children}
      </App>
    </ApplicationAccountContext>
  )
}
