import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = 'gemini-4-hydrogen';

function getAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error('GEMINI_API_KEY is not configured. Please add it in the Settings > Secrets panel.');
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractApiErrorDetails(error: unknown, fallbackMessage: string): {
  status: number;
  message: string;
} {
  const errObj = error as { statusCode?: number; status?: number; message?: string };
  let status = errObj?.statusCode || errObj?.status || 500;
  let message = errObj?.message || fallbackMessage;
  let apiStatus = '';

  if (typeof message === 'string' && message.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(message) as {
        error?: { code?: number; message?: string; status?: string };
        message?: string;
      };
      if (parsed?.error?.code && Number.isFinite(parsed.error.code)) {
        status = parsed.error.code;
      }
      if (parsed?.error?.status) {
        apiStatus = parsed.error.status;
      }
      if (parsed?.error?.message) {
        message = parsed.error.message;
      } else if (parsed?.message) {
        message = parsed.message;
      }
    } catch {
      // Keep original message if not valid JSON
    }
  }

  if (
    status === 403 ||
    apiStatus === 'PERMISSION_DENIED' ||
    /free tier is not available|permission_denied/i.test(message)
  ) {
    status = 403;
    message =
      'Gemini API access requires a billing-enabled API key for this project. Please select a paid API key or check your key in Settings > Secrets.';
  } else if (status === 400 && /api key not valid|api_key_invalid/i.test(message)) {
    message = 'The configured Gemini API key is invalid. Please update it in Settings > Secrets.';
  } else if (status === 429 || apiStatus === 'RESOURCE_EXHAUSTED') {
    status = 429;
    message =
      'Gemini API quota exceeded. Please try again shortly or verify your billing-enabled API key in Settings > Secrets.';
  }

  return {
    status: status >= 400 && status < 600 ? status : 500,
    message,
  };
}

function sendApiError(res: Response, error: unknown, fallbackMessage: string) {
  console.error('Gemini API route error:', error);
  const { status, message } = extractApiErrorDetails(error, fallbackMessage);
  res.status(status).json({ error: message });
}

