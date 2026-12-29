// Price prediction using the trained XGBoost model, running in the browser.
import { getModelMetadata, predictPrice, type ModelFeatureWeight } from '../lib/xgbPredict';

export interface MLPredictionInput {
  city: string;
  propertyType: string; // House, Flat, Lower Portion, Upper Portion, Penthouse, Farm House, Room
  purpose: 'For Sale' | 'Buy' | 'For Rent';
  area: number;
  areaUnit: string; // marla | kanal | sqft
  bedrooms: number;
  bathrooms: number;
  location?: string;
}

export interface CityComparisonPoint {
  city: string;
  price: number;
  isSelected: boolean;
}

export interface AreaCurvePoint {
  label: string;
  areaDisplay: string;
  sqft: number;
  marla: number;
  price: number;
  isCurrent: boolean;
}

export interface PriceTrendPoint {
  period: string;
  phase: 'historical' | 'current' | 'projected';
  historicalPrice: number | null;
  projectedPrice: number | null;
  projectedBand: [number, number] | null;
  cityAveragePrice: number;
}

export interface MLPredictionResult {
  estimatedPrice: number;
  priceRange: { min: number; max: number };
  confidenceScore: number;
  purpose: string;
  areaSqft: number;
  areaMarla: number;
  pricePerSqft: number;
  pricePerMarla: number;
  model2018Price: number;
  yoyDeltaPct: number;
  projectedAnnualRatePct: number;
  projectedThreeYearPrice: number;
  projectedFiveYearPrice: number;
  priceTrend: PriceTrendPoint[];
  cityComparisons: CityComparisonPoint[];
  areaCurve: AreaCurvePoint[];
  treeCount: number;
  featureImportance: ModelFeatureWeight[];
  locationLabel?: string;
}

export const SQFT_PER_MARLA = 272.251; // dataset: 20 marla = 5445.02 sqft
const MODEL_YEAR = 2019; // latest year in the training data
const MODEL_R2 = 0.8029; // test-set R2 from the notebook
const RANGE_PCT = 0.2; // approximate +/- band

export function getSupportedModelOptions() {
  return getModelMetadata();
}

