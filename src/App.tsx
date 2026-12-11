import { Component, Suspense, lazy, type ReactNode } from 'react';
import { Routes, Route, Link, Outlet, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './lib/auth';
import { resolveGuard } from './lib/pure';
import { Loader2 } from 'lucide-react';
import { PublicLayout, AppLayout, AdminLayout, AdminGate } from './components/layouts';
import { Logo, GoldLink } from './components/ui';
import Home from './pages/Home';
import { Features, HowItWorks, Solutions, Pricing, About, Contact, Faq, Legal } from './pages/Public';
import { Login, Signup, AdminLogin, ForgotPassword, ResetPassword, VerifyEmail } from './pages/Auth';
import { Overview, ScheduledPosts, PublishedPosts } from './pages/Dashboard';
import Agent from './pages/Agent';
import CalendarPage from './pages/Calendar';
import { BrandProfile, Notifications, Subscription, Settings, Profile, HelpCenter } from './pages/Workspace';
import { Skeleton } from './components/ui';
import Welcome, { hasSeenWelcome } from './pages/Welcome';

// Route-level code splitting: heavy modules (video engine, studios,
// recharts-backed analytics/admin) load on demand instead of bloating
// the initial bundle. Public/landing and core workspace stay eager.
const VideoStudio = lazy(() => import('./pages/VideoEditor').then((m) => ({ default: m.VideoStudio })));
const ContentStudio = lazy(() => import('./pages/Studios').then((m) => ({ default: m.ContentStudio })));
const ImageStudio = lazy(() => import('./pages/Studios').then((m) => ({ default: m.ImageStudio })));
const SocialAccounts = lazy(() => import('./pages/AccountsAnalytics').then((m) => ({ default: m.SocialAccounts })));
const Analytics = lazy(() => import('./pages/AccountsAnalytics').then((m) => ({ default: m.Analytics })));
const SeoHub = lazy(() => import('./pages/AccountsAnalytics').then((m) => ({ default: m.SeoHub })));
const AdminOverview = lazy(() => import('./pages/Admin').then((m) => ({ default: m.AdminOverview })));
const AdminUsers = lazy(() => import('./pages/Admin').then((m) => ({ default: m.AdminUsers })));
const AdminWorkspaces = lazy(() => import('./pages/Admin').then((m) => ({ default: m.AdminWorkspaces })));
const AdminSubscriptions = lazy(() => import('./pages/Admin').then((m) => ({ default: m.AdminSubscriptions })));
const AdminPlans = lazy(() => import('./pages/Admin').then((m) => ({ default: m.AdminPlans })));
const AdminUsage = lazy(() => import('./pages/Admin').then((m) => ({ default: m.AdminUsage })));
const AdminCredits = lazy(() => import('./pages/Admin').then((m) => ({ default: m.AdminCredits })));
const AdminIntegrations = lazy(() => import('./pages/Admin').then((m) => ({ default: m.AdminIntegrations })));
const AdminLogs = lazy(() => import('./pages/Admin').then((m) => ({ default: m.AdminLogs })));
const AdminFailed = lazy(() => import('./pages/Admin').then((m) => ({ default: m.AdminFailed })));
const AdminHealth = lazy(() => import('./pages/Admin').then((m) => ({ default: m.AdminHealth })));
const AdminSupport = lazy(() => import('./pages/Admin').then((m) => ({ default: m.AdminSupport })));
const AdminAudit = lazy(() => import('./pages/Admin').then((m) => ({ default: m.AdminAudit })));
const AdminSecurity = lazy(() => import('./pages/Admin').then((m) => ({ default: m.AdminSecurity })));

function PageLoading() {
  return (
    <div className="panel p-8" role="status" aria-label="Loading page">
      <Skeleton lines={2} />
      <div className="grid sm:grid-cols-3 gap-4 mt-6">
        <div className="skeleton h-24" /><div className="skeleton h-24" /><div className="skeleton h-24" />
      </div>
      <Skeleton lines={3} className="mt-6" />
    </div>
  );
}

function lazyEl(node: ReactNode): ReactNode {
  return <Suspense fallback={<PageLoading />}>{node}</Suspense>;
}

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
  if (decision === 'redirect-login') {
    const next = encodeURIComponent(loc.pathname + loc.search);
    return <Navigate to={`/login?next=${next}`} replace />;
  }
  if (decision === 'unconfigured-blocked') {
    return <Navigate to="/login" replace />;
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
        <Route path="/admin/login" element={<AdminLogin />} />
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
          <Route path="/app/accounts" element={lazyEl(<SocialAccounts />)} />
          <Route path="/app/content" element={lazyEl(<ContentStudio />)} />
          <Route path="/app/image" element={lazyEl(<ImageStudio />)} />
          <Route path="/app/video" element={lazyEl(<VideoStudio />)} />
          <Route path="/app/calendar" element={<CalendarPage />} />
          <Route path="/app/scheduled" element={<ScheduledPosts />} />
          <Route path="/app/published" element={<PublishedPosts />} />
          <Route path="/app/analytics" element={lazyEl(<Analytics />)} />
          <Route path="/app/seo" element={lazyEl(<SeoHub />)} />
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
            <Route path="/admin" element={lazyEl(<AdminOverview />)} />
            <Route path="/admin/users" element={lazyEl(<AdminUsers />)} />
            <Route path="/admin/workspaces" element={lazyEl(<AdminWorkspaces />)} />
            <Route path="/admin/subscriptions" element={lazyEl(<AdminSubscriptions />)} />
            <Route path="/admin/plans" element={lazyEl(<AdminPlans />)} />
            <Route path="/admin/credits" element={lazyEl(<AdminCredits />)} />
            <Route path="/admin/usage" element={lazyEl(<AdminUsage />)} />
            <Route path="/admin/integrations" element={lazyEl(<AdminIntegrations />)} />
            <Route path="/admin/logs" element={lazyEl(<AdminLogs />)} />
            <Route path="/admin/failed" element={lazyEl(<AdminFailed />)} />
            <Route path="/admin/health" element={lazyEl(<AdminHealth />)} />
            <Route path="/admin/support" element={lazyEl(<AdminSupport />)} />
            <Route path="/admin/audit" element={lazyEl(<AdminAudit />)} />
            <Route path="/admin/security" element={lazyEl(<AdminSecurity />)} />
          </Route>
        </Route>
      </Routes>
    </ErrorBoundary>
  );
}
