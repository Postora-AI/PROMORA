// Regression tests for the Supabase email-verification lifecycle.
// These are source-contract tests; live delivery still requires staging credentials
// and a configured SMTP provider and is intentionally not represented as passing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('signup requires Supabase confirmation and uses the application callback', () => {
  const auth = read('../../src/lib/auth.tsx');
  assert.match(auth, /supabase\.auth\.signUp\(/);
  assert.match(auth, /emailRedirectTo: `\$\{config\.siteUrl\}\/auth\/callback`/);
  assert.match(auth, /needsEmailConfirm: !data\.session/);
  assert.doesNotMatch(auth, /email_confirm:\s*false|confirm_email:\s*false/i);
});

test('resend is a signup verification request with the same callback', () => {
  const auth = read('../../src/lib/auth.tsx');
  assert.match(auth, /supabase\.auth\.resend\(\{\s*type:\s*'signup'/);
  assert.match(auth, /supabase\.auth\.resend\(\{\s*type:\s*'signup',\s*email,\s*options:\s*\{\s*emailRedirectTo: `\$\{config\.siteUrl\}\/auth\/callback`\s*\}\s*\}\)/s);
});

test('signup reports the Supabase email quota clearly instead of inviting repeated submissions', () => {
  const page = read('../../src/pages/Auth.tsx');
  assert.match(page, /const isEmailRateLimitError = \(error: string\)/);
  assert.match(page, /if \(error\) return f\.setError\(isEmailRateLimitError\(error\) \? EMAIL_RATE_LIMIT_MESSAGE : error\)/);
  assert.match(page, /Do not keep retrying signup or resend/);
});

test('signup routes users to verification and carries the email without a query string', () => {
  const page = read('../../src/pages/Auth.tsx');
  assert.match(page, /navigate\('\/verify-email', \{ replace: true, state: \{ email \} \}\)/);
  assert.match(page, /const location = useLocation\(\)/);
  assert.match(page, /location\.state\?\.email === 'string'/);
});

test('verification UI prevents rapid duplicate resend requests', () => {
  const page = read('../../src/pages/Auth.tsx');
  assert.match(page, /const \[cooldown, setCooldown\] = useState\(0\)/);
  assert.match(page, /if \(f\.busy \|\| cooldown > 0\) return/);
  assert.match(page, /setCooldown\(60\)/);
  assert.match(page, /disabled=\{f\.busy \|\| cooldown > 0\}/);
});

test('rate-limit errors are distinguished from generic resend failures', () => {
  const page = read('../../src/pages/Auth.tsx');
  assert.match(page, /normalized\.includes\('rate limit'\)/);
  assert.match(page, /normalized\.includes\('over_email_send_rate_limit'\)/);
  assert.match(page, /Do not keep retrying/);
});

test('callback route is registered and displays a verified-session outcome', () => {
  const app = read('../../src/App.tsx');
  const page = read('../../src/pages/Auth.tsx');
  assert.match(app, /auth\/callback/);
  assert.match(page, /export function AuthCallback\(\)/);
  assert.match(page, /Email verified/);
  assert.match(page, /Your email is verified\./);
});

test('callback only claims email verification for a successful signup callback with a confirmed Supabase session', () => {
  const page = read('../../src/pages/Auth.tsx');
  assert.ok(page.includes("const hasSignupCallback = callbackType === 'signup';"));
  assert.ok(page.includes("const emailVerified = hasSignupCallback && Boolean(auth.session?.user.email_confirmed_at) && !providerError;"));
  assert.ok(page.includes("A session exists, but this URL did not contain a successful signup-confirmation result."));
  assert.ok(page.includes("title={auth.loading ? 'Verifying your email' : emailVerified ? 'Email verified'"));
  assert.ok(!page.includes("auth.loading ? 'Verifying your email' : auth.session ? 'Email verified'"));
});

test('callback reads Supabase verification errors from both query parameters and URL fragments', () => {
  const page = read('../../src/pages/Auth.tsx');
  assert.ok(page.includes("const queryParams = new URLSearchParams(location.search);"));
  assert.ok(page.includes("const hashParams = new URLSearchParams(location.hash.replace(/^#/, ''));"));
  assert.ok(page.includes("hashParams.get('error_description')"));
  assert.ok(page.includes("hashParams.get('error')"));
});
test('auth callback client is configured to detect Supabase URL sessions', () => {
  const client = read('../../src/lib/supabase.ts');
  assert.match(client, /detectSessionInUrl:\s*true/);
  assert.match(client, /persistSession:\s*true/);
});

test('configured site URL is normalized and used as the callback origin', () => {
  const client = read('../../src/lib/supabase.ts');
  assert.match(client, /const configuredSiteUrl = .*trim\(\)\.replace/);
  assert.match(client, /siteUrl: configuredSiteUrl \|\| \(typeof window !== 'undefined' \? window\.location\.origin : ''\)/);
});

test('login, signup, and resend convert thrown Auth/network failures into returned errors', () => {
  const auth = read('../../src/lib/auth.tsx');
  assert.match(auth, /const authErrorMessage = \(e: unknown\)/);
  assert.match(auth, /Please verify your email address before logging in/);
  assert.match(auth, /signInWithPassword\(\{ email, password \}\);[\s\S]*?catch \(e\)/);
  assert.match(auth, /supabase\.auth\.signUp\([\s\S]*?catch \(e\)/);
  assert.match(auth, /supabase\.auth\.resend\([\s\S]*?catch \(e\)/);
  assert.match(auth, /e\.code === 'email_not_confirmed'/);
});

test('login and signup handlers ignore duplicate submissions while busy', () => {
  const page = read('../../src/pages/Auth.tsx');
  assert.match(page, /export function Login\(\)[\s\S]*?if \(f\.busy\) return/);
  assert.match(page, /export function Signup\(\)[\s\S]*?if \(f\.busy\) return/);
});

test('Google and Apple OAuth convert thrown provider/network failures into returned errors', () => {
  const auth = read('../../src/lib/auth.tsx');
  assert.match(auth, /provider: 'google',[\s\S]*?catch \(e\)/);
  assert.match(auth, /provider: 'apple',[\s\S]*?catch \(e\)/);
  assert.match(auth, /signInWithGoogle = useCallback[\s\S]*?authErrorMessage\(e\)/);
  assert.match(auth, /signInWithApple = useCallback[\s\S]*?authErrorMessage\(e\)/);
});


test('password reset request and password update convert thrown Auth/network failures into returned errors', () => {
  const auth = read('../../src/lib/auth.tsx');
  assert.match(auth, /resetPasswordForEmail\(email,[\s\S]*?catch \(e\)/);
  assert.match(auth, /updateUser\(\{ password \}\)[\s\S]*?catch \(e\)/);
  assert.match(auth, /sendPasswordReset = useCallback[\s\S]*?authErrorMessage\(e\)/);
  assert.match(auth, /updatePassword = useCallback[\s\S]*?authErrorMessage\(e\)/);
});

test('forgot-password and reset-password forms ignore duplicate submissions while busy', () => {
  const page = read('../../src/pages/Auth.tsx');
  assert.match(page, /export function ForgotPassword\(\)[\s\S]*?if \(f\.busy\) return/);
  assert.match(page, /export function ResetPassword\(\)[\s\S]*?if \(f\.busy\) return/);
});


test('all login screens prevent duplicate OAuth attempts while an auth request is busy', () => {
  const page = read('../../src/pages/Auth.tsx');
  assert.equal((page.match(/const google = async \(\) => \{ if \(f\.busy\) return;/g) || []).length, 3);
  assert.equal((page.match(/const apple = async \(\) => \{ if \(f\.busy\) return;/g) || []).length, 3);
  assert.equal((page.match(/disabled=\{f\.busy\} onClick=\{google\}/g) || []).length, 3);
  assert.equal((page.match(/disabled=\{f\.busy\} onClick=\{apple\}/g) || []).length, 3);
});

test('admin login email form ignores duplicate submissions while busy', () => {
  const page = read('../../src/pages/Auth.tsx');
  assert.match(page, /export function AdminLogin\(\)[\s\S]*?if \(f\.busy\) return/);
});


test('expired or already-used verification links never display a false success and offer a fresh link', () => {
  const page = read('../../src/pages/Auth.tsx');
  assert.match(page, /const emailVerified = hasSignupCallback && Boolean\(auth\.session\?\.user\.email_confirmed_at\) && !providerError/);
  assert.match(page, /The link may have expired, already been used, or returned an error/);
  assert.match(page, /<Link to="\/verify-email" className="text-brand font-bold">Resend verification email<\/Link>/);
});

test('verification callback errors from Supabase block the success state even when a session exists', () => {
  const page = read('../../src/pages/Auth.tsx');
  assert.match(page, /const providerError = queryParams\.get\('error_description'\) \|\| queryParams\.get\('error'\)[\s\S]*?hashParams\.get\('error_description'\)[\s\S]*?hashParams\.get\('error'\)/);
  assert.match(page, /emailVerified = hasSignupCallback[\s\S]*?!providerError/);
  assert.match(page, /A session exists, but this URL did not contain a successful signup-confirmation result/);
});