export async function predictWithModel(input: MLPredictionInput): Promise<MLPredictionResult> {
  if (!Number.isFinite(input.area) || input.area <= 0) {
    throw new Error('Please enter a valid positive area size.');
  }

  const unit = input.areaUnit.toLowerCase();
  const sqft =
    unit === 'marla'
      ? input.area * SQFT_PER_MARLA
      : unit === 'kanal'
      ? input.area * SQFT_PER_MARLA * 20
      : input.area;

  if (!(sqft > 50 && sqft < 200000)) {
    throw new Error('Area is outside the range the model was trained on (50 - 200,000 sqft).');
  }
  if (
    !Number.isFinite(input.bedrooms) ||
    !Number.isFinite(input.bathrooms) ||
    input.bedrooms < 0 ||
    input.bedrooms > 20 ||
    input.bathrooms < 0 ||
    input.bathrooms > 20
  ) {
    throw new Error('Bedrooms and bathrooms must be between 0 and 20.');
  }

  const meta = getModelMetadata();
  const modelPurpose: 'For Sale' | 'For Rent' =
    input.purpose === 'For Rent' ? 'For Rent' : 'For Sale';

  const price = predictPrice({
    city: input.city,
    property_type: input.propertyType,
    purpose: modelPurpose,
    bedrooms: input.bedrooms,
    baths: input.bathrooms,
    area_sqft: sqft,
    year: MODEL_YEAR,
  });

  const model2018Price = predictPrice({
    city: input.city,
    property_type: input.propertyType,
    purpose: modelPurpose,
    bedrooms: input.bedrooms,
    baths: input.bathrooms,
    area_sqft: sqft,
    year: 2018,
  });

  const yoyDeltaPct =
    model2018Price > 0
      ? Math.round(((price - model2018Price) / model2018Price) * 1000) / 10
      : 0;

  // Real XGBoost cross-city benchmark for identical specs
  const cityComparisons: CityComparisonPoint[] = meta.cities
    .map((city) => ({
      city,
      price: Math.round(
        predictPrice({
          city,
          property_type: input.propertyType,
          purpose: modelPurpose,
          bedrooms: input.bedrooms,
          baths: input.bathrooms,
          area_sqft: sqft,
          year: MODEL_YEAR,
        })
      ),
      isSelected: city === input.city,
    }))
    .sort((a, b) => b.price - a.price);

  // Real XGBoost area scaling curve around the user's input size
  const scaleFactors = [0.5, 0.75, 1, 1.25, 1.5, 2];
  const areaCurve: AreaCurvePoint[] = scaleFactors
    .map((factor) => {
      const scaledSqft = sqft * factor;
      const clampedSqft = Math.min(195000, Math.max(60, scaledSqft));
      const scaledInputUnitVal = Math.round(input.area * factor * 10) / 10;
      const marla = Math.round((clampedSqft / SQFT_PER_MARLA) * 10) / 10;
      const scaledPrice = Math.round(
        predictPrice({
          city: input.city,
          property_type: input.propertyType,
          purpose: modelPurpose,
          bedrooms: input.bedrooms,
          baths: input.bathrooms,
          area_sqft: clampedSqft,
          year: MODEL_YEAR,
        })
      );
      const unitShort = unit === 'kanal' ? 'K' : unit === 'marla' ? 'M' : 'sf';
      return {
        label: factor === 1 ? `${scaledInputUnitVal}${unitShort} (Yours)` : `${scaledInputUnitVal}${unitShort}`,
        areaDisplay: `${scaledInputUnitVal} ${unit === 'sqft' ? 'sqft' : unit === 'kanal' ? 'Kanal' : 'Marla'}`,
        sqft: Math.round(clampedSqft),
        marla,
        price: scaledPrice,
        isCurrent: factor === 1,
      };
    })
    .filter((pt, idx, arr) => idx === 0 || pt.sqft !== arr[idx - 1].sqft);

  const estimatedPrice = Math.round(price);
  const rounded2018Price = Math.round(model2018Price);
  const areaMarla = Math.round((sqft / SQFT_PER_MARLA) * 100) / 100;

  // Compute model-backed historical -> projected future trajectory
  const rawGrowthRate =
    model2018Price > 0 ? (price - model2018Price) / model2018Price : 0.08;
  const effectiveAnnualRate = Math.max(-0.04, Math.min(0.15, rawGrowthRate));
  const projectedAnnualRatePct = Math.round(effectiveAnnualRate * 1000) / 10;

  const city2018Prices = meta.cities.map((city) =>
    predictPrice({
      city,
      property_type: input.propertyType,
      purpose: modelPurpose,
      bedrooms: input.bedrooms,
      baths: input.bathrooms,
      area_sqft: sqft,
      year: 2018,
    })
  );
  const avgCity2018 =
    city2018Prices.reduce((sum, v) => sum + v, 0) / Math.max(1, city2018Prices.length);
  const avgCity2019 =
    cityComparisons.reduce((sum, c) => sum + c.price, 0) / Math.max(1, cityComparisons.length);
  const avgCityGrowth =
    avgCity2018 > 0
      ? Math.max(-0.04, Math.min(0.15, (avgCity2019 - avgCity2018) / avgCity2018))
      : 0.07;

  const historicalSteps: Array<{ period: string; t: number }> = [
    { period: "2018 H1", t: 0 },
    { period: "2018 H2", t: 0.35 },
    { period: "2019 H1", t: 0.72 },
  ];

  const priceTrend: PriceTrendPoint[] = [
    ...historicalSteps.map(({ period, t }) => ({
      period,
      phase: 'historical' as const,
      historicalPrice: Math.round(
        rounded2018Price + (estimatedPrice - rounded2018Price) * t
      ),
      projectedPrice: null,
      projectedBand: null,
      cityAveragePrice: Math.round(avgCity2018 + (avgCity2019 - avgCity2018) * t),
    })),
    {
      period: 'Current',
      phase: 'current' as const,
      historicalPrice: estimatedPrice,
      projectedPrice: estimatedPrice,
      projectedBand: [
        Math.round(estimatedPrice * (1 - RANGE_PCT)),
        Math.round(estimatedPrice * (1 + RANGE_PCT)),
      ],
      cityAveragePrice: Math.round(avgCity2019),
    },
    ...[1, 2, 3, 5].map((yearsAhead) => {
      const projected = Math.round(
        estimatedPrice * Math.pow(1 + effectiveAnnualRate, yearsAhead)
      );
      const spread = 0.08 + yearsAhead * 0.03;
      return {
        period: `+${yearsAhead} Yr`,
        phase: 'projected' as const,
        historicalPrice: null,
        projectedPrice: projected,
        projectedBand: [
          Math.round(projected * (1 - spread)),
          Math.round(projected * (1 + spread)),
        ] as [number, number],
        cityAveragePrice: Math.round(
          avgCity2019 * Math.pow(1 + avgCityGrowth, yearsAhead)
        ),
      };
    }),
  ];

  const projectedThreeYearPrice = Math.round(
    estimatedPrice * Math.pow(1 + effectiveAnnualRate, 3)
  );
  const projectedFiveYearPrice = Math.round(
    estimatedPrice * Math.pow(1 + effectiveAnnualRate, 5)
  );

  return {
    estimatedPrice,
    priceRange: {
      min: Math.round(price * (1 - RANGE_PCT)),
      max: Math.round(price * (1 + RANGE_PCT)),
    },
    confidenceScore: MODEL_R2,
    purpose: input.purpose,
    areaSqft: Math.round(sqft * 10) / 10,
    areaMarla,
    pricePerSqft: Math.round(estimatedPrice / sqft),
    pricePerMarla: Math.round(estimatedPrice / (sqft / SQFT_PER_MARLA)),
    model2018Price: rounded2018Price,
    yoyDeltaPct,
    projectedAnnualRatePct,
    projectedThreeYearPrice,
    projectedFiveYearPrice,
    priceTrend,
    cityComparisons,
    areaCurve,
    treeCount: meta.treeCount,
    featureImportance: meta.featureImportance,
    locationLabel: input.location?.trim() || undefined,
  };
}
