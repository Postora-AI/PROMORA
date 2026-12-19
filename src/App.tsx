import { Component, Suspense, lazy, type ReactNode } from 'react';
import { Routes, Route, Link, Outlet, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './lib/auth';
import { resolveGuard } from './lib/pure';
import { Loader2 } from 'lucide-react';
import { PublicLayout, AppLayout, AdminLayout, AdminGate } from './components/layouts';
import { Logo, GoldLink } from './components/ui';
// Route-level code splitting keeps the public landing page lightweight and
// loads workspace/admin modules only when a visitor navigates to those areas.
const Home = lazy(() => import('./pages/Home'));
const { Features, HowItWorks, Solutions, Pricing, About, Contact, Faq, Legal } = {
  Features: lazy(() => import('./pages/Public').then(m => ({ default: m.Features }))),
  HowItWorks: lazy(() => import('./pages/Public').then(m => ({ default: m.HowItWorks }))),
  Solutions: lazy(() => import('./pages/Public').then(m => ({ default: m.Solutions }))),
  Pricing: lazy(() => import('./pages/Public').then(m => ({ default: m.Pricing }))),
  About: lazy(() => import('./pages/Public').then(m => ({ default: m.About }))),
  Contact: lazy(() => import('./pages/Public').then(m => ({ default: m.Contact }))),
  Faq: lazy(() => import('./pages/Public').then(m => ({ default: m.Faq }))),
  Legal: lazy(() => import('./pages/Public').then(m => ({ default: m.Legal }))),
};
const Welcome = lazy(() => import('./pages/Welcome'));
const { Login, Signup, ForgotPassword, ResetPassword, VerifyEmail } = {
  Login: lazy(() => import('./pages/Auth').then(m => ({ default: m.Login }))),
  Signup: lazy(() => import('./pages/Auth').then(m => ({ default: m.Signup }))),
  ForgotPassword: lazy(() => import('./pages/Auth').then(m => ({ default: m.ForgotPassword }))),
  ResetPassword: lazy(() => import('./pages/Auth').then(m => ({ default: m.ResetPassword }))),
  VerifyEmail: lazy(() => import('./pages/Auth').then(m => ({ default: m.VerifyEmail }))),
};
const { Overview, ScheduledPosts, PublishedPosts } = {
  Overview: lazy(() => import('./pages/Dashboard').then(m => ({ default: m.Overview }))),
  ScheduledPosts: lazy(() => import('./pages/Dashboard').then(m => ({ default: m.ScheduledPosts }))),
  PublishedPosts: lazy(() => import('./pages/Dashboard').then(m => ({ default: m.PublishedPosts }))),
};
const Agent = lazy(() => import('./pages/Agent'));
const { ContentStudio, ImageStudio } = {
  ContentStudio: lazy(() => import('./pages/Studios').then(m => ({ default: m.ContentStudio }))),
  ImageStudio: lazy(() => import('./pages/Studios').then(m => ({ default: m.ImageStudio }))),
};
const { VideoStudio } = {
  VideoStudio: lazy(() => import('./pages/VideoEditor').then(m => ({ default: m.VideoStudio }))),
};
const CalendarPage = lazy(() => import('./pages/Calendar'));
const { SocialAccounts, Analytics, SeoHub } = {
  SocialAccounts: lazy(() => import('./pages/AccountsAnalytics').then(m => ({ default: m.SocialAccounts }))),
  Analytics: lazy(() => import('./pages/AccountsAnalytics').then(m => ({ default: m.Analytics }))),
  SeoHub: lazy(() => import('./pages/AccountsAnalytics').then(m => ({ default: m.SeoHub }))),
};
const { BrandProfile, Notifications, Subscription, Settings, Profile, HelpCenter } = {
  BrandProfile: lazy(() => import('./pages/Workspace').then(m => ({ default: m.BrandProfile }))),
  Notifications: lazy(() => import('./pages/Workspace').then(m => ({ default: m.Notifications }))),
  Subscription: lazy(() => import('./pages/Workspace').then(m => ({ default: m.Subscription }))),
  Settings: lazy(() => import('./pages/Workspace').then(m => ({ default: m.Settings }))),
  Profile: lazy(() => import('./pages/Workspace').then(m => ({ default: m.Profile }))),
  HelpCenter: lazy(() => import('./pages/Workspace').then(m => ({ default: m.HelpCenter }))),
};
const {
  AdminOverview, AdminUsers, AdminWorkspaces, AdminSubscriptions, AdminPlans, AdminUsage, AdminCredits,
  AdminIntegrations, AdminLogs, AdminFailed, AdminHealth, AdminSupport, AdminAudit, AdminSecurity,
} = {
  AdminOverview: lazy(() => import('./pages/Admin').then(m => ({ default: m.AdminOverview }))),
  AdminUsers: lazy(() => import('./pages/Admin').then(m => ({ default: m.AdminUsers }))),
  AdminWorkspaces: lazy(() => import('./pages/Admin').then(m => ({ default: m.AdminWorkspaces }))),
  AdminSubscriptions: lazy(() => import('./pages/Admin').then(m => ({ default: m.AdminSubscriptions }))),
  AdminPlans: lazy(() => import('./pages/Admin').then(m => ({ default: m.AdminPlans }))),
  AdminUsage: lazy(() => import('./pages/Admin').then(m => ({ default: m.AdminUsage }))),
  AdminCredits: lazy(() => import('./pages/Admin').then(m => ({ default: m.AdminCredits }))),
  AdminIntegrations: lazy(() => import('./pages/Admin').then(m => ({ default: m.AdminIntegrations }))),
  AdminLogs: lazy(() => import('./pages/Admin').then(m => ({ default: m.AdminLogs }))),
  AdminFailed: lazy(() => import('./pages/Admin').then(m => ({ default: m.AdminFailed }))),
  AdminHealth: lazy(() => import('./pages/Admin').then(m => ({ default: m.AdminHealth }))),
  AdminSupport: lazy(() => import('./pages/Admin').then(m => ({ default: m.AdminSupport }))),
  AdminAudit: lazy(() => import('./pages/Admin').then(m => ({ default: m.AdminAudit }))),
  AdminSecurity: lazy(() => import('./pages/Admin').then(m => ({ default: m.AdminSecurity }))),
};

class ErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() { return { hasError: true }; }
  componentDidCatch(e: unknown) { console.error('PROMORA UI error:', e); }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-4" style={{ background: 'var(--bg)' }}>
          <div className="panel-gold p-8 max-w-md w-full text-center">
            <div className="flex justify-center mb-4"><Logo size={52} withWord={false} /></div>
            <h1 className="font-display text-3xl font-bold mb-3">Something interrupted the experience.</h1>
            <p className="muted text-sm leading-relaxed mb-6">An unexpected error occurred. Your saved demo data is still in this browser.</p>
            <button className="btn-gold px-6 py-3 text-sm" onClick={() => window.location.reload()}>Reload PROMORA</button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function hasSeenWelcome(userId: string): boolean {
  try { return window.localStorage.getItem(`promora:welcome-seen:${userId}`) === 'true'; }
  catch { return false; }
}

function RequireAuth() {
  const { configured, demoEnabled, loading, session } = useAuth();
  const loc = useLocation();
  const decision = resolveGuard({ configured, demoEnabled, loading, hasSession: Boolean(session) });
  if (decision === 'loading') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4" style={{ background: 'var(--bg)' }} role="status" aria-label="Checking your session">
        <Loader2 size={28} className="animate-spin text-brand" />
        <p className="muted text-sm">Checking your session…</p>
      </div>
    );
  }
  if (decision === 'redirect-login') {
    const next = encodeURIComponent(loc.pathname + loc.search);
    return <Navigate to={`/login?next=${next}`} replace />;
  }
  if (decision === 'unconfigured-blocked') {
    return <Navigate to="/login" replace />;
  }
  if (decision === 'allow' && session?.user) {
    const createdAt = Date.parse(session.user.created_at);
    const lastSignInAt = Date.parse(session.user.last_sign_in_at ?? '');
    const freshOAuthSignup = loc.pathname === '/welcome'
      && new URLSearchParams(loc.search).get('new') === '1'
      && Number.isFinite(createdAt) && Number.isFinite(lastSignInAt)
      && Math.abs(lastSignInAt - createdAt) <= 120_000;
    const welcomePending = (session.user.user_metadata?.promora_welcome_completed === false || freshOAuthSignup)
      && !hasSeenWelcome(session.user.id);
    if (welcomePending && loc.pathname !== '/welcome') return <Navigate to="/welcome" replace />;
    if (!welcomePending && loc.pathname === '/welcome') return <Navigate to="/app" replace />;
  }
  return <Outlet />;
}


