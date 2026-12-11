import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type MutableRefObject } from 'react';
import { Link } from 'react-router-dom';
import {
  Archive, ArrowDownToLine, BarChart3, Check, Cloud, File, FileImage, FileSpreadsheet,
  FileText, FileVideo, FolderOpen, HardDrive, Info, Pencil, Search, Sparkles, Trash2, Upload, X, CloudDownload, CloudUpload, RefreshCw,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { useStore } from '../lib/store';
import { createZipArchive } from '../lib/zip';
import { createDocxDocument, createXlsxWorkbook } from '../lib/office';
import { beginDropboxOAuth, completeDropboxOAuth, restoreDropboxConnection, disconnectDropboxConnection, downloadDropboxFile, getDropboxAppKey, getDropboxRedirectUri, listDropboxFiles, uploadDropboxFile, type DropboxFileEntry } from '../lib/dropbox';
import {
  type CenterFile, deleteCenterFile, getCenterBlob, listCenterFiles,
  saveCenterFile, updateCenterFile, validateCenterFile, recordDownload,
} from '../lib/fileCenter';

type Period = 'all' | 'daily' | 'weekly' | 'monthly' | 'custom';
type Category = 'all' | 'spreadsheet' | 'document' | 'image' | 'video' | 'other';
const ACCEPT = '.csv,.tsv,.xls,.xlsx,.pdf,.doc,.docx,.txt,.md,.rtf,.json,.png,.jpg,.jpeg,.webp,.gif,.mp4,.webm,.mov';
const bytes = (n: number) => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB';
const dateLabel = (value: string) => new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = name; anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
function parseCsv(source: string, delimiter = ','): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === '"' && quoted && source[i + 1] === '"') { cell += '"'; i++; }
    else if (ch === '"') quoted = !quoted;
    else if (ch === delimiter && !quoted) { row.push(cell); cell = ''; }
    else if ((ch === '\n' || ch === '\r') && !quoted) {
      if (ch === '\r' && source[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some(value => value.length)) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some(value => value.length)) rows.push(row);
  return rows;
}
function csvCell(value: unknown) { const raw = String(value ?? ''); const safe = /^[\s\u0000-\u001f]*[=+@-]/.test(raw) ? "'" + raw : raw; return /[",\r\n]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe; }
function iconFor(kind: CenterFile['kind']) {
  if (kind === 'spreadsheet') return <FileSpreadsheet size={19} />;
  if (kind === 'image') return <FileImage size={19} />;
  if (kind === 'video') return <FileVideo size={19} />;
  if (kind === 'document') return <FileText size={19} />;
  return <File size={19} />;
}
function withinPeriod(date: string, period: Period, from: string, to: string) {
  const value = new Date(date), now = new Date();
  if (period === 'daily') return value.toDateString() === now.toDateString();
  if (period === 'weekly') { const start = new Date(now); start.setDate(now.getDate() - 7); return value >= start; }
  if (period === 'monthly') return value.getFullYear() === now.getFullYear() && value.getMonth() === now.getMonth();
  if (period === 'custom') return (!from || value >= new Date(from + 'T00:00:00')) && (!to || value <= new Date(to + 'T23:59:59'));
  return true;
}
type AccountScope = { ownerKey: string };
export default function FileLibrary() {
  const { user, loading } = useAuth();
  const ownerKey = user?.id ?? '';
  const currentScope = useRef<AccountScope>({ ownerKey });
  // Invalidate the previous account immediately, even before effect cleanup.
  if (currentScope.current.ownerKey !== ownerKey) currentScope.current = { ownerKey };
  return <AccountFileLibrary key={ownerKey} scope={currentScope.current} currentScope={currentScope} authLoading={loading} />;
}

function AccountFileLibrary({ scope, currentScope, authLoading }: { scope: AccountScope; currentScope: MutableRefObject<AccountScope>; authLoading: boolean }) {
  const { toast } = useStore();
  const ownerKey = scope.ownerKey;
  const mounted = useRef(false);
  useLayoutEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const isCurrent = () => mounted.current && currentScope.current === scope && !!ownerKey;
  const assertCurrent = () => { if (!isCurrent()) throw new Error('Account changed.'); };
  const reloadSequence = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropboxInitRef = useRef<Promise<{ token?: string; message?: string }> | null>(null);
  const [files, setFiles] = useState<CenterFile[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [period, setPeriod] = useState<Period>('all');
  const [category, setCategory] = useState<Category>('all');
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [draftNotes, setDraftNotes] = useState('');
  const [editing, setEditing] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const [analysis, setAnalysis] = useState('');
  const [tab, setTab] = useState<'files' | 'guide'>('files');
  const [dropboxToken, setDropboxToken] = useState<string | null>(null);
  const [dropboxFiles, setDropboxFiles] = useState<DropboxFileEntry[]>([]);
  const [dropboxBusy, setDropboxBusy] = useState(false);
  const [dropboxMessage, setDropboxMessage] = useState('');
  const dropboxAppKey = getDropboxAppKey();
  const dropboxRedirectUri = getDropboxRedirectUri();
  const selected = files.find(file => file.id === selectedId) ?? null;
  const visible = useMemo(() => files.filter(file =>
    (category === 'all' || file.kind === category) &&
    withinPeriod(file.createdAt, period, from, to) &&
    (!search || file.name.toLowerCase().includes(search.toLowerCase()))
  ), [files, category, period, from, to, search]);
  const reload = async () => {
    if (!isCurrent()) return;
    const sequence = ++reloadSequence.current;
    try {
      const next = await listCenterFiles(ownerKey);
      if (!isCurrent() || sequence !== reloadSequence.current) return;
      setFiles(next);
      setSelectedId(current => current || next[0]?.id || '');
    } catch (e) {
      if (isCurrent() && sequence === reloadSequence.current) toast(e instanceof Error ? e.message : 'Could not load your files.', 'err');
    }
  };
  useEffect(() => { void reload(); }, [ownerKey]);
  useEffect(() => {
    if (authLoading || !ownerKey || !dropboxAppKey) return;
    let active = true;
    // Share the same one-time code exchange across StrictMode effect replays.
    if (!dropboxInitRef.current) dropboxInitRef.current = (async () => {
      const oauth = await completeDropboxOAuth(ownerKey, isCurrent);
      assertCurrent();
      if (oauth) return { token: oauth, message: 'Dropbox connection securely saved. It will remain connected after refresh.' };
      const status = await restoreDropboxConnection(dropboxAppKey, ownerKey, isCurrent);
      if (status.connected && status.accessToken) return { token: status.accessToken, message: 'Dropbox connection restored.' };
      return { message: status.reconnectRequired ? 'Dropbox authorization expired. Please connect Dropbox again.' : '' };
    })();
    void dropboxInitRef.current.then(result => { if (active && isCurrent()) { setDropboxToken(result.token ?? null); setDropboxMessage(result.message ?? ''); } })
      .catch(error => { if (active && isCurrent()) setDropboxMessage(error instanceof Error ? error.message : 'Dropbox connection could not be restored.'); });
    return () => { active = false; };
  }, [authLoading, ownerKey, dropboxAppKey]);
  useEffect(() => {
    let active = true;
    setPreviewUrl('');
    if (selected && (selected.kind === 'image' || selected.kind === 'video')) {
      void getCenterBlob(ownerKey, selected.id).then(blob => { if (active && isCurrent() && blob) setPreviewUrl(URL.createObjectURL(blob)); });
    }
    return () => { active = false; };
  }, [selectedId, ownerKey]);
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);
  useEffect(() => { setDraftText(selected?.textContent ?? ''); setDraftNotes(selected?.notes ?? ''); setEditing(false); setAnalysis(''); }, [selectedId]);
  const importFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    if (!ownerKey) return;
    const incoming = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (!incoming.length) return;
    if (incoming.some(file => file.size > 100 * 1024 * 1024)) { toast('Each file must be 100 MB or smaller.', 'err'); return; }
    setBusy(true);
    try {
      for (const file of incoming) {
        validateCenterFile(file);
        const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
        const readable = ['csv','tsv','txt','md','json'].includes(ext);
        const text = readable ? await file.text() : null;
        assertCurrent();
        const saved = await saveCenterFile(ownerKey, file, text);
        assertCurrent();
        setSelectedId(saved.id);
      }
      await reload();
      assertCurrent();
      toast(incoming.length + ' file(s) imported to this browser workspace.');
    } catch (e) { if (isCurrent()) { await reload(); if (isCurrent()) toast(e instanceof Error ? e.message : 'Import failed.', 'err'); } }
    finally { if (isCurrent()) setBusy(false); }
  };
  const saveEdits = async () => {
    if (!ownerKey) return;
    if (!selected) return;
    try { await updateCenterFile(ownerKey, selected.id, { textContent: draftText, notes: draftNotes }); await reload(); assertCurrent(); setEditing(false); toast('Changes saved.'); }
    catch (e) { if (isCurrent()) toast(e instanceof Error ? e.message : 'Could not save edits.', 'err'); }
  };
  const downloadOriginal = async (file: CenterFile) => { if (!ownerKey) return; const blob = await getCenterBlob(ownerKey, file.id); if (isCurrent() && blob) { download(blob, file.name); await recordDownload(ownerKey, file.id); if (isCurrent()) await reload(); } };
  const removeFile = async (file: CenterFile) => {
    if (!ownerKey) return;
    if (!window.confirm('Delete ' + file.name + ' from this browser workspace?')) return;
    await deleteCenterFile(ownerKey, file.id); if (!isCurrent()) return; setFiles(current => current.filter(item => item.id !== file.id));
    if (selectedId === file.id) setSelectedId(''); toast('File removed from this browser.');
  };
  const exportCsv = () => {
    if (!selected || selected.textContent === null) return;
    const rows = parseCsv(draftText, selected.name.toLowerCase().endsWith('.tsv') ? '\t' : ',');
    const output = rows.map(row => row.map(csvCell).join(',')).join('\r\n');
    download(new Blob(['\ufeff' + output], { type: 'text/csv;charset=utf-8' }), selected.name.replace(/\.[^.]+$/, '') + '-edited.csv');
    toast('Excel-compatible CSV exported.');
  };
  const exportJson = () => {
    if (!selected || selected.textContent === null) return;
    let output = draftText;
    try { output = JSON.stringify(JSON.parse(output), null, 2); } catch { toast('The text is not valid JSON.', 'err'); return; }
    download(new Blob([output], { type: 'application/json' }), selected.name.replace(/\.[^.]+$/, '') + '.json');
  };
  const exportXlsx = async () => {
    if (!selected || !['csv','tsv'].includes(selected.name.split('.').pop()?.toLowerCase() ?? '')) return;
    try {
      const workbook = await createXlsxWorkbook(parseCsv(draftText, selected.name.toLowerCase().endsWith('.tsv') ? '\t' : ','));
      assertCurrent();
      download(workbook, selected.name.replace(/\.[^.]+$/, '') + '.xlsx');
      toast('Native Excel workbook exported.');
    } catch (e) { if (isCurrent()) toast(e instanceof Error ? e.message : 'Excel export failed.', 'err'); }
  };
  const exportDocx = async () => {
    if (!selected) return;
    try {
      const document = await createDocxDocument(draftText || draftNotes || selected.name, selected.name);
      assertCurrent();
      download(document, selected.name.replace(/\.[^.]+$/, '') + '.docx');
      toast('Native Word document exported.');
    } catch (e) { if (isCurrent()) toast(e instanceof Error ? e.message : 'Word export failed.', 'err'); }
  };
  const exportPdf = () => {
    if (!selected) return;
    const content = selected.textContent !== null ? draftText : (draftNotes || selected.name);
    const escaped = content.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\n/g,'<br>');
    const win = window.open('', '_blank');
    if (!win) { toast('Allow pop-ups to print or save as PDF.', 'err'); return; }
    const safeTitle = selected.name.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    win.document.write('<!doctype html><html><head><title>PROMORA - ' + safeTitle + '</title><style>body{font:12px Arial;padding:36px;color:#171717}h1{font-size:20px}pre{white-space:pre-wrap;font:12px Arial}</style></head><body><h1>' + safeTitle + '</h1><p>Exported from PROMORA · ' + new Date().toLocaleString() + '</p><div>' + escaped + '</div></body></html>');
    win.document.close(); win.focus(); win.print();
  };
  const analyze = () => {
    if (!selected?.textContent) { setAnalysis('This file is stored and can be downloaded. Text extraction for PDF, DOCX and XLSX requires the document-analysis provider, which is not connected in this Preview build.'); return; }
    const text = selected.textContent;
    if (selected.name.toLowerCase().endsWith('.csv') || selected.name.toLowerCase().endsWith('.tsv')) {
      const rows = parseCsv(text, selected.name.toLowerCase().endsWith('.tsv') ? '\t' : ','), headers = rows[0] ?? [], data = rows.slice(1);
      const numeric = headers.map((header, index) => ({ header, values: data.map(row => String(row[index] ?? '').trim()).filter(value => value !== '').map(value => Number(value.replace(/,/g,''))).filter(Number.isFinite) })).filter(item => item.values.length);
      const summaries = numeric.map(item => item.header + ': ' + item.values.length + ' numeric values, total ' + item.values.reduce((a,b)=>a+b,0).toLocaleString() + ', average ' + (item.values.reduce((a,b)=>a+b,0)/item.values.length).toFixed(2));
      setAnalysis('Spreadsheet snapshot\n' + (rows.length - 1) + ' data rows · ' + headers.length + ' columns\nColumns: ' + headers.join(', ') + (summaries.length ? '\n\nNumeric insights\n' + summaries.join('\n') : '\nNo numeric columns detected.'));
      return;
    }
    try {
      const value = JSON.parse(text);
      const count = Array.isArray(value) ? value.length : value && typeof value === 'object' ? Object.keys(value).length : 1;
      setAnalysis('JSON overview\nTop-level type: ' + (Array.isArray(value) ? 'array' : typeof value) + '\nTop-level entries: ' + count);
    } catch {
      const words = text.trim().split(/\s+/).filter(Boolean);
      setAnalysis('Text overview\n' + text.length.toLocaleString() + ' characters · ' + words.length.toLocaleString() + ' words · ' + text.split(/\n/).length + ' lines.');
    }
  };
  const exportVisibleZip = async () => {
    if (visible.reduce((total, file) => total + file.size, 0) > 100 * 1024 * 1024) { toast('ZIP export is limited to 100 MB per batch.', 'err'); return; }
    if (!ownerKey || !visible.length) { toast('No files match the current filters.', 'err'); return; }
    setBusy(true);
    try {
      const entries = await Promise.all(visible.map(async file => {
        const blob = await getCenterBlob(ownerKey, file.id);
        if (!blob) throw new Error('Could not read ' + file.name + ' from this browser.');
        return { name: file.name, blob };
      }));
      assertCurrent();
      const archive = await createZipArchive(entries);
      assertCurrent();
      download(archive, 'promora-export-' + new Date().toISOString().slice(0, 10) + '.zip');
      toast(visible.length + ' file(s) exported as ZIP.');
    } catch (e) { if (isCurrent()) toast(e instanceof Error ? e.message : 'Bulk export failed.', 'err'); }
    finally { if (isCurrent()) setBusy(false); }
  };
  const exportHistory = () => {
    const rows = files.map(file => ({ file: file.name, type: file.kind, size: bytes(file.size), imported: file.createdAt, downloads: file.downloads ?? [] }));
    download(new Blob([JSON.stringify(rows, null, 2)], { type: 'application/json' }), 'promora-file-inventory.json');
  };
  const connectDropbox = async () => {
    if (!dropboxAppKey) { setDropboxMessage('Dropbox App Key is not configured for this Preview.'); return; }
    try { await beginDropboxOAuth(dropboxAppKey, ownerKey, isCurrent); }
    catch (error) { if (isCurrent()) setDropboxMessage(error instanceof Error ? error.message : 'Could not start Dropbox sign-in.'); }
  };
  const disconnectDropbox = async () => {
    if (!dropboxAppKey) return;
    setDropboxBusy(true);
    try {
      await disconnectDropboxConnection(dropboxAppKey, ownerKey, isCurrent);
      assertCurrent();
      setDropboxToken(null); setDropboxFiles([]);
      setDropboxMessage('Dropbox disconnected. Its saved refresh token was removed securely.');
    } catch (error) {
      if (isCurrent()) setDropboxMessage(error instanceof Error ? error.message : 'Could not disconnect Dropbox.');
    } finally { if (isCurrent()) setDropboxBusy(false); }
  };
  const freshDropboxToken = async () => { const status = await restoreDropboxConnection(dropboxAppKey, ownerKey, isCurrent); assertCurrent(); if (!status.connected || !status.accessToken) { setDropboxToken(null); throw new Error('Dropbox connection expired. Please reconnect.'); } setDropboxToken(status.accessToken); return status.accessToken; };
  const refreshDropboxFiles = async () => {
    if (!dropboxToken) return;
    setDropboxBusy(true); setDropboxMessage('');
    try { const token = await freshDropboxToken(); assertCurrent(); const result = await listDropboxFiles(token); assertCurrent(); setDropboxFiles(result); setDropboxMessage('Dropbox files loaded.'); }
    catch (error) { if (isCurrent()) setDropboxMessage(error instanceof Error ? error.message : 'Could not load Dropbox files.'); }
    finally { if (isCurrent()) setDropboxBusy(false); }
  };
  const importFromDropbox = async (entry: DropboxFileEntry) => {
    if (!dropboxToken || !ownerKey) return;
    if (entry.size > 100 * 1024 * 1024) { setDropboxMessage(entry.name + ' is over the 100 MB per-file import limit.'); return; }
    setDropboxBusy(true); setDropboxMessage('');
    try {
      validateCenterFile({ name: entry.name, size: entry.size });
      const token = await freshDropboxToken(); assertCurrent();
      const blob = await downloadDropboxFile(token, entry.path_lower || entry.path_display);
      assertCurrent();
      const file = new window.File([blob], entry.name, { type: blob.type || 'application/octet-stream', lastModified: entry.client_modified ? Date.parse(entry.client_modified) : Date.now() });
      validateCenterFile({ name: entry.name, size: blob.size });
      const ext = entry.name.split('.').pop()?.toLowerCase() ?? '';
      const readable = ['csv', 'tsv', 'txt', 'md', 'json'].includes(ext);
      const text = readable ? await blob.text() : null;
      assertCurrent();
      const saved = await saveCenterFile(ownerKey, file, text);
      assertCurrent(); setSelectedId(saved.id); await reload(); assertCurrent(); toast('Imported ' + entry.name + ' from Dropbox.');
    } catch (error) { if (isCurrent()) setDropboxMessage(error instanceof Error ? error.message : 'Could not import this Dropbox file.'); }
    finally { if (isCurrent()) setDropboxBusy(false); }
  };
  const saveSelectedToDropbox = async () => {
    if (!dropboxToken || !selected || !ownerKey) return;
    setDropboxBusy(true); setDropboxMessage('');
    try {
      const original = await getCenterBlob(ownerKey, selected.id);
      assertCurrent();
      const blob = selected.textContent !== null ? new Blob([draftText], { type: selected.mimeType || 'text/plain' }) : original;
      if (!blob) throw new Error('The selected file is not available in this browser.');
      const token = await freshDropboxToken(); assertCurrent();
      const path = await uploadDropboxFile(token, selected.name, blob);
      assertCurrent(); setDropboxMessage('Saved to Dropbox: ' + path); toast('File saved to Dropbox.');
    } catch (error) { if (isCurrent()) setDropboxMessage(error instanceof Error ? error.message : 'Dropbox upload failed.'); }
    finally { if (isCurrent()) setDropboxBusy(false); }
  };
  const count = (kind: Category) => kind === 'all' ? files.length : files.filter(file => file.kind === kind).length;

  if (authLoading) return <div className="panel p-8 text-center muted">Loading your secure workspace…</div>;
  if (!ownerKey) return <div className="panel p-8 text-center max-w-xl mx-auto"><h1 className="font-display text-2xl font-bold">Sign in to access your files</h1><p className="muted mt-2 text-sm">Your Import & Export Center is private to your account. Sign in on this Preview address to connect Dropbox and access your files.</p><Link className="btn-gold inline-flex px-5 py-3 mt-5 text-sm" to={'/login?next=' + encodeURIComponent('/app/import-export')}>Sign in and continue <span aria-hidden="true">→</span></Link></div>;

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-3xl border p-6 sm:p-8" style={{ borderColor: 'rgba(255,23,56,.28)', background: 'radial-gradient(ellipse at 85% 0%, rgba(255,23,56,.18), transparent 48%), linear-gradient(135deg,#101014,#08080A)' }}>
        <div className="absolute -right-10 -top-14 w-64 h-64 rounded-full blur-3xl pointer-events-none" style={{ background: 'rgba(255,23,56,.12)' }} />
        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[.22em] text-[#FF6B81] mb-3">PROMORA WORKSPACE</p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold">Import & Export <span className="text-[#FF536F]">Center</span></h1>
            <p className="muted mt-3 max-w-xl">Bring your files in, review and edit supported data, analyze results, then export the output you need — all from one place.</p>
            <div className="flex flex-wrap gap-2 mt-5 text-xs">
              <span className="chip">Import files</span><span className="chip">Edit & analyze</span><span className="chip">Export results</span><span className="chip">File history</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            <button className="px-5 py-3 text-sm inline-flex items-center gap-2 rounded-xl font-bold border-2 border-[#FF536F] text-white shadow-[0_0_24px_rgba(255,23,56,.28)] hover:shadow-[0_0_32px_rgba(255,23,56,.45)] transition" style={{background:'linear-gradient(135deg,#FF1738,#A90828)'}} onClick={()=>void connectDropbox()} disabled={!dropboxAppKey}><CloudUpload size={17}/>{dropboxAppKey ? (dropboxToken ? 'Dropbox connected' : 'Connect Dropbox') : 'Dropbox setup required'}</button>
            <button className="btn-gold px-5 py-3 text-sm inline-flex items-center gap-2" onClick={() => inputRef.current?.click()} disabled={busy}><Upload size={17}/>{busy ? 'Importing…' : 'Import files'}</button>
            <button className="btn-ghost px-5 py-3 text-sm inline-flex items-center gap-2" onClick={exportHistory}><Archive size={17}/>Export inventory</button>
            <button className="btn-ghost px-5 py-3 text-sm inline-flex items-center gap-2" onClick={()=>void exportVisibleZip()} disabled={busy || visible.length===0}><ArrowDownToLine size={17}/>Export filtered ZIP</button>
            <input ref={inputRef} type="file" multiple accept={ACCEPT} className="hidden" onChange={importFiles}/>
          </div>
        </div>
      </section>

      <section id="dropbox-connect" className="relative overflow-hidden rounded-2xl border-2 p-5 sm:p-6 space-y-4 shadow-[0_0_28px_rgba(255,23,56,.16)]" style={{borderColor:'rgba(255,23,56,.72)',background:'radial-gradient(ellipse at 90% 0%,rgba(255,23,56,.20),transparent 55%),linear-gradient(135deg,rgba(28,8,14,.98),rgba(10,10,13,.98))'}}>
        <div className="absolute right-5 top-4 pointer-events-none"><span className="rounded-full border border-[#FF536F]/60 bg-[#FF1738]/15 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-[#FF8093]">Cloud connection</span></div>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="w-11 h-11 rounded-xl flex items-center justify-center text-brand bg-brand/10"><Cloud size={21}/></span>
            <div>
              <h2 className="font-display text-lg font-bold">Dropbox cloud storage</h2>
              <p className="muted text-xs mt-1">Import files from Dropbox and save your PROMORA exports to your own account.</p>
              <p className="text-[11px] muted mt-2">OAuth redirect URL: <code className="break-all">{dropboxRedirectUri}</code></p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {!dropboxToken ? <button className="btn-gold px-4 py-2.5 text-xs inline-flex items-center gap-2" onClick={()=>void connectDropbox()} disabled={!dropboxAppKey}><CloudUpload size={15}/>Connect Dropbox</button> : <>
              <span className="text-xs text-emerald-400 self-center">Connected</span>
              <button className="btn-ghost px-3 py-2 text-xs inline-flex items-center gap-2" onClick={()=>void refreshDropboxFiles()} disabled={dropboxBusy}><RefreshCw size={14}/>Load Dropbox files</button>
              <button className="btn-ghost px-3 py-2 text-xs" onClick={()=>void disconnectDropbox()} disabled={dropboxBusy}>Disconnect</button>
              {selected&&<button className="btn-ghost px-3 py-2 text-xs inline-flex items-center gap-2" onClick={()=>void saveSelectedToDropbox()} disabled={dropboxBusy}><CloudUpload size={14}/>Save selected file</button>}
            </>}
          </div>
        </div>
        {!dropboxAppKey&&<p className="text-xs text-rose-200 rounded-lg p-3 border border-rose-400/30" role="alert" style={{background:'rgba(255,23,56,.10)'}}>Dropbox is not configured in this build. Add the public App Key as <code>VITE_DROPBOX_APP_KEY</code> to this Preview deployment, rebuild, and allowlist the exact redirect URL shown above in the Dropbox app console.</p>}
        {dropboxMessage&&<p className="text-xs muted" role="status">{dropboxMessage}</p>}
        {dropboxToken&&dropboxFiles.length>0&&<div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-2">{dropboxFiles.map(entry=><div key={entry.id} className="glass rounded-xl p-3 flex items-center gap-3 min-w-0"><div className="min-w-0 flex-1"><p className="text-xs font-semibold truncate">{entry.name}</p><p className="muted text-[10px] mt-1">{bytes(entry.size)}</p></div><button className="btn-ghost px-2.5 py-1.5 text-[11px] inline-flex items-center gap-1" onClick={()=>void importFromDropbox(entry)} disabled={dropboxBusy}><CloudDownload size={13}/>Import</button></div>)}</div>}
        {dropboxToken&&dropboxFiles.length===0&&<p className="muted text-xs">Load Dropbox files to browse your Dropbox app folder. With App Folder access, place files inside the app's folder in Dropbox to import them here.</p>}
      </section>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        {([{label:'All files',value:count('all'),icon:<FolderOpen size={18}/>},{label:'Spreadsheets',value:count('spreadsheet'),icon:<FileSpreadsheet size={18}/>},{label:'Images & videos',value:count('image')+count('video'),icon:<FileImage size={18}/>},{label:'Documents',value:count('document'),icon:<FileText size={18}/>}]).map(item=>(
          <div className="panel p-4" key={item.label}><div className="flex items-center justify-between muted text-sm">{item.label}<span className="text-brand">{item.icon}</span></div><p className="font-display text-2xl font-bold mt-2">{item.value}</p></div>
        ))}
      </div>

      <div className="flex items-center gap-2 border-b" style={{borderColor:'var(--line2)'}}>
        <button className={'px-4 py-3 text-sm font-semibold border-b-2 ' + (tab==='files'?'border-brand text-brand':'border-transparent muted')} onClick={()=>setTab('files')}>My files</button>
        <button className={'px-4 py-3 text-sm font-semibold border-b-2 ' + (tab==='guide'?'border-brand text-brand':'border-transparent muted')} onClick={()=>setTab('guide')}>How it works</button>
      </div>

      {tab==='guide' ? (
        <section className="panel-gold p-6 space-y-5">
          <h2 className="font-display text-2xl font-bold">Your file workflow</h2>
          <div className="grid md:grid-cols-3 gap-4">
            {[
              ['01 · Import','Upload CSV, TSV, JSON, text, PDF, Word, Excel, image and video files. Files are stored in this browser profile.'],
              ['02 · Work with it','Edit text-based files, add working notes, inspect spreadsheet structure and run the built-in lightweight data summary.'],
              ['03 · Export','Download the original, export edited CSV/JSON, create Word-compatible DOC, or print a report and save it as PDF.'],
            ].map(([title,body])=><div className="glass rounded-2xl p-5" key={title}><p className="text-brand font-bold text-sm">{title}</p><p className="muted text-sm mt-2 leading-relaxed">{body}</p></div>)}
          </div>
          <div className="rounded-xl border p-4 flex gap-3" style={{borderColor:'rgba(255,23,56,.22)',background:'rgba(255,23,56,.05)'}}><Info size={19} className="text-brand shrink-0 mt-0.5"/><p className="text-sm muted">This Preview version keeps imported files in IndexedDB in this browser, scoped to the signed-in user. Use Export filtered ZIP to download all files matching your current filters together. PDF, XLSX and DOCX are preserved as originals; binary document parsing, automatic cloud sync and Google Drive are not implemented. XLSX and DOCX can be generated from supported text.</p></div>
        </section>
      ) : (
        <div className="grid xl:grid-cols-[minmax(300px,.85fr)_minmax(0,1.5fr)] gap-5">
          <section className="panel-gold overflow-hidden">
            <div className="p-4 border-b space-y-3" style={{borderColor:'var(--line2)'}}>
              <div className="flex items-center justify-between"><h2 className="font-display text-lg font-bold">File library</h2><span className="text-xs muted">{visible.length} of {files.length}</span></div>
              <div className="relative"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 muted"/><input className="input pl-9" placeholder="Search files…" value={search} onChange={e=>setSearch(e.target.value)}/></div>
              <div className="grid grid-cols-2 gap-2">
                <select className="input" value={period} onChange={e=>setPeriod(e.target.value as Period)}><option value="all">All time</option><option value="daily">Today</option><option value="weekly">Last 7 days</option><option value="monthly">This month</option><option value="custom">Custom range</option></select>
                <select className="input" value={category} onChange={e=>setCategory(e.target.value as Category)}><option value="all">All types</option><option value="spreadsheet">Spreadsheets</option><option value="document">Documents</option><option value="image">Images</option><option value="video">Videos</option><option value="other">Other</option></select>
              </div>
              {period==='custom'&&<div className="grid grid-cols-2 gap-2"><label className="text-xs muted">From<input type="date" className="input mt-1" value={from} onChange={e=>setFrom(e.target.value)}/></label><label className="text-xs muted">To<input type="date" className="input mt-1" value={to} onChange={e=>setTo(e.target.value)}/></label></div>}
            </div>
            <div className="max-h-[620px] overflow-y-auto divide-y" style={{borderColor:'var(--line2)'}}>
              {visible.length===0?<div className="p-8 text-center"><FolderOpen size={30} className="mx-auto muted"/><p className="font-semibold mt-3">No files yet</p><p className="muted text-xs mt-1">Import a file to start working.</p></div>:visible.map(file=>(
                <button key={file.id} onClick={()=>setSelectedId(file.id)} className={'w-full text-left p-4 flex gap-3 transition ' +(selectedId===file.id?'bg-brand/10':'hover:bg-white/[.03]')}>
                  <span className="w-10 h-10 rounded-xl flex items-center justify-center text-brand bg-brand/10 shrink-0">{iconFor(file.kind)}</span>
                  <span className="min-w-0 flex-1"><span className="block text-sm font-semibold truncate">{file.name}</span><span className="block text-xs muted mt-1">{bytes(file.size)} · {dateLabel(file.createdAt)}</span></span>
                  {selectedId===file.id&&<Check size={16} className="text-brand mt-1"/>}
                </button>
              ))}
            </div>
          </section>

          <section className="panel-gold p-5 sm:p-6 min-w-0">
            {!selected?<div className="py-16 text-center"><HardDrive size={34} className="mx-auto muted"/><h2 className="font-display text-xl font-bold mt-4">Select a file to get started</h2><p className="muted text-sm mt-2">Imported files and generated outputs will appear here.</p><button className="btn-gold px-5 py-2.5 mt-5 text-sm" onClick={()=>inputRef.current?.click()}>Import your first file</button></div>:(
              <div className="space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0"><span className="w-11 h-11 rounded-xl flex items-center justify-center text-brand bg-brand/10 shrink-0">{iconFor(selected.kind)}</span><div className="min-w-0"><h2 className="font-display text-xl font-bold break-all">{selected.name}</h2><p className="muted text-xs mt-1">{bytes(selected.size)} · {selected.mimeType} · Imported {dateLabel(selected.createdAt)}</p></div></div>
                  <div className="flex gap-2"><button className="btn-ghost p-2" title="Download original" onClick={()=>void downloadOriginal(selected)}><ArrowDownToLine size={17}/></button><button className="btn-danger p-2" title="Delete file" onClick={()=>void removeFile(selected)}><Trash2 size={17}/></button></div>
                </div>
                {selected.kind==='image'&&previewUrl&&<img src={previewUrl} alt={selected.name} className="max-h-80 max-w-full rounded-xl object-contain mx-auto"/>}
                {selected.kind==='video'&&previewUrl&&<video src={previewUrl} controls className="w-full max-h-80 rounded-xl bg-black"/>}
                {selected.textContent!==null?(
                  <div className="space-y-2"><div className="flex items-center justify-between"><label className="label">Editable content</label><button className="text-xs text-brand font-semibold" onClick={()=>setEditing(v=>!v)}><Pencil size={13} className="inline mr-1"/>{editing?'Stop editing':'Edit content'}</button></div><textarea className="input min-h-56 font-mono text-xs leading-relaxed" readOnly={!editing} value={draftText} onChange={e=>setDraftText(e.target.value)}/>{editing&&<button className="btn-gold px-4 py-2 text-xs" onClick={()=>void saveEdits()}>Save changes</button>}</div>
                ):<div className="rounded-xl border p-4 text-sm muted" style={{borderColor:'var(--line2)'}}>Original file is safely retained. Add notes below; binary document extraction/editing is not enabled in this Preview build.</div>}
                <p className="text-xs muted">Original downloads: {selected.downloads?.length ?? 0}{selected.downloads?.length ? ` · Latest: ${dateLabel(selected.downloads[selected.downloads.length - 1])}` : ''}</p><div className="space-y-2"><label className="label">Working notes</label><textarea className="input min-h-20 text-sm" value={draftNotes} onChange={e=>setDraftNotes(e.target.value)} placeholder="Add review notes, instructions or analysis context…"/><button className="btn-ghost px-4 py-2 text-xs" onClick={()=>void saveEdits()}>Save notes</button></div>
                <div className="flex flex-wrap gap-2">
                  <button className="btn-ghost px-3 py-2 text-xs inline-flex items-center gap-2" onClick={analyze}><Sparkles size={14}/>Analyze file</button>
                  {selected.textContent!==null&&<><button className="btn-ghost px-3 py-2 text-xs" onClick={exportCsv}>Export CSV</button>{['csv','tsv'].includes(selected.name.split('.').pop()?.toLowerCase() ?? '')&&<button className="btn-ghost px-3 py-2 text-xs" onClick={()=>void exportXlsx()}>Export Excel (.xlsx)</button>}<button className="btn-ghost px-3 py-2 text-xs" onClick={exportJson}>Export JSON</button><button className="btn-ghost px-3 py-2 text-xs" onClick={()=>void exportDocx()}>Export Word (.docx)</button></>}
                  <button className="btn-ghost px-3 py-2 text-xs" onClick={exportPdf}>Print / Save PDF</button>
                </div>
                {analysis&&<div className="rounded-xl border p-4" style={{borderColor:'rgba(255,23,56,.25)',background:'rgba(255,23,56,.05)'}}><div className="flex justify-between items-center"><p className="text-sm font-semibold flex items-center gap-2"><BarChart3 size={16} className="text-brand"/>Analysis result</p><button onClick={()=>setAnalysis('')} aria-label="Close analysis"><X size={15}/></button></div><pre className="text-xs whitespace-pre-wrap muted mt-3 font-sans">{analysis}</pre></div>}
                <div className="rounded-xl border p-4" style={{borderColor:'var(--line2)'}}><div className="flex items-center gap-2 text-sm font-semibold"><Cloud size={17} className="text-brand"/>Google Drive</div><p className="muted text-xs mt-2">Connect Google Drive to save files directly to your account. OAuth integration is not connected in this Preview build.</p><button disabled className="btn-ghost px-3 py-2 text-xs mt-3 opacity-50 cursor-not-allowed">Connect Google Drive · Coming next</button></div>
              </div>
            )}
          </section>
        </div>
      )}
      <p className="text-xs muted flex items-start gap-2"><Info size={14} className="shrink-0 mt-0.5"/>Your imported files stay in this browser's IndexedDB and are logically scoped to the current account. Browser storage is not encrypted or protected from other users of this browser profile. Bulk ZIP export downloads the currently filtered file set. This Preview does not yet sync files to cloud storage or another device.</p>
    </div>
  );
}
