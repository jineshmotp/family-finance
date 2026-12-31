import { App } from '../App';
import { StoreProvider, useSync } from '../store';

/** The static sample version: nothing to load and no one to sign in. */
export function SampleSite() {
  const snap = useSync();
  return (
    <StoreProvider snap={snap} data={snap.data!}>
      <App />
    </StoreProvider>
  );
}
