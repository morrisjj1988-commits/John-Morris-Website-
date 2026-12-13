import { describe, it, expect, vi, beforeEach } from 'vitest';
import { initAsyncForm, submitToEndpoint, type FetchLike } from '../src/lib/formSubmission';

const ENDPOINT = 'https://formspree.io/f/test1234';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** Builds markup equivalent to what ContactForm + FormStatus render. */
function buildForm({ endpoint }: { endpoint?: string } = {}) {
  document.body.innerHTML = `
    <form data-async-form ${endpoint ? `data-form-endpoint="${endpoint}"` : ''} novalidate>
      ${endpoint ? '' : '<div data-form-unconfigured>Not connected</div>'}
      <input name="name" required />
      <input name="email" type="email" required />
      <textarea name="message" required></textarea>
      <button type="submit" data-pending-label="Sending…" ${endpoint ? '' : 'disabled'}>Send message</button>
      ${
        endpoint
          ? `<p data-form-success hidden>Sent</p>
             <div data-form-error hidden><span data-form-error-detail></span></div>`
          : ''
      }
    </form>`;
  const form = document.querySelector('form') as HTMLFormElement;
  // Typed-in values (not default attributes), so form.reset() clears them.
  (form.elements.namedItem('name') as HTMLInputElement).value = 'Test Resident';
  (form.elements.namedItem('email') as HTMLInputElement).value = 'test@example.org';
  (form.elements.namedItem('message') as HTMLTextAreaElement).value = 'TEST ENQUIRY';
  const q = (sel: string) => form.querySelector(sel) as HTMLElement | null;
  return {
    form,
    button: form.querySelector('button') as HTMLButtonElement,
    success: q('[data-form-success]'),
    error: q('[data-form-error]'),
    errorDetail: q('[data-form-error-detail]'),
    unconfigured: q('[data-form-unconfigured]'),
    field: (name: string) => form.elements.namedItem(name) as HTMLInputElement,
  };
}

const submitEvent = () => new Event('submit', { cancelable: true });

