# Cllr John Morris — Website

Campaign/representative website for **Cllr John Morris**, councillor for **Canning Town South** on the
**London Borough of Newham**. Built with [Astro](https://astro.build) as a fast, static, component-based site.

## Getting started

```bash
npm ci            # install exactly what's in package-lock.json
npm run dev       # start local dev server at http://localhost:4321
npm run check     # Astro/TypeScript check only
npm test          # form-submission unit tests (Vitest + happy-dom)
npm run build     # type-check + build the static site to dist/
npm run preview   # preview the production build locally
```

Use Node 22 (the version CI and the deploy workflow use). Astro 7.5 requires Node 22.23.4 or newer.

## Deployment (GitHub Pages)

The site auto-deploys via `.github/workflows/deploy.yml` on every push to
`claude/website-creation-0is8ji` (the repository's default branch), or on demand via the "Run workflow"
button under the Actions tab. **Merging a pull request into that branch publishes it to johnmorris.uk
straight away** — there is no separate staging step.

## Checks (CI) and dependency updates

`.github/workflows/ci.yml` runs on every pull request (and on pushes to any other branch): `npm ci`,
`npm run check`, `npm test`, `npm run build`, and a check that the built pages don't reference Google
Fonts. It doesn't deploy anything. `.github/dependabot.yml` opens weekly update PRs for npm packages and
GitHub Actions; each one goes through the same CI checks and still needs a human to merge it.

`package.json` has an `overrides` entry pinning svgo's `css-select`/`css-what` to patched versions (a
moderate advisory that Astro's own svgo version hadn't picked up yet). It can be removed once
`npm ls css-what` shows a patched version without it.

## Fonts

Archivo (600/800/900), Public Sans (400/500/600/700) and IBM Plex Mono (500) are self-hosted from the
`@fontsource/*` npm packages, imported in `BaseLayout.astro`. Astro bundles the font files into
`/_astro/`, so visitors' browsers don't contact Google for fonts. To add a weight, import e.g.
`@fontsource/public-sans/800.css` there.

The live site is at **https://johnmorris.uk** (custom domain configured via **Settings → Pages**, with
DNS records at the domain registrar and a `public/CNAME` file so it survives redeploys). Before the custom
domain was set up, the site ran at `https://morrisjj1988-commits.github.io/John-Morris-Website-/` — if the
domain or DNS ever needs redoing, that fallback URL still works as long as `astro.config.mjs`'s `base`
option isn't reintroduced.

## Forms

All forms submit with `fetch()` to [Formspree](https://formspree.io) and share one script,
`src/lib/formSubmission.ts`, which enforces these rules:

- **Confirmation only after real delivery.** The success message appears only when Formspree answers
  with a success response. There is no simulated or "preview" success anywhere on the site.
- **Failures keep the visitor's answers.** If Formspree rejects the submission, the network fails, or
  there's no answer within 20 seconds, the form stays filled in, an error explains what happened (with
  the email/phone alternative) and the visitor can press the button again.
- **No duplicates.** While a submission is in flight the button is disabled and shows "Sending…", and any
  further submits are ignored.
- **Unconfigured forms say so.** A form rendered without an endpoint shows a "This form isn't connected
  yet" notice with the email and phone number from `src/lib/site.ts`, and its button is disabled, so
  nothing can be submitted.

Status messages come from `src/components/FormStatus.astro`. Tests live in `tests/formSubmission.test.ts`.

| Form | Page | Delivery |
| --- | --- | --- |
| Contact "Send a message" | `/contact/` | Formspree `xvzeraej` |
| Newsletter sign-up | homepage | Formspree `xkodbqre` (submissions go to the Formspree inbox; this is not a mailing-list service, so there is no automatic unsubscribe handling) |
| Road safety petition | `/road-safety-campaign/` | Formspree `xlgqzbbq` |
| Car wash noise-monitoring sign-up | `/caxton-street-car-wash-campaign/` | Formspree `mlgqvwwd` |
| Car wash petition | `/caxton-street-car-wash-campaign/` | Formspree `xaqrkddw` |
| Find Help casework enquiry | `/find-help/` | Formspree `xvzeraej`, shared with Contact (subject "Find Help casework enquiry", `form_source=find-help`); set in `site.forms.findHelpEndpoint` |

