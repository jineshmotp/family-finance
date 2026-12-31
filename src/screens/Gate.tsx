import type { ReactNode } from 'react';
import { App } from '../App';
import { StoreProvider, useSync } from '../store';

/** Everything before the household's figures may be shown. */
export function Gate() {
  const snap = useSync();
  const { phase, data, sync } = snap;

  if (phase.name === 'not_allowed')
    return (
      <Screen title="This email cannot open it">
        <p>You are signed in, but not with one of the two emails this site is for. Nothing has been shown or changed.</p>
        <a className="primary" href={phase.signIn}>
          Sign in with another email
        </a>
      </Screen>
    );
  if (phase.name === 'not_set_up')
    return (
      <Screen title="Sign-in is not set up yet">
        <p>The site is running, but it does not know which two people may use it. Until that is set, it stays closed to everyone.</p>
        <button type="button" className="secondary" onClick={sync.nudge}>
          Check again
        </button>
      </Screen>
    );
  if (data && snap.state)
    return (
      <StoreProvider snap={snap} data={data}>
        <App signIn={phase.name === 'signed_out' ? phase.signIn : undefined} />
      </StoreProvider>
    );
  if (phase.name === 'signed_out')
    return (
      <Screen title="Please sign in">
        <p>Only the two of you can open this record.</p>
        <a className="primary" href={phase.signIn}>
          Sign in
        </a>
      </Screen>
    );
  if (phase.name === 'unreachable')
    return (
      <Screen title="No connection">
        <p>Your figures are kept on the server, not on this device, so they cannot be shown right now. It keeps trying by itself.</p>
        <p>Expenses added here earlier and not saved yet are still on this device. They will be sent when the connection is back.</p>
        <button type="button" className="secondary" onClick={sync.nudge}>
          Try now
        </button>
      </Screen>
    );
  return (
    <p className="loading" role="status">
      Opening your record…
    </p>
  );
}

/** The lid with nothing under it: the same tiffin carrier, closed. */
const Screen = ({ title, children }: { title: string; children: ReactNode }) => (
  <main className="gate" id="main">
    <div className="carrier">
      <span className="handle" aria-hidden="true" />
      <div className="lid">
        <h1>{title}</h1>
      </div>
      <div className="gate-body">{children}</div>
    </div>
  </main>
);
