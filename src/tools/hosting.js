// Agent tools for the built-in static/SPA hosting platform.
import {
  createHostingStore,
  resolvePublicBase,
  validateSlug,
} from '../hosting.js';
import { captureScreenshots } from './browser.js';

const fn = (name, description, properties = {}, required = []) => ({
  type: 'function',
  function: { name, description, parameters: { type: 'object', properties, required } },
});

export const HOSTING_TOOL_DEFINITIONS = [
  fn(
    'host_site',
    'Publish a complete static website or SPA (HTML/CSS/JS, React/Vite build output, assets) to the built-in public hosting platform and return a live preview URL. Use this whenever the user asks to build/make a website, landing page, app UI, portfolio, tool or game. Pass files[] with text content or {base64} for binary files, OR directory pointing to a folder inside the workspace (e.g. "dist" or "generated/site"). Re-calling with the same slug updates/redeploys the site. Static/SPA only — no server processes are spawned.',
    {
      slug: {
        type: 'string',
        description: 'Optional URL slug (2-48 lowercase letters, numbers, hyphens). Auto-generated from title when omitted.',
      },
      title: { type: 'string', description: 'Human-readable site title.' },
      files: {
        type: 'array',
        description: 'Files to publish: [{path, content}]. content is text, or {base64: "..."} for binary files like images.',
        items: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'Relative path inside the site, e.g. "index.html" or "assets/logo.png".' },
            content: {
              description: 'Text content, or {base64: "..."} for binary data.',
              oneOf: [
                { type: 'string' },
                {
                  type: 'object',
                  properties: { base64: { type: 'string' } },
                  required: ['base64'],
                },
              ],
            },
          },
          required: ['path', 'content'],
        },
      },
      directory: {
        type: 'string',
        description: 'Workspace-relative directory to publish instead of files[] (e.g. "my-site" or "generated/portfolio").',
      },
      entry: {
        type: 'string',
        description: 'Optional entry HTML file (defaults to index.html when present).',
      },
    },
    []
  ),
  fn(
    'list_sites',
    'List all websites published on the built-in hosting platform with slug, title, size, updated time and live URL.',
    {},
    []
  ),
  fn(
    'delete_site',
    'Delete a published website from the built-in hosting platform and remove its files.',
    { slug: { type: 'string', description: 'Slug of the site to delete.' } },
    ['slug']
  ),
];

export function createHostingHandlers({ config }) {
  const store = createHostingStore(config);
  const publicBase = () => resolvePublicBase(config.env || process.env, '');

  return {
    async host_site(args = {}) {
      const title = String(args.title || '').trim() || String(args.slug || '').trim() || 'My Site';
      const slug = args.slug ? validateSlug(args.slug) : undefined;
      const site = store.createSite({
        slug,
        title,
        files: args.files,
        directory: args.directory,
        entry: args.entry,
      });
      const url = `${publicBase()}/sites/${site.slug}/`;
      let screenshot = null;
      let screenshotError = null;
      try {
        screenshot = await captureScreenshots(
          { site: site.slug, width: 1280, height: 800, wait_ms: 1200, full_page: args.full_page !== false },
          { config }
        );
      } catch (err) {
        screenshotError = err?.message || String(err);
      }
      return {
        url,
        slug: site.slug,
        files: site.fileCount,
        fileCount: site.fileCount,
        size: site.size,
        entry: site.entry,
        screenshots: screenshot?.screenshots || [],
        title: screenshot?.title || site.title,
        consoleErrors: screenshot?.consoleErrors || [],
        screenshotError,
        note: `Published ${site.fileCount} file(s). Live at ${url} — open it in a browser. Re-run host_site with the same slug to update. Static/SPA hosting only (no server processes).${screenshot?.screenshots?.length ? ' A preview screenshot is shown inline in chat.' : ''}`,
      };
    },
    async list_sites() {
      const base = publicBase();
      const sites = store.listSites().map((s) => ({ ...s, url: `${base}/sites/${s.slug}/` }));
      return { sites, count: sites.length };
    },
    async delete_site(args = {}) {
      const slug = validateSlug(args.slug);
      const res = store.deleteSite(slug);
      return { ok: true, slug: res.slug, note: `Deleted site "${res.slug}".` };
    },
  };
}