async function callWithRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (error) {
      const { status } = extractApiErrorDetails(error, '');
      const isTransient = status === 429 || status === 503 || status === 504;
      if (!isTransient || attempt >= maxRetries) {
        throw error;
      }
      const delayMs = 500 * Math.pow(2, attempt);
      attempt += 1;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

const TOUR_ROOM_VISUALS: Record<string, { image: string; aspectRatio: number }> = {
  living: {
    image: 'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&q=80&w=2000',
    aspectRatio: 2.2,
  },
  bedroom: {
    image: 'https://images.unsplash.com/photo-1616594039964-ae9021a400a0?auto=format&fit=crop&q=80&w=2000',
    aspectRatio: 2.1,
  },
  pool: {
    image: 'https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&q=80&w=2000',
    aspectRatio: 2.3,
  },
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // 1. Property Price Prediction
  app.post('/api/gemini/predict-price', async (req: Request, res: Response) => {
    try {
      const { location, city, area, areaUnit, bedrooms, bathrooms, type } = req.body ?? {};
      if (typeof location !== 'string' || !location.trim()) {
        res.status(400).json({ error: 'Location is required for price prediction.' });
        return;
      }
      const numericArea = Number(area);
      if (!Number.isFinite(numericArea) || numericArea <= 0) {
        res.status(400).json({ error: 'Area must be a positive number.' });
        return;
      }

      const ai = getAIClient();
      const safeCity = typeof city === 'string' && city.trim() ? city.trim() : 'Pakistan';
      const safeAreaUnit = typeof areaUnit === 'string' && areaUnit.trim() ? areaUnit.trim() : 'marla';
      const safeType = typeof type === 'string' && type.trim() ? type.trim() : 'house';
      const safeBedrooms = Number.isFinite(Number(bedrooms)) ? Number(bedrooms) : 0;
      const safeBathrooms = Number.isFinite(Number(bathrooms)) ? Number(bathrooms) : 0;

      const currentMonthLabel = new Date().toLocaleDateString('en-US', {
        month: 'short',
        year: 'numeric',
      });

      const prompt = `
As a real estate market analyst in Pakistan (current month: ${currentMonthLabel}), predict the fair market price range in PKR and reconstruct a realistic 12-month historical price trend for this specific neighborhood and property:
- Neighborhood / Sector: ${location.trim().slice(0, 120)}
- City: ${safeCity.slice(0, 60)}
- Area: ${numericArea} ${safeAreaUnit.slice(0, 20)}
- Type: ${safeType.slice(0, 40)}
- Bedrooms: ${safeBedrooms}
- Bathrooms: ${safeBathrooms}

Requirements:
1. Provide estimatedPrice (PKR), realistic priceRange { min, max }, confidenceScore (0 to 1), concise marketInsights tailored to ${location.trim().slice(0, 120)}, ${safeCity.slice(0, 60)}, isOverpriced (boolean), and annualGrowthRate (percentage number, e.g., 9.4 for +9.4% YoY).
2. Provide historicalTrends: an ordered array of exactly 12 monthly data points ending in ${currentMonthLabel} (chronological from oldest to newest, using short labels like "May '25", "Jun '25", ...). For each month, include:
   - month: short month/year label
   - estimatedValue: estimated PKR value of this specific property size/type in ${location.trim().slice(0, 120)} during that month (the final month should align closely with estimatedPrice)
   - neighborhoodAvg: average PKR price of comparable ${safeType.slice(0, 40)} listings in ${location.trim().slice(0, 120)}, ${safeCity.slice(0, 60)} during that month
   - pricePerMarla: prevailing PKR price per marla in ${location.trim().slice(0, 120)}, ${safeCity.slice(0, 60)} during that month
      `.trim();

      const response = await callWithRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                estimatedPrice: { type: Type.NUMBER },
                priceRange: {
                  type: Type.OBJECT,
                  properties: {
                    min: { type: Type.NUMBER },
                    max: { type: Type.NUMBER },
                  },
                  required: ['min', 'max'],
                },
                confidenceScore: { type: Type.NUMBER },
                marketInsights: { type: Type.STRING },
                isOverpriced: { type: Type.BOOLEAN },
                annualGrowthRate: { type: Type.NUMBER },
                historicalTrends: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      month: { type: Type.STRING },
                      estimatedValue: { type: Type.NUMBER },
                      neighborhoodAvg: { type: Type.NUMBER },
                      pricePerMarla: { type: Type.NUMBER },
                    },
                    required: ['month', 'estimatedValue', 'neighborhoodAvg', 'pricePerMarla'],
                  },
                },
              },
              required: [
                'estimatedPrice',
                'priceRange',
                'confidenceScore',
                'marketInsights',
                'isOverpriced',
                'annualGrowthRate',
                'historicalTrends',
              ],
            },
          },
        })
      );

      const text = (response.text ?? '{}').replace(/```json|```/g, '').trim();
      res.json(JSON.parse(text));
    } catch (error) {
      sendApiError(res, error, 'Failed to predict property price.');
    }
  });

  // 2. Virtual Tour Synthesis
  app.post('/api/gemini/virtual-tour', async (req: Request, res: Response) => {
    try {
      const { title, location, city } = req.body ?? {};
      if (typeof title !== 'string' || !title.trim()) {
        res.status(400).json({ error: 'Property title is required to generate virtual tour data.' });
        return;
      }

      const ai = getAIClient();
      const safeLocation = typeof location === 'string' ? location.trim().slice(0, 120) : '';
      const safeCity = typeof city === 'string' ? city.trim().slice(0, 60) : 'Pakistan';

      const prompt = `
As a 3D architectural AI engine, analyze the property "${title.trim().slice(0, 150)}" in "${safeLocation}, ${safeCity}".
Generate structured JSON representing exactly 3 realistic room nodes with ids "living", "bedroom", and "pool" for an interactive 360-degree virtual tour.
Each node must include hotspots linking to the other rooms using targetRoomId values from ("living", "bedroom", "pool") and angles between 0 and 359, plus a 3-sentence warm guided tour narration script.
      `.trim();

      const response = await callWithRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  name: { type: Type.STRING },
                  aiAnalysis: {
                    type: Type.OBJECT,
                    properties: {
                      ceilingHeight: { type: Type.STRING },
                      lighting: { type: Type.STRING },
                      materials: { type: Type.ARRAY, items: { type: Type.STRING } },
                      features: { type: Type.ARRAY, items: { type: Type.STRING } },
                      description: { type: Type.STRING },
                    },
                    required: ['ceilingHeight', 'lighting', 'materials', 'features', 'description'],
                  },
                  hotspots: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        title: { type: Type.STRING },
                        angle: { type: Type.NUMBER },
                        targetRoomId: { type: Type.STRING },
                      },
                      required: ['title', 'angle', 'targetRoomId'],
                    },
                  },
                  narration: { type: Type.STRING },
                },
                required: ['id', 'name', 'aiAnalysis', 'hotspots', 'narration'],
              },
            },
          },
        })
      );

      const text = (response.text ?? '[]').replace(/```json|```/g, '').trim();
      const generatedNodes = JSON.parse(text) as Array<Record<string, unknown>>;

      const enrichedNodes = generatedNodes.map((node) => {
        const roomKey = typeof node.id === 'string' && TOUR_ROOM_VISUALS[node.id] ? node.id : 'living';
        const visuals = TOUR_ROOM_VISUALS[roomKey];
        return {
          ...node,
          image: visuals.image,
          aspectRatio: visuals.aspectRatio,
        };
      });

      res.json({ nodes: enrichedNodes });
    } catch (error) {
      sendApiError(res, error, 'Failed to generate virtual tour data.');
    }
  });

  // 3. Real Estate Assistant Chat
  app.post('/api/gemini/chat', async (req: Request, res: Response) => {
    try {
      const { message, history } = req.body ?? {};
      if (typeof message !== 'string' || !message.trim()) {
        res.status(400).json({ error: 'Message text is required.' });
        return;
      }

      const ai = getAIClient();
      const safeHistory = Array.isArray(history)
        ? history
            .filter(
              (item): item is { role: string; parts: Array<{ text: string }> } =>
                Boolean(item && typeof item === 'object' && Array.isArray(item.parts))
            )
            .slice(-20)
            .map((item) => ({
              role: item.role === 'model' ? 'model' : 'user',
              parts: item.parts
                .filter((p) => p && typeof p.text === 'string')
                .map((p) => ({ text: p.text.slice(0, 4000) })),
            }))
        : [];

      const contents = [
        ...safeHistory,
        {
          role: 'user',
          parts: [{ text: message.trim().slice(0, 4000) }],
        },
      ];

      const response = await callWithRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents,
          config: {
            systemInstruction:
              'You are SmartProp AI, an expert real estate assistant specializing in the Pakistani market. Provide helpful, data-driven advice on buying, selling, and renting properties.',
          },
        })
      );

      res.json({
        reply: response.text || 'I am here to assist you with any questions regarding SmartProp AI properties.',
      });
    } catch (error) {
      sendApiError(res, error, 'Failed to get response from SmartProp AI assistant.');
    }
  });

  // 4. Legal Document Analysis
  app.post('/api/gemini/analyze-document', async (req: Request, res: Response) => {
    try {
      const { documentType, docText } = req.body ?? {};
      if (typeof documentType !== 'string' || !documentType.trim()) {
        res.status(400).json({ error: 'Document type is required.' });
        return;
      }

      const ai = getAIClient();
      const safeDocType = documentType.trim().slice(0, 100);
      const safeDocText =
        typeof docText === 'string' && docText.trim()
          ? docText.trim().slice(0, 6000)
          : 'Generic property registration and title deed text';

      const prompt = `
As an expert property attorney specializing in Pakistan's real estate laws (Transfer of Property Act, Land Revenue Act), analyze this text context from a property document of type "${safeDocType}":
Document Text context: "${safeDocText}"
Provide your expert legal analysis, an authenticity/legality score from 0 to 100, overall status (e.g., "Verified", "Requires Verification", or "Disputed"), and 3 specific recommended due-diligence verification actions.
      `.trim();

      const response = await callWithRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                legalityScore: { type: Type.NUMBER },
                status: { type: Type.STRING },
                analysis: { type: Type.STRING },
                recommendations: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: ['legalityScore', 'status', 'analysis', 'recommendations'],
            },
          },
        })
      );

      const text = (response.text ?? '{}').replace(/```json|```/g, '').trim();
      res.json(JSON.parse(text));
    } catch (error) {
      sendApiError(res, error, 'Failed to analyze purchase document.');
    }
  });

  // Mount Vite in dev, or serve static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SmartProp AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
