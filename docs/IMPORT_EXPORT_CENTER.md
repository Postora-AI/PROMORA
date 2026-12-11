# PROMORA Import & Export Center

## Preview implementation

The authenticated workspace now includes a dedicated `/app/import-export` page and sidebar entry.

### Available in this Preview slice
- Import multiple CSV, TSV, XLS/XLSX, PDF, DOC/DOCX, TXT, Markdown, RTF, JSON, image and video files (100 MB per file).
- Store imported file blobs in browser IndexedDB, partitioned by the authenticated user ID.
- Search, category filtering, daily/weekly/monthly/custom date filtering, preview images/videos, download originals, delete files, and keep working notes.
- Edit text-based CSV/TSV/JSON/TXT/Markdown/RTF content and save edits locally.
- Lightweight CSV structure/numeric summaries and JSON/text metadata summaries.
- Export edited spreadsheet data as Excel-compatible CSV and native XLSX, JSON as JSON, native DOCX plus legacy DOC, print/save-to-PDF, a JSON inventory, and a ZIP archive of all files matching the active filters.
- ZIP export uses a dependency-free archive writer, sanitizes archive filenames, validates ZIP limits and caps each batch at 500 MB.
- CSV export neutralizes common spreadsheet formula-injection prefixes in text cells.

## Explicit Preview limitations
- IndexedDB storage is browser-local and does not sync across browsers/devices. It is not a substitute for private server-side Workspace Storage.
- PDF, XLSX and DOCX imports are retained as originals; parsing/editing existing binary Office/PDF documents and AI document analysis are not enabled in this slice.
- Native XLSX/DOCX generation is supported for edited CSV/TSV and text content. Existing XLS/XLSX/DOCX/PDF imports are preserved as originals until their binary parsers are integrated. Bulk ZIP export is uncompressed to avoid large client-side CPU spikes.
- Dropbox OAuth is implemented with Authorization Code + PKCE. Configure `VITE_DROPBOX_APP_KEY` in the Cloudflare Pages Preview environment and allowlist this branch Preview redirect URI in the Dropbox developer console: `https://feature-import-export-center.promora-preview.pages.dev/app/import-export`. Enable `files.metadata.read`, `files.content.read`, and `files.content.write`. Use App Folder access rather than Full Dropbox access for least privilege; files to import must be placed in the app's Dropbox folder. In the Dropbox Settings tab, enable "Allow public clients" so the browser PKCE flow is permitted. Access tokens stay in memory for the current browser session; reconnect after a full page reload.
- Google Drive OAuth/upload is not connected.
- Existing PROMORA-generated results are not yet automatically registered in this library; per-feature export hooks are a follow-up integration.

## Next integration gates
1. Connect file metadata and blobs to private Supabase Workspace Storage with workspace membership/RLS checks and server-side file validation.
2. Add XLSX/DOCX/PDF import parsing and editing, plus richer workbook formatting and PDF report generation.
3. Configure the Dropbox App Key and redirect URI for Preview; then add server-side token refresh and Workspace Storage sync. Google Drive can be added as a separate provider later.
4. Register AI Agent, analytics, content, image and video outputs in the central library.
5. Add server-side export queue, expiry/retention controls, audit events and cross-device history.

No Supabase migration, bucket policy, staging resource, payment setting, main branch, or Production deployment was changed by this Preview implementation.
