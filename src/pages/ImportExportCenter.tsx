import FileLibrary from '../components/FileLibrary';
import { useAuth } from '../lib/auth';
import { useRef, useState } from 'react';
import { Download, FileUp, FileDown, ShieldCheck, AlertTriangle } from 'lucide-react';
import { PageHead } from '../components/ui';
import { createBackup, parseBackup, postsToCsv, type BackupData } from '../lib/importExport';
import { useStore } from '../lib/store';

function download(contents: string, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = name; anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function ImportExportCenter() {
  const { user } = useAuth();
  const input = useRef<HTMLInputElement>(null);
  const { posts, toast } = useStore();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const exportBackup = () => {
    const bundle = createBackup(key => localStorage.getItem(key));
    download(JSON.stringify(bundle, null, 2), `promora-backup-${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
    toast('Workspace backup downloaded.');
  };
  const exportCsv = () => {
    download(`\uFEFF${postsToCsv(posts)}`, `promora-posts-${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8');
    toast('Posts CSV downloaded.');
  };
  const importBackup = async (file?: File) => {
    if (!file) return;
    setBusy(true); setMessage('');
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('Backup exceeds the 10 MB safety limit.');
      const parsed: BackupData = parseBackup(JSON.parse(await file.text()));
      const count = Object.keys(parsed).length;
      if (!window.confirm(`Import ${count} workspace data categories? Matching local data will be replaced. This cannot be undone.`)) return;
      for (const [key, value] of Object.entries(parsed)) localStorage.setItem(`promora:${key}`, JSON.stringify(value));
      setMessage('Backup imported. Reloading the workspace…');
      window.location.reload();
    } catch (error) {
      const text = error instanceof Error ? error.message : 'Could not read this backup file.';
      setMessage(text); toast(text, 'err');
    } finally { setBusy(false); if (input.current) input.current.value = ''; }
  };

  return <div>
    <PageHead eyebrow="Workspace tools" title="Import & Export" sub="Back up your browser-stored workspace or export your posts for use elsewhere." />
    <div className="grid lg:grid-cols-2 gap-5 items-start">
      <section className="panel p-6 sm:p-8" aria-labelledby="export-heading">
        <div className="w-12 h-12 rounded-xl bg-brand/10 border border-brand/30 text-brand flex items-center justify-center mb-5"><FileDown size={22} /></div>
        <h2 id="export-heading" className="font-display text-2xl font-bold">Export workspace</h2>
        <p className="muted text-sm mt-2 leading-relaxed">Download a versioned JSON backup of your saved posts, AI tasks, notifications, brand profile, media references, activity, and theme. Or export posts as a spreadsheet-friendly CSV.</p>
        <div className="flex flex-wrap gap-3 mt-6">
          <button type="button" className="btn-gold px-5 py-3 text-sm inline-flex items-center gap-2" onClick={exportBackup}><Download size={16} /> Download full backup</button>
          <button type="button" className="btn-ghost px-5 py-3 text-sm inline-flex items-center gap-2" onClick={exportCsv}><Download size={16} /> Export posts CSV</button>
        </div>
      </section>
      <section className="panel p-6 sm:p-8" aria-labelledby="import-heading">
        <div className="w-12 h-12 rounded-xl bg-brand/10 border border-brand/30 text-brand flex items-center justify-center mb-5"><FileUp size={22} /></div>
        <h2 id="import-heading" className="font-display text-2xl font-bold">Restore a workspace backup</h2>
        <p className="muted text-sm mt-2 leading-relaxed">Import a PROMORA JSON backup. The file is validated before any local data is changed; imported categories replace their matching browser data.</p>
        <input ref={input} type="file" accept="application/json,.json" className="sr-only" aria-label="Choose PROMORA backup file" onChange={event => void importBackup(event.target.files?.[0])} />
        <button type="button" className="btn-ghost px-5 py-3 text-sm inline-flex items-center gap-2 mt-6" disabled={busy} onClick={() => input.current?.click()}><FileUp size={16} /> {busy ? 'Validating…' : 'Choose backup file'}</button>
        {message && <p role="status" className="mt-4 text-sm muted">{message}</p>}
      </section>
    </div>
    <aside className="panel p-5 mt-5 flex gap-3 items-start">
      <ShieldCheck size={19} className="text-brand shrink-0 mt-0.5" />
      <div><h3 className="font-semibold text-sm">Privacy and workspace scope</h3><p className="muted text-xs mt-1 leading-relaxed">This build stores demo workspace state in this browser. Backups are generated locally and are never uploaded. A hosted Supabase workspace export/import is not available in this build; this page does not claim to transfer account data from the server.</p></div>
    </aside>
    <FileLibrary key={user?.id ?? 'signed-out'} />
    <aside className="mt-3 flex gap-2 items-start px-1 text-xs muted"><AlertTriangle size={14} className="shrink-0 mt-0.5" /> Import replaces only categories present in the selected backup. Exported media entries are references; binary files are not included.</aside>
  </div>;
}
