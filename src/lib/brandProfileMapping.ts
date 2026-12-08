export interface BrandProfileValues {
  name: string;
  website: string;
  industry: string;
  description: string;
  audience: string;
  location: string;
  language: string;
  tone: string;
  colors: string;
  products: string;
  objectives: string;
  preferences: string;
}

export interface BrandProfileRowValues {
  business_name: string | null;
  website: string | null;
  industry: string | null;
  description: string | null;
  target_audience: string | null;
  location: string | null;
  preferred_language: string | null;
  brand_tone: string | null;
  brand_colors: string | null;
  products_services: string | null;
  marketing_objectives: string | null;
  content_preferences: string | null;
}

export function mapBrandProfileRow(row: BrandProfileRowValues, fallback: BrandProfileValues): BrandProfileValues {
  return {
    name: row.business_name ?? fallback.name,
    website: row.website ?? fallback.website,
    industry: row.industry ?? fallback.industry,
    description: row.description ?? fallback.description,
    audience: row.target_audience ?? fallback.audience,
    location: row.location ?? fallback.location,
    language: row.preferred_language ?? fallback.language,
    tone: row.brand_tone ?? fallback.tone,
    colors: row.brand_colors ?? fallback.colors,
    products: row.products_services ?? fallback.products,
    objectives: row.marketing_objectives ?? fallback.objectives,
    preferences: row.content_preferences ?? fallback.preferences,
  };
}

export function toBrandProfilePayload(workspaceId: string, brand: BrandProfileValues) {
  return {
    workspace_id: workspaceId,
    business_name: brand.name,
    website: brand.website,
    industry: brand.industry,
    description: brand.description,
    target_audience: brand.audience,
    location: brand.location,
    preferred_language: brand.language,
    brand_tone: brand.tone,
    brand_colors: brand.colors,
    products_services: brand.products,
    marketing_objectives: brand.objectives,
    content_preferences: brand.preferences,
  };
}
