import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

test('new user signup carries welcome intent and stores completion in Auth metadata', () => {
  const auth = read('../../src/lib/auth.tsx');
  assert.match(auth, /promora_welcome_completed: false/);
  assert.match(auth, /completeWelcome = useCallback/);
  assert.match(auth, /promora_welcome_completed: true/);
  const page = read('../../src/pages/Auth.tsx');
  assert.match(page, /firstSignup = params\.get\('firstSignup'\) === '1'/);
  assert.match(page, /navigate\(firstSignup \? `\/welcome\?next=/);
});

test('Welcome is an authenticated route with a safe next destination and explicit continue action', () => {
  const app = read('../../src/App.tsx');
  const welcome = read('../../src/pages/Welcome.tsx');
  assert.match(app, /const Welcome = lazy\(\(\) => import\('\.\/pages\/Welcome'\)\)/);
  assert.match(app, /path="\/welcome" element=\{<Welcome \/>\}/);
  assert.match(welcome, /sanitizeNextPath\(params\.get\('next'\)\)/);
  assert.match(welcome, /await completeWelcome\(\)/);
  assert.match(welcome, /Continue to Dashboard/);
  assert.match(welcome, /prefers-reduced-motion/);
});
