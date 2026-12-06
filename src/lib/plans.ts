import { config } from './supabase';

export interface Plan {
  id: 'free' | 'starter' | 'pro' | 'business';
  name: string; tagline: string; popular?: boolean;
  price: { monthly: string; yearly: string };
  credits: number; workspaces: number; accounts: number;
  features: string[]; limits: string[];
}

export const PLANS: Plan[] = [
  {
    id: 'free', name: 'Free', tagline: 'For getting started', credits: 50, workspaces: 1, accounts: 1,
    price: { monthly: '$0', yearly: '$0' },
    features: ['Basic AI content workspace', 'Content calendar', 'Basic scheduling', '1 social account connection'],
    limits: ['50 AI credits / month', '1 workspace', 'Community support'],
  },
  {
    id: 'starter', name: 'Starter', tagline: 'For growing brands', credits: 500, workspaces: 1, accounts: 3,
    price: { monthly: config.prices.starter.monthly, yearly: config.prices.starter.yearly },
    features: ['AI content generation', 'Content calendar & auto-scheduler', 'Basic analytics', 'Up to 3 social accounts'],
    limits: ['500 AI credits / month', '1 workspace'],
  },
  {
    id: 'pro', name: 'Professional', tagline: 'For serious marketers', popular: true, credits: 2500, workspaces: 3, accounts: 10,
    price: { monthly: config.prices.pro.monthly, yearly: config.prices.pro.yearly },
    features: ['Advanced AI automation (AI Agent)', 'Image generation allowance', 'Advanced scheduling & approvals', 'SEO & hashtag intelligence', 'Performance reports'],
    limits: ['2,500 AI credits / month', '3 workspaces', 'Up to 10 social accounts'],
  },
  {
    id: 'business', name: 'Business', tagline: 'For teams & agencies', credits: 10000, workspaces: 10, accounts: 25,
    price: { monthly: config.prices.business.monthly, yearly: config.prices.business.yearly },
    features: ['Multiple workspaces', 'Team collaboration & roles', 'Advanced AI automation', 'Advanced analytics', 'Priority support'],
    limits: ['10,000 AI credits / month', '10 workspaces', 'Up to 25 social accounts'],
  },
];

export const priceLabel = (p: Plan, yearly: boolean) => {
  const v = yearly ? p.price.yearly : p.price.monthly;
  if (v === '$0') return '$0';
  if (!v || v === 'TBD') return 'TBD';
  return v.startsWith('$') ? v : '$' + v;
};
