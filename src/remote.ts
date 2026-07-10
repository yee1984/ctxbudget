import { PlanError } from './plan.ts';

const MAX_BYTES = 256 * 1024;
const DEFAULT_TIMEOUT_MS = 5000;

export interface FetchOptions {
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export async function fetchPlanText(url: string, options: FetchOptions = {}): Promise<string> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const doFetch = options.fetchImpl ?? fetch;
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    throw new PlanError(`not a valid url: ${url}`);
  }
  if (target.protocol !== 'http:' && target.protocol !== 'https:') {
    throw new PlanError(`unsupported protocol: ${target.protocol}`);
  }
  const response = await doFetch(target, {
    headers: { accept: 'text/plain' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    throw new PlanError(`request failed with status ${response.status}`);
  }
  const text = await response.text();
  if (text.length > MAX_BYTES) {
    throw new PlanError(`plan body is larger than ${MAX_BYTES} bytes`);
  }
  return text;
}
