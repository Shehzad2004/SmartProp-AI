export interface HistoricalTrendPoint {
  month: string;
  estimatedValue: number;
  neighborhoodAvg: number;
  pricePerMarla: number;
}

export interface PricePredictionResult {
  estimatedPrice: number;
  priceRange: { min: number; max: number };
  confidenceScore: number;
  marketInsights: string;
  isOverpriced: boolean;
  annualGrowthRate: number;
  historicalTrends: HistoricalTrendPoint[];
}

export interface DocumentAnalysisResult {
  legalityScore: number;
  status: string;
  analysis: string;
  recommendations: string[];
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const rawText = await response.text().catch(() => '');
  let payload: Record<string, unknown> = {};
  if (rawText) {
    try {
      payload = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      payload = {};
    }
  }

  if (!response.ok) {
    const nestedError =
      payload.error && typeof payload.error === 'object'
        ? (payload.error as { message?: string }).message
        : undefined;
    const message =
      (typeof payload.error === 'string' && payload.error) ||
      nestedError ||
      (typeof payload.message === 'string' && payload.message) ||
      `Request failed with status ${response.status}`;
    throw new Error(message);
  }
  return payload as T;
}

export async function predictPropertyPrice(details: {
  location: string;
  city?: string;
  area: number;
  areaUnit: string;
  bedrooms: number;
  bathrooms: number;
  type: string;
}): Promise<PricePredictionResult> {
  return postJson<PricePredictionResult>('/api/gemini/predict-price', details);
}

export async function generateVirtualTourData(details: {
  title: string;
  location: string;
  city: string;
  images?: string[];
}) {
  const data = await postJson<{ nodes: any[] }>('/api/gemini/virtual-tour', details);
  return data.nodes;
}

export async function chatWithAssistant(message: string, history: Array<{ role: string; parts: Array<{ text: string }> }>) {
  const data = await postJson<{ reply: string }>('/api/gemini/chat', { message, history });
  return data.reply;
}

export async function analyzePurchaseDocument(documentType: string, docText: string): Promise<DocumentAnalysisResult> {
  return postJson<DocumentAnalysisResult>('/api/gemini/analyze-document', {
    documentType,
    docText,
  });
}
