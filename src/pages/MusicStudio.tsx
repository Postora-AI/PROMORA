import { Link } from 'react-router-dom';
import { ArrowLeft, Music2, Sparkles, Video } from 'lucide-react';
import { PageHead } from '../components/ui';

const genres = ['Ambient', 'Cinematic', 'Electronic', 'Hip-hop', 'Jazz', 'Lo-fi', 'Orchestral', 'Pop', 'Rock'];
const moods = ['Calm', 'Energetic', 'Hopeful', 'Dramatic', 'Uplifting', 'Mysterious'];
const instruments = ['Piano', 'Acoustic guitar', 'Synth', 'Strings', 'Drums', 'Bass', 'Flute'];

export default function MusicStudio() {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-6">
      <Link to="/app/video" className="inline-flex items-center gap-2 text-sm muted hover:text-brand"><ArrowLeft size={15} /> Back to Video Studio</Link>
      <PageHead eyebrow="PROMORA MUSIC STUDIO" title="Soundtrack your next story." sub="Plan the sound you want, then use music you own or are licensed to use in Video Studio. Prompt-based music generation is not enabled yet." />
      <div className="panel p-6 sm:p-8 space-y-5">
        <div className="flex items-center gap-3"><span className="w-11 h-11 rounded-xl border border-brand/30 bg-brand/10 text-brand flex items-center justify-center"><Sparkles size={20}/></span><div><h2 className="font-display text-2xl font-bold">Music Generator</h2><p className="text-xs muted">Generator setup preview · generation unavailable</p></div></div>
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm leading-relaxed"><b className="text-amber-400">Not active yet.</b><span className="muted"> PROMORA has not verified a genuinely free, usable and quota-free music-generation model. Generate is intentionally disabled; no placeholder audio will be created and no paid provider will be called.</span></div>
        <label className="block"><span className="label">Describe your soundtrack</span><textarea className="input min-h-24 mt-2" disabled placeholder="Example: Warm, optimistic instrumental for a 30-second product story…" /></label>
        <div className="grid sm:grid-cols-2 gap-4">
          <label><span className="label">Genre</span><select className="input mt-2" disabled defaultValue=""><option value="">Choose a genre</option>{genres.map(x=><option key={x}>{x}</option>)}</select></label>
          <label><span className="label">Mood</span><select className="input mt-2" disabled defaultValue=""><option value="">Choose a mood</option>{moods.map(x=><option key={x}>{x}</option>)}</select></label>
          <label><span className="label">Instruments</span><select className="input mt-2" disabled defaultValue=""><option value="">Choose instruments</option>{instruments.map(x=><option key={x}>{x}</option>)}</select></label>
          <label><span className="label">Tempo (BPM)</span><input className="input mt-2" disabled placeholder="e.g. 100" /></label>
          <label><span className="label">Duration</span><select className="input mt-2" disabled><option>30 seconds</option><option>60 seconds</option><option>90 seconds</option><option>2 minutes</option></select></label>
          <label><span className="label">Vocals</span><select className="input mt-2" disabled><option>Instrumental</option><option>With vocals</option><option>Wordless vocals</option></select></label>
        </div>
        <button type="button" disabled className="btn-ghost w-full py-3 opacity-60 cursor-not-allowed"><Sparkles size={15} className="inline mr-2"/>Music generation is not available yet</button>
      </div>
      <div className="panel p-6 sm:p-8 space-y-3">
        <div className="flex items-center gap-3"><Music2 size={20} className="text-brand"/><h2 className="font-display text-2xl font-bold">Use your own music</h2></div>
        <p className="muted text-sm leading-relaxed">Upload your own audio file directly in Video Studio. You can preview it, adjust background music volume, mute it and include it in Browser Export. Use only audio you created or have permission to use.</p>
        <Link to="/app/video" className="btn-gold inline-flex items-center gap-2 px-5 py-3 text-sm"><Video size={16}/> Open Video Studio <span aria-hidden>→</span></Link>
      </div>
    </div>
  );
}