function NotFound() {
  return (
    <div className="max-w-3xl mx-auto px-4 py-24 text-center">
      <p className="eyebrow mb-3">404</p>
      <h1 className="font-display text-3xl font-bold mb-4">This page is <span className="gold-text">off the record.</span></h1>
      <p className="muted mb-8">The page you’re looking for doesn’t exist — or has been moved by your agent.</p>
      <div className="flex justify-center gap-3 flex-wrap">
        <GoldLink to="/">Back to Home</GoldLink>
        <Link to="/app" className="btn-ghost px-6 py-3 text-sm">Open Workspace</Link>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <Suspense fallback={
        <div className="min-h-screen flex items-center justify-center p-6" style={{ background: 'var(--bg)' }} role="status" aria-label="Loading page">
          <Loader2 size={28} className="animate-spin text-brand" />
        </div>
      }>
      <Routes>
        {/* Public */}
        <Route element={<PublicLayout />}>
          <Route path="/" element={<Home />} />
          <Route path="/features" element={<Features />} />
          <Route path="/how-it-works" element={<HowItWorks />} />
          <Route path="/solutions" element={<Solutions />} />
          <Route path="/pricing" element={<Pricing />} />
          <Route path="/about" element={<About />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/faq" element={<Faq />} />
          <Route path="/privacy" element={<Legal kind="privacy" />} />
          <Route path="/terms" element={<Legal kind="terms" />} />
          <Route path="/cookies" element={<Legal kind="cookies" />} />
          <Route path="*" element={<NotFound />} />
        </Route>

        {/* Auth */}
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
          <Route path="/register" element={<Signup />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/verify-email" element={<VerifyEmail />} />

        {/* User workspace — protected when Supabase is configured */}
        <Route element={<RequireAuth />}>
        <Route path="/welcome" element={<Welcome />} />
        <Route element={<AppLayout />}>
          <Route path="/app" element={<Overview />} />
          <Route path="/app/agent" element={<Agent />} />
          <Route path="/app/accounts" element={<SocialAccounts />} />
          <Route path="/app/content" element={<ContentStudio />} />
          <Route path="/app/image" element={<ImageStudio />} />
          <Route path="/app/video" element={<VideoStudio />} />
          <Route path="/app/calendar" element={<CalendarPage />} />
          <Route path="/app/scheduled" element={<ScheduledPosts />} />
          <Route path="/app/published" element={<PublishedPosts />} />
          <Route path="/app/analytics" element={<Analytics />} />
          <Route path="/app/seo" element={<SeoHub />} />
          <Route path="/app/brand" element={<BrandProfile />} />
          <Route path="/app/notifications" element={<Notifications />} />
          <Route path="/app/subscription" element={<Subscription />} />
          <Route path="/app/settings" element={<Settings />} />
          <Route path="/app/profile" element={<Profile />} />
          <Route path="/app/help" element={<HelpCenter />} />
        </Route>
        </Route>

        {/* Admin (role-guarded in production; demo gate here) */}
        <Route element={<AdminGate />}>
          <Route element={<AdminLayout />}>
            <Route path="/admin" element={<AdminOverview />} />
            <Route path="/admin/users" element={<AdminUsers />} />
            <Route path="/admin/workspaces" element={<AdminWorkspaces />} />
            <Route path="/admin/subscriptions" element={<AdminSubscriptions />} />
            <Route path="/admin/plans" element={<AdminPlans />} />
            <Route path="/admin/credits" element={<AdminCredits />} />
            <Route path="/admin/usage" element={<AdminUsage />} />
            <Route path="/admin/integrations" element={<AdminIntegrations />} />
            <Route path="/admin/logs" element={<AdminLogs />} />
            <Route path="/admin/failed" element={<AdminFailed />} />
            <Route path="/admin/health" element={<AdminHealth />} />
            <Route path="/admin/support" element={<AdminSupport />} />
            <Route path="/admin/audit" element={<AdminAudit />} />
            <Route path="/admin/security" element={<AdminSecurity />} />
          </Route>
        </Route>
      </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}
