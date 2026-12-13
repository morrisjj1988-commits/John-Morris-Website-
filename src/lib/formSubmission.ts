// Shared client-side submission logic for every form on the site.
//
// Rules (see README "Forms"):
// - A confirmation is shown ONLY after the configured service (Formspree)
//   answers with a success response. There is no simulated success.
// - On rejection, network failure or timeout the visitor's answers stay in
//   the form, an error is shown, and they can try again.
// - While a request is in flight the form cannot be submitted again.
// - A form rendered without an endpoint is "unconfigured": the server-side
//   markup already explains that and disables the button; if a submit still
//   happens, nothing is sent and the unconfigured notice is shown.
//
// Markup contract (all optional except the form itself):
//   <form data-async-form data-form-endpoint="https://formspree.io/f/...">
//     <button type="submit" data-pending-label="Sending…">Send</button>
//     <p data-form-success hidden>…</p>
//     <p data-form-error hidden>…<span data-form-error-detail></span>…</p>
//     <div data-form-unconfigured>…</div>
//   </form>

export type SubmitOutcome =
  | { kind: 'accepted' }
  | { kind: 'rejected'; status: number; message?: string }
  | { kind: 'network-error' }
  | { kind: 'unconfigured' };

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export const DEFAULT_TIMEOUT_MS = 20_000;

/** Pull a human-readable reason out of a Formspree-style error body. */
function extractMessage(body: unknown): string | undefined {
  if (!body || typeof body !== 'object') return undefined;
  const b = body as { error?: unknown; errors?: unknown };
  if (Array.isArray(b.errors)) {
    const msgs = b.errors
      .map((e) => (e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : ''))
      .filter(Boolean);
    if (msgs.length) return msgs.join(' ');
  }
  if (typeof b.error === 'string') return b.error;
  return undefined;
}

/**
 * POST the form data to the endpoint and classify the result. Only a 2xx
 * response whose JSON body (if any) doesn't say `ok: false` counts as
 * accepted.
 */
export async function submitToEndpoint(
  endpoint: string | undefined | null,
  body: FormData,
  { fetchImpl = fetch, timeoutMs = DEFAULT_TIMEOUT_MS }: { fetchImpl?: FetchLike; timeoutMs?: number } = {},
): Promise<SubmitOutcome> {
  if (!endpoint) return { kind: 'unconfigured' };

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : undefined;

  let response: Response;
  try {
    response = await fetchImpl(endpoint, {
      method: 'POST',
      body,
      headers: { Accept: 'application/json' },
      signal: controller?.signal,
    });
  } catch {
    return { kind: 'network-error' };
  } finally {
    if (timer) clearTimeout(timer);
  }

  let parsed: unknown;
  try {
    parsed = await response.json();
  } catch {
    parsed = undefined;
  }

  if (!response.ok) {
    return { kind: 'rejected', status: response.status, message: extractMessage(parsed) };
  }
  if (parsed && typeof parsed === 'object' && (parsed as { ok?: unknown }).ok === false) {
    return { kind: 'rejected', status: response.status, message: extractMessage(parsed) };
  }
  return { kind: 'accepted' };
}

export interface AsyncFormOptions {
  /** Extra validation run before the browser's own checks; return false to stop. */
  validate?: (form: HTMLFormElement) => boolean;
  /** Called after a successful submission resets the form. */
  onReset?: (form: HTMLFormElement) => void;
  fetchImpl?: FetchLike;
  timeoutMs?: number;
}

/** Wire up one form. Returns a promise-returning submit handler for tests. */
export function initAsyncForm(form: HTMLFormElement, options: AsyncFormOptions = {}) {
  const success = form.querySelector<HTMLElement>('[data-form-success]');
  const error = form.querySelector<HTMLElement>('[data-form-error]');
  const errorDetail = form.querySelector<HTMLElement>('[data-form-error-detail]');
  const unconfigured = form.querySelector<HTMLElement>('[data-form-unconfigured]');
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  const idleLabel = button?.textContent ?? '';
  const pendingLabel = button?.dataset.pendingLabel ?? 'Sending…';
  let pending = false;

  const setPending = (value: boolean) => {
    pending = value;
    if (value) form.setAttribute('aria-busy', 'true');
    else form.removeAttribute('aria-busy');
    if (button) {
      button.disabled = value;
      button.textContent = value ? pendingLabel : idleLabel;
    }
  };

  const handle = async (event: Event): Promise<SubmitOutcome | 'blocked' | 'invalid'> => {
    event.preventDefault();
    if (pending) return 'blocked';

    if (options.validate && !options.validate(form)) return 'invalid';
    if (!form.checkValidity()) {
      form.reportValidity();
      return 'invalid';
    }

    if (success) success.hidden = true;
    if (error) error.hidden = true;

    const endpoint = form.dataset.formEndpoint;
    if (!endpoint) {
      if (unconfigured) {
        unconfigured.hidden = false;
        unconfigured.focus?.();
      }
      return { kind: 'unconfigured' };
    }

    setPending(true);
    let outcome: SubmitOutcome;
    try {
      outcome = await submitToEndpoint(endpoint, new FormData(form), {
        fetchImpl: options.fetchImpl,
        timeoutMs: options.timeoutMs,
      });
    } finally {
      setPending(false);
    }

    if (outcome.kind === 'accepted') {
      form.reset();
      options.onReset?.(form);
      if (success) {
        success.hidden = false;
        success.focus?.();
      }
    } else {
      // Keep everything the visitor typed; explain and let them retry.
      if (errorDetail) {
        errorDetail.textContent =
          outcome.kind === 'network-error'
            ? 'We could not reach the form service — please check your connection.'
            : outcome.kind === 'rejected' && outcome.message
              ? `The form service said: ${outcome.message}`
              : 'The form service did not accept the submission.';
      }
      if (error) {
        error.hidden = false;
        error.focus?.();
      }
    }
    return outcome;
  };

  form.addEventListener('submit', (event) => {
    void handle(event);
  });
  return handle;
}

/** Wire up every `[data-async-form]` matching the selector. */
export function initAsyncForms(selector: string, options: AsyncFormOptions = {}) {
  document.querySelectorAll<HTMLFormElement>(selector).forEach((form) => initAsyncForm(form, options));
}