Which email address each Formspree form forwards to is set in the Formspree dashboard, not in this
repository.

**Find Help delivery.** John approved (2026-12-13) sending casework through the Contact page's Formspree
form, which should forward to `john.morris@newham.gov.uk`. Both forms share that form's monthly
submission limit and stored history in Formspree. To give casework its own form later, create one in
Formspree and change `site.forms.findHelpEndpoint`; clearing it shows the "not connected" notice. Delivery
still needs confirming with one clearly labelled test enquiry after deploy. Because these enquiries can
contain sensitive personal details, agree who can access the inbox and how long enquiries are kept.

**Netlify Forms (unused).** `ContactForm.astro` can also take `netlify` + `netlifyFormName` to use
[Netlify Forms](https://docs.netlify.com/manage/forms/setup/), with a `/contact/thanks/` page. This only
works on a site built and served by Netlify; the live site is on GitHub Pages, so no form uses it.

## Analytics

The site can report page views per page/article, aggregate visitor location (country/city, not individual
IP addresses — Google Analytics never exposes raw IPs to site owners), and traffic source (search, social,
referral, direct) via Google Analytics 4.

**Currently disabled.** `site.googleAnalyticsId` in `src/lib/site.ts` is blank, so no tracking script or
cookie banner renders at all — nothing loads until this is set.

**To enable:**

1. Create a GA4 property at [analytics.google.com](https://analytics.google.com) and copy its Measurement ID
   (`G-XXXXXXXXXX`).
2. Set `googleAnalyticsId` in `src/lib/site.ts` to that ID.
3. Rebuild and deploy. A cookie consent banner (`CookieConsent.astro`) will now appear on first visit — GA
   only loads if a visitor clicks "Accept"; "Reject" (or no choice) means nothing loads. This is required
   under UK PECR since GA sets cookies.
4. View reports at analytics.google.com — realtime and historical data only starts accumulating from when
   the script goes live; there's no way to backfill past visits.

The Cookie Policy and Privacy Policy pages already describe this behaviour and link to Google's own privacy
policy, so no further legal-copy changes are needed when you turn it on.

## Project structure

```
src/
  components/     Header, Footer, SocialBar, TopSocialStrip, Hero, NewsCard,
                   ContactForm, Newsletter, PetitionForm, NoiseMonitoringSignupForm,
                   FormStatus, PlaceholderPhoto
  layouts/
    BaseLayout.astro   Shared <head>/SEO meta, header, footer
  content/
    news/*.md       News posts (see "Adding a news post" below)
  content.config.ts  Schema for the news collection
  lib/
    site.ts          Single source of truth for social links, nav, contact
                      details, surgery info, form endpoints, and "how can I help" categories
    formSubmission.ts Shared form submit/error/duplicate handling
  pages/
    index.astro
    find-help/index.astro
    news/index.astro, news/[slug].astro
    about/index.astro
    contact/index.astro
    legal/privacy-policy/, cookie-policy/, terms-of-use/
    404.astro
public/            Static assets (favicon, robots.txt, placeholder images)
tests/             Vitest unit tests
```

## Adding a new news post

1. Add a new Markdown file to `src/content/news/`, e.g. `src/content/news/my-new-update.md`.
   The filename becomes the URL slug (`/news/my-new-update/`).
2. Add frontmatter matching the schema in `src/content.config.ts`:

   ```md
   ---
   title: "Headline for the update"
   date: 2026-08-01
   category: Housing   # one of: Housing, Community, Environment, Council, Transport
   excerpt: "One or two sentence summary shown on cards and previews."
   image: "/images/news/placeholder.svg"
   imageAlt: "Description of the photo — used until a real photo is added"
   draft: false          # set true to hide it from all listings until ready
   ---

   Body copy goes here in Markdown — headings, paragraphs, lists and links all work.
   ```

3. Save the file — it will automatically appear on the homepage (if recent), the `/news/` listing
   (with category filtering), and get its own page at `/news/<filename>/`.
4. To add a new category, extend the `category` enum in `src/content.config.ts` and add a matching
   entry to `toneByCategory` in `src/components/NewsCard.astro` if you want a distinct accent colour.

**Adding a real photo to a post:** drop an image file at `src/assets/images/news/<slug>.jpg` (same
filename as the post, `.jpg`/`.jpeg`/`.png`/`.webp` all work) — it's picked up automatically by both the
news card and the post page, replacing the placeholder graphic. No code changes needed; this is handled by
`src/lib/newsImages.ts`. Keep the `imageAlt` field in the post's frontmatter as the photo's `alt` text.

## Updating social links

All social media links live in one place: `src/lib/site.ts`, in the `socialLinks` array. Each entry has:

```ts
{ platform: 'X (Twitter)', handle: '@Plaistovian', url: 'https://x.com/Plaistovian', icon: 'simple-icons:x' }
```

- `icon` is a [Simple Icons](https://simpleicons.org/) name in the form `simple-icons:<slug>` (rendered via
  `astro-icon`) — this gives official brand icons rather than generic ones.
- Editing, adding, or removing an entry here automatically updates the top social strip, the header, and
  the footer everywhere on the site — they all read from this same array.
- All social links open in a new tab with `rel="noopener noreferrer"` for security.

**Before launch:** confirm the exact registered handle URLs for Threads and Bluesky in particular, as noted
in the original project brief — the assumed URL pattern may not match the real profile URL.

## Content still needed from the client

Several things in this build are realistic placeholders, flagged in code comments, ready to be swapped for
real content:

- **Photos** — the homepage hero headshot and the "in his own words" photo are real (see `SitePhoto`
  component and `src/assets/images/`). Everything else (`PlaceholderPhoto` component: About page photo,
  and every news post's header image) is still a labelled placeholder graphic. To add a real photo, drop
  the file in `src/assets/images/`, import it in the relevant `.astro` file, and swap `PlaceholderPhoto`
  for `SitePhoto` (see `Hero.astro` or `index.astro` for the pattern) — Astro automatically compresses and
  resizes it at build time.
- **Office address** — `site.officeAddress` in `src/lib/site.ts` still needs confirming (the email and
  phone were confirmed on 2026-12-13).
- **Ward surgery details** — `site.surgery` in `src/lib/site.ts` needs a confirmed time/venue.
- **Imprint / promoter wording** — `site.imprint` in `src/lib/site.ts` must be reviewed and confirmed for
  compliance with UK political communication rules before launch.
- **Party affiliation & colour palette** — the current palette (navy/red) is a neutral civic placeholder;
  confirm official party branding with the client if applicable.
- **Newham Council profile link** — `site.newhamProfileUrl` in `src/lib/site.ts` should point to John's real
  council.newham.gov.uk profile page once known.
- **Find Help form** — connected via the Contact page's Formspree form; real delivery still needs one
  labelled test after deploy (see "Forms" above).
- **Legal pages** — `privacy-policy`, `cookie-policy`, and `terms-of-use` are drafted starting points and
  are marked `noindex` until reviewed; they should be checked (ideally by someone with a data protection
  background) before launch, and un-flagged as noindex once approved.
- **OG image** — `public/images/og-default.png` is the default social-share image (1200×630 PNG, rendered
  from `public/images/og-default.svg`) so it previews reliably on Facebook, Twitter/X, and LinkedIn.

## SEO

Every page sets its own `<title>`, meta description, canonical URL, and Open Graph / Twitter card tags via
`BaseLayout.astro`. News posts are marked up as articles: `og:type=article`, `article:published_time`
and `article:section` from the post's `date` and `category`, image alt text when the post has a real
photo, and a schema.org `NewsArticle` JSON-LD block. A sitemap is generated automatically at build time (`@astrojs/sitemap`) and referenced
from `public/robots.txt`.

## Accessibility

- Semantic HTML landmarks (`header`, `nav`, `main`, `footer`), skip-to-content link, and visible focus states.
- All interactive icons (social links, mobile nav toggle) have accessible names.
- Text colours meet WCAG AA contrast in both light and dark colour schemes. Red *text* uses
  `--color-accent-text` (brick-dark in light mode, a lighter red in dark mode) because the brand brick
  `#e2231a` is just under 4.5:1 on the paper background; the brick itself is still used for buttons,
  fills and borders. Checked with axe-core across every built page.
- Forms use associated `<label>`s, and required fields are marked appropriately.