describe('submitToEndpoint', () => {
  it('reports unconfigured and makes no request when there is no endpoint', async () => {
    const fetchImpl = vi.fn<FetchLike>();
    expect(await submitToEndpoint('', new FormData(), { fetchImpl })).toEqual({ kind: 'unconfigured' });
    expect(await submitToEndpoint(undefined, new FormData(), { fetchImpl })).toEqual({ kind: 'unconfigured' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('accepts only a successful response', async () => {
    const fetchImpl = vi.fn<FetchLike>().mockResolvedValue(json({ ok: true, next: '/thanks' }));
    expect(await submitToEndpoint(ENDPOINT, new FormData(), { fetchImpl })).toEqual({ kind: 'accepted' });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(ENDPOINT);
    expect(init?.method).toBe('POST');
    expect((init?.headers as Record<string, string>).Accept).toBe('application/json');
  });

  it('treats a 4xx/5xx as rejected and surfaces the service message', async () => {
    const fetchImpl = vi.fn<FetchLike>().mockResolvedValue(json({ errors: [{ message: 'Form not found' }] }, 404));
    expect(await submitToEndpoint(ENDPOINT, new FormData(), { fetchImpl })).toEqual({
      kind: 'rejected',
      status: 404,
      message: 'Form not found',
    });
  });

  it('treats a 200 that says ok:false as rejected', async () => {
    const fetchImpl = vi.fn<FetchLike>().mockResolvedValue(json({ ok: false, error: 'Spam detected' }));
    const outcome = await submitToEndpoint(ENDPOINT, new FormData(), { fetchImpl });
    expect(outcome).toMatchObject({ kind: 'rejected', message: 'Spam detected' });
  });

  it('treats a thrown fetch as a network error', async () => {
    const fetchImpl = vi.fn<FetchLike>().mockRejectedValue(new TypeError('Failed to fetch'));
    expect(await submitToEndpoint(ENDPOINT, new FormData(), { fetchImpl })).toEqual({ kind: 'network-error' });
  });

  it('times out a hung request as a network error', async () => {
    const fetchImpl: FetchLike = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
      });
    expect(await submitToEndpoint(ENDPOINT, new FormData(), { fetchImpl, timeoutMs: 10 })).toEqual({
      kind: 'network-error',
    });
  });
});

describe('initAsyncForm', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('acceptance: shows confirmation only after the service accepts, then clears the form', async () => {
    const ui = buildForm({ endpoint: ENDPOINT });
    let resolveFetch!: (r: Response) => void;
    const fetchImpl = vi.fn<FetchLike>(() => new Promise<Response>((r) => (resolveFetch = r)));
    const handle = initAsyncForm(ui.form, { fetchImpl });

    const pending = handle(submitEvent());
    // While waiting for the service: no confirmation yet.
    expect(ui.success!.hidden).toBe(true);
    expect(ui.button.disabled).toBe(true);
    expect(ui.button.textContent).toBe('Sending…');
    expect(ui.form.getAttribute('aria-busy')).toBe('true');

    resolveFetch(json({ ok: true }));
    expect(await pending).toEqual({ kind: 'accepted' });
    expect(ui.success!.hidden).toBe(false);
    expect(ui.error!.hidden).toBe(true);
    expect(ui.field('name').value).toBe('');
    expect(ui.button.disabled).toBe(false);
    expect(ui.button.textContent).toBe('Send message');
    expect(ui.form.hasAttribute('aria-busy')).toBe(false);
  });

  it('rejection: shows an error, keeps the enquiry filled in, and allows retry', async () => {
    const ui = buildForm({ endpoint: ENDPOINT });
    const fetchImpl = vi
      .fn<FetchLike>()
      .mockResolvedValueOnce(json({ errors: [{ message: 'Form is disabled' }] }, 403))
      .mockResolvedValueOnce(json({ ok: true }));
    const handle = initAsyncForm(ui.form, { fetchImpl });

    expect(await handle(submitEvent())).toMatchObject({ kind: 'rejected', status: 403 });
    expect(ui.success!.hidden).toBe(true);
    expect(ui.error!.hidden).toBe(false);
    expect(ui.errorDetail!.textContent).toContain('Form is disabled');
    expect(ui.field('name').value).toBe('Test Resident');
    expect(ui.field('message').value).toBe('TEST ENQUIRY');
    expect(ui.button.disabled).toBe(false);

    // Retry succeeds and clears the error.
    expect(await handle(submitEvent())).toEqual({ kind: 'accepted' });
    expect(ui.error!.hidden).toBe(true);
    expect(ui.success!.hidden).toBe(false);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('network failure: shows an error and keeps the enquiry filled in', async () => {
    const ui = buildForm({ endpoint: ENDPOINT });
    const fetchImpl = vi.fn<FetchLike>().mockRejectedValue(new TypeError('Failed to fetch'));
    const handle = initAsyncForm(ui.form, { fetchImpl });

    expect(await handle(submitEvent())).toEqual({ kind: 'network-error' });
    expect(ui.success!.hidden).toBe(true);
    expect(ui.error!.hidden).toBe(false);
    expect(ui.errorDetail!.textContent).toMatch(/could not reach/i);
    expect(ui.field('email').value).toBe('test@example.org');
    expect(ui.button.disabled).toBe(false);
  });

  it('missing configuration: sends nothing, never confirms, shows the honest notice', async () => {
    const ui = buildForm();
    const fetchImpl = vi.fn<FetchLike>();
    const handle = initAsyncForm(ui.form, { fetchImpl });

    expect(ui.button.disabled).toBe(true);
    expect(ui.unconfigured!.hidden).toBe(false);
    expect(await handle(submitEvent())).toEqual({ kind: 'unconfigured' });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(ui.form.querySelector('[data-form-success]')).toBeNull();
    expect(ui.field('message').value).toBe('TEST ENQUIRY');
  });

  it('duplicate prevention: a second submit while pending sends nothing', async () => {
    const ui = buildForm({ endpoint: ENDPOINT });
    let resolveFetch!: (r: Response) => void;
    const fetchImpl = vi.fn<FetchLike>(() => new Promise<Response>((r) => (resolveFetch = r)));
    const handle = initAsyncForm(ui.form, { fetchImpl });

    const first = handle(submitEvent());
    expect(await handle(submitEvent())).toBe('blocked');
    // Also via a real dispatched submit event (e.g. Enter key in a field).
    ui.form.dispatchEvent(submitEvent());
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    resolveFetch(json({ ok: true }));
    expect(await first).toEqual({ kind: 'accepted' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('does not send when the form is invalid', async () => {
    const ui = buildForm({ endpoint: ENDPOINT });
    ui.field('email').value = '';
    const fetchImpl = vi.fn<FetchLike>();
    const handle = initAsyncForm(ui.form, { fetchImpl });
    expect(await handle(submitEvent())).toBe('invalid');
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(ui.success!.hidden).toBe(true);
  });

  it('honours a custom validate hook (petition issue checkboxes)', async () => {
    const ui = buildForm({ endpoint: ENDPOINT });
    const fetchImpl = vi.fn<FetchLike>();
    const handle = initAsyncForm(ui.form, { fetchImpl, validate: () => false });
    expect(await handle(submitEvent())).toBe('invalid');
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
