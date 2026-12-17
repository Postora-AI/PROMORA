import { Component, Suspense, lazy, type ReactNode } from 'react';
import { Routes, Route, Link, Outlet, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './lib/auth';
import { resolveGuard } from './lib/pure';
import { Loader2 } from 'lucide-react';
import { PublicLayout, AppLayout, AdminLayout, AdminGate } from './components/layouts';
import { Logo, GoldLink } from './components/ui';
import { Skeleton } from './components/ui';

// Route-level code splitting: heavy modules (video engine, studios,
// recharts-backed analytics/admin) load on demand instead of bloating
// the initial bundle. Public/landing and core workspace stay eager.

const Home = lazy(() => import('./pages/Home'));
const ProductTour = lazy(() => import('./pages/ProductTour'));
const MusicStudio = lazy(() => import('./pages/MusicStudio'));
const Features = lazy(() => import('./pages/Public').then((m) => ({ default: m.Features })));
const HowItWorks = lazy(() => import('./pages/Public').then((m) => ({ default: m.HowItWorks })));
const Solutions = lazy(() => import('./pages/Public').then((m) => ({ default: m.Solutions })));
const Pricing = lazy(() => import('./pages/Public').then((m) => ({ default: m.Pricing })));
const About = lazy(() => import('./pages/Public').then((m) => ({ default: m.About })));
const Contact = lazy(() => import('./pages/Public').then((m) => ({ default: m.Contact })));
const Faq = lazy(() => import('./pages/Public').then((m) => ({ default: m.Faq })));
const Legal = lazy(() => import('./pages/Public').then((m) => ({ default: m.Legal })));
const Login = lazy(() => import('./pages/Auth').then((m) => ({ default: m.Login })));
const Signup = lazy(() => import('./pages/Auth').then((m) => ({ default: m.Signup })));
const AdminLogin = lazy(() => import('./pages/Auth').then((m) => ({ default: m.AdminLogin })));
const ForgotPassword = lazy(() => import('./pages/Auth').then((m) => ({ default: m.ForgotPassword })));
const ResetPassword = lazy(() => import('./pages/Auth').then((m) => ({ default: m.ResetPassword })));
const VerifyEmail = lazy(() => import('./pages/Auth').then((m) => ({ default: m.VerifyEmail })));
const AuthCallback = lazy(() => import('./pages/Auth').then((m) => ({ default: m.AuthCallback })));
const Overview = lazy(() => import('./pages/Dashboard').then((m) => ({ default: m.Overview })));
const ScheduledPosts = lazy(() => import('./pages/Dashboard').then((m) => ({ default: m.ScheduledPosts })));
const PublishedPosts = lazy(() => import('./pages/Dashboard').then((m) => ({ default: m.PublishedPosts })));
const DraftPosts = lazy(() => import('./pages/Dashboard').then((m) => ({ default: m.DraftPosts })));
const Agent = lazy(() => import('./pages/Agent'));
const CalendarPage = lazy(() => import('./pages/Calendar'));
const BrandProfile = lazy(() => import('./pages/Workspace').then((m) => ({ default: m.BrandProfile })));
const Notifications = lazy(() => import('./pages/Workspace').then((m) => ({ default: m.Notifications })));
const Subscription = lazy(() => import('./pages/Workspace').then((m) => ({ default: m.Subscription })));
const Settings = lazy(() => import('./pages/Workspace').then((m) => ({ default: m.Settings })));
const Profile = lazy(() => import('./pages/Workspace').then((m) => ({ default: m.Profile })));
const HelpCenter = lazy(() => import('./pages/Workspace').then((m) => ({ default: m.HelpCenter })));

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
          <Route path="/" element={lazyEl(<Home />)} />
          <Route path="/product-tour" element={lazyEl(<ProductTour />)} />
          <Route path="/features" element={lazyEl(<Features />)} />
          <Route path="/how-it-works" element={lazyEl(<HowItWorks />)} />
          <Route path="/solutions" element={lazyEl(<Solutions />)} />
          <Route path="/pricing" element={lazyEl(<Pricing />)} />
          <Route path="/about" element={lazyEl(<About />)} />
          <Route path="/contact" element={lazyEl(<Contact />)} />
          <Route path="/faq" element={lazyEl(<Faq />)} />
          <Route path="/privacy" element={lazyEl(<Legal kind="privacy" />)} />
          <Route path="/terms" element={lazyEl(<Legal kind="terms" />)} />
          <Route path="/cookies" element={lazyEl(<Legal kind="cookies" />)} />
          <Route path="*" element={<NotFound />} />
        </Route>

        {/* Auth */}
        <Route path="/login" element={lazyEl(<Login />)} />
        <Route path="/admin/login" element={lazyEl(<AdminLogin />)} />
        <Route path="/signup" element={lazyEl(<Signup />)} />
          <Route path="/register" element={lazyEl(<Signup />)} />
        <Route path="/forgot-password" element={lazyEl(<ForgotPassword />)} />
        <Route path="/reset-password" element={lazyEl(<ResetPassword />)} />
        <Route path="/verify-email" element={lazyEl(<VerifyEmail />)} />
        <Route path="/auth/callback" element={lazyEl(<AuthCallback />)} />

        {/* User workspace — protected when Supabase is configured */}
        <Route element={<RequireAuth />}>
        <Route element={<AppLayout />}>
          <Route path="/app" element={lazyEl(<Overview />)} />
          <Route path="/app/agent" element={lazyEl(<Agent />)} />
          <Route path="/app/accounts" element={lazyEl(<SocialAccounts />)} />
          <Route path="/app/content" element={lazyEl(<ContentStudio />)} />
          <Route path="/app/image" element={lazyEl(<ImageStudio />)} />
          <Route path="/app/video" element={lazyEl(<VideoStudio />)} />
          <Route path="/app/music" element={lazyEl(<MusicStudio />)} />
          <Route path="/app/calendar" element={lazyEl(<CalendarPage />)} />
          <Route path="/app/scheduled" element={lazyEl(<ScheduledPosts />)} />
          <Route path="/app/drafts" element={lazyEl(<DraftPosts />)} />
          <Route path="/app/published" element={lazyEl(<PublishedPosts />)} />
          <Route path="/app/analytics" element={lazyEl(<Analytics />)} />
          <Route path="/app/seo" element={lazyEl(<SeoHub />)} />
          <Route path="/app/brand" element={lazyEl(<BrandProfile />)} />
          <Route path="/app/notifications" element={lazyEl(<Notifications />)} />
          <Route path="/app/subscription" element={lazyEl(<Subscription />)} />
          <Route path="/app/settings" element={lazyEl(<Settings />)} />
          <Route path="/app/profile" element={lazyEl(<Profile />)} />
          <Route path="/app/help" element={lazyEl(<HelpCenter />)} />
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
