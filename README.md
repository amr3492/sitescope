# SiteScope: SEO audit product (Node, free-tier deployable)

Landing page, sign-up/sign-in, saved audit history, dashboard, free and Pro plans, Arabic RTL UI (English toggle), print-to-PDF report, WordPress apply/undo.

## Run
    npm install && npm start      # PORT defaults to 3000
    npm test

## Env vars
- TURSO_DATABASE_URL, TURSO_AUTH_TOKEN: free Turso (libSQL) DB. Stores users, sessions, audits only. Without it the app uses a local file DB that is wiped on every Render free redeploy.
- PAID_CODES: comma-separated activation codes that switch an account to Pro (no payment integration).
- PAID_GATE: `off` disables the Pro gate (demo).
- PSI_KEY: optional Google PageSpeed key for Lighthouse scores.
- ALLOW_PRIVATE: leave unset in production (SSRF guard).

## Render
Web service, build `npm install`, start `npm start`, free plan. Add the env vars above.

## Free vs Pro
Free: report only, each issue has the exact fix and where it goes. Pro: connects a WordPress site (user + application password, never stored) and applies image alt text, the site tagline, and EMPTY meta titles/descriptions (Yoast or Rank Math) with before/after, backup and one-click undo. Everything else (titles, meta, canonical, schema, robots, sitemap, redirects, speed) stays a manual copy-paste fix. Non-WordPress sites: report only.

## Not possible without paid data
Backlinks, keyword volume, rank tracking, Search Console data.

## SEO plugin meta (Yoast / Rank Math)
Verified on a real WordPress site with Yoast SEO 28.9 (see report). WordPress ignores writes to SEO plugin fields over REST unless the fields are registered for REST. The site needs this one-time snippet (Code Snippets plugin or functions.php), which the app shows when a write does not appear on the live page:

    foreach (['page', 'post'] as $t) {
      foreach (['rank_math_title', 'rank_math_description', '_yoast_wpseo_title', '_yoast_wpseo_metadesc'] as $k) {
        register_post_meta($t, $k, ['show_in_rest' => true, 'single' => true, 'type' => 'string', 'auth_callback' => function () { return current_user_can('edit_posts'); }]);
      }
    }
