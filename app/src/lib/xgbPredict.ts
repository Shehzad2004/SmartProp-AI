// Runs the trained XGBoost model fully in the browser (no Python / backend).
// The model is stored as plain text in src/model/model.txt (JSON inside).
import modelText from '../model/model.txt?raw';

interface Tree {
  f: number[];
  c: number[];
  l: number[];
  r: number[];
  d: number[];
}

interface ModelFile {
  baseScore: number;
  features: string[];
  encoders: Record<string, Record<string, number>>;
  trees: Tree[];
}

export interface ModelFeatureWeight {
  feature: string;
  label: string;
  splits: number;
  sharePct: number;
}

export interface ModelMetadata {
  features: string[];
  cities: string[];
  propertyTypes: string[];
  purposes: string[];
  treeCount: number;
  featureImportance: ModelFeatureWeight[];
}

const FEATURE_LABELS: Record<string, string> = {
  area_sqft: 'Area (Sq. Ft.)',
  bedrooms: 'Bedrooms',
  baths: 'Bathrooms',
  city: 'City',
  property_type: 'Property Type',
  year: 'Listing Year',
  purpose: 'Listing Purpose',
};

let model: ModelFile | null = null;
let cachedMetadata: ModelMetadata | null = null;

function getModel(): ModelFile {
  if (!model) model = JSON.parse(modelText) as ModelFile;
  return model;
}

export function getModelMetadata(): ModelMetadata {
  if (cachedMetadata) return cachedMetadata;
  const m = getModel();

  const splitCounts: Record<string, number> = {};
  let totalSplits = 0;
  for (const t of m.trees) {
    for (let i = 0; i < t.l.length; i++) {
      if (t.l[i] !== -1) {
        const featName = m.features[t.f[i]];
        splitCounts[featName] = (splitCounts[featName] || 0) + 1;
        totalSplits += 1;
      }
    }
  }

  const featureImportance: ModelFeatureWeight[] = m.features
    .map((feature) => {
      const splits = splitCounts[feature] || 0;
      return {
        feature,
        label: FEATURE_LABELS[feature] || feature,
        splits,
        sharePct: totalSplits > 0 ? Math.round((splits / totalSplits) * 1000) / 10 : 0,
      };
    })
    .sort((a, b) => b.splits - a.splits);

  cachedMetadata = {
    features: [...m.features],
    cities: Object.keys(m.encoders.city || {}),
    propertyTypes: Object.keys(m.encoders.property_type || {}),
    purposes: Object.keys(m.encoders.purpose || {}),
    treeCount: m.trees.length,
    featureImportance,
  };

  return cachedMetadata;
}

function runTree(t: Tree, x: Float32Array): number {
  let n = 0;
  while (t.l[n] !== -1) {
    const v = x[t.f[n]];
    n = Number.isNaN(v)
      ? t.d[n]
        ? t.l[n]
        : t.r[n]
      : v < Math.fround(t.c[n])
      ? t.l[n]
      : t.r[n]; // XGBoost: left if value < threshold
  }
  return t.c[n]; // leaf value is stored in split_conditions
}

/** Predicted price in PKR (the model was trained on log1p(price), so expm1 undoes it). */
export function predictPrice(input: Record<string, string | number>): number {
  const m = getModel();
  const x = new Float32Array(m.features.length);
  m.features.forEach((name, i) => {
    const enc = m.encoders[name];
    if (enc) {
      if (!(String(input[name]) in enc)) throw new Error(`Unsupported ${name}: ${input[name]}`);
      x[i] = enc[String(input[name])];
    } else {
      x[i] = Number(input[name]);
    }
  });
  let margin = m.baseScore;
  for (const t of m.trees) margin += runTree(t, x);
  return Math.expm1(margin);
}
