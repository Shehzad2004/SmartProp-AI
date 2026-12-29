# SmartProp AI: House Buying & Selling with Price Prediction

A web platform where buyers, sellers and agents can list, search, visit and make offers on houses in five Pakistani cities, with an **AI price estimate** that runs entirely in the browser.

> BS (Software Engineering) Final Year Project, COMSATS University Islamabad, Abbottabad Campus.
> Supervisor: Mr. Ahmed Ali · Co-Supervisor: Mr. Muhammad Javed Raza

---

## Why this project

Buying or selling a house is the biggest financial decision most people make, yet it is hard to tell whether an asking price is fair, and visits, offers and conversations usually happen outside the property portals. SmartProp AI puts the whole flow in one place: search, a data-driven price estimate, visit booking, offers and chat.

## Features

| Area | What it does |
|---|---|
| **Accounts and roles** | Sign in with Google or e-mail and password; roles for buyer, seller and agent |
| **Listings** | Create, edit and delete listings with photographs |
| **Search** | Filters (city, type, listing type, price, bedrooms, keywords), property comparison, saved searches that notify you when a matching listing appears |
| **AI price predictor** | Estimate from city, type, purpose (sale or rent), area (Marla, Kanal or sq ft), bedrooms and bathrooms, with a ±20% range and a comparison across the five cities |
| **Visits** | Book a visit by date and time slot; the seller accepts or rejects; slots in the past or within 30 minutes are blocked |
| **Offers** | Buyer makes an offer with a payment method; the agent accepts or rejects; the buyer records a 2% token deposit with a signature (the token is only recorded, no real payment) |
| **Messaging** | Real-time chat and notifications |
| **Gemini assistant** | Property Q&A chatbot, 360° virtual-tour room data and purchase-document analysis (needs a Gemini API key) |
| **Calculator** | Mortgage and installment calculator |

## How the price prediction works

The model is trained once offline and then runs in every user's browser.

1. **Data:** 191,393 Zameen.com records (17 columns), cleaned to **138,728** records, split into 110,982 for training and 27,746 for testing.
2. **Model:** XGBoost with 500 trees, depth 6, learning rate 0.05, subsample and column sample 0.8. It uses 7 inputs (city, property type, purpose, area, bedrooms, bathrooms, year). The target is `log(1 + price)`.
3. **Export:** the trained model is saved as a text file, `app/src/model/model.txt` (about 1 MB, 500 trees, 55,050 nodes).
4. **Inference:** `app/src/services/mlService.ts` and the model loader convert the area to sq ft (1 Marla = 272.251 sq ft), validate the input, walk all 500 trees, add the base score, convert back with `e^m - 1` and show a ±20% range. One estimate takes about 0.6 ms. No server call is needed.

### Results (27,746 unseen test records)

| Metric | Value |
|---|---|
| R² | **0.8029** |
| Mean absolute error | about PKR 5.47 million |
| RMSE | about PKR 11.3 million |
| Mean percentage error | 13.1% |
| Linear regression baseline R² | 0.164 |

![Model results](docs/model_results.png)

Example (verified in the app): Islamabad, house, for sale, 10 Marla, 4 bedrooms, 4 bathrooms gives **PKR 22,877,387** (range 18,301,909 to 27,452,864).

## Screenshots

Screenshots come from a demo session with sample data.

| Home | Search | Property detail |
|---|---|---|
| ![Home](docs/screenshots/home.jpg) | ![Search](docs/screenshots/search.jpg) | ![Detail](docs/screenshots/detail.jpg) |

| AI price predictor | Visit booking | Offer |
|---|---|---|
| ![Predictor](docs/screenshots/predict.jpg) | ![Visit](docs/screenshots/visit.jpg) | ![Offer](docs/screenshots/offer.jpg) |

## Tech stack

- **Front end:** React 19, TypeScript, Vite, Tailwind CSS, Recharts, three.js
- **Back end:** Express (`server.ts`), which proxies four Gemini endpoints so the API key stays on the server
- **Data and auth:** Firebase Authentication and Cloud Firestore with security rules (`app/firestore.rules`)
- **AI and ML:** XGBoost (trained in Python and Google Colab), Google Gemini API
- **Testing:** Node.js test runner and Playwright (see the report for results)

## Repository layout

```
app/             Web application (React + Vite + Express)
  src/model/       model.txt, the exported XGBoost model
  src/services/    mlService.ts (price prediction), Gemini, visits, notifications
  server.ts        Express server and Gemini proxy
  firestore.rules  Firestore security rules
ml/              Model training
  train_model.py   Data cleaning, training and evaluation script
  app.py           Optional Flask API prototype (the final app predicts in the browser instead)
  *.pkl            Trained XGBoost model and label encoders
report/          Final year project report
  SmartProp_AI_FYP_Report.pdf   Compiled thesis
  latex/                        LaTeX source (open main.tex in Overleaf; pdfLaTeX + BibTeX)
presentations/   Project presentations (PowerPoint and PDF)
docs/            Images used in this README
```

## Getting started

### Run the web app

Requires Node.js (LTS).

```bash
cd app
npm install            # if you get an ERESOLVE error: npm install --legacy-peer-deps
cp .env.example .env   # then set GEMINI_API_KEY
npm run dev            # http://localhost:3000
```

- The price predictor, search, listings, visits and offers work without a Gemini key. The chatbot, virtual tour and document analysis need `GEMINI_API_KEY`.
- Sign-in uses the Firebase project in `app/firebase-applet-config.json`. To use your own project, replace that file, enable Google and e-mail sign-in, deploy `firestore.rules`, and add `localhost` under Authentication > Settings > Authorized domains.

### Retrain the model

The dataset is not included in this repository. Place the Zameen.com `Property.csv` file (semicolon-separated) in `ml/dataset/`, then:

```bash
cd ml
pip install -r requirements.txt
python train_model.py
```

To use a newly trained model in the web app, export it to the text format used by `app/src/model/model.txt` and replace that file.

### Build the report

Upload the contents of `report/latex/` to Overleaf (or run `latexmk -pdf main.tex` locally). The report uses the COMSATS FYP template with pdfLaTeX and BibTeX.

## Known limitations

- The training data covers 2018 and 2019 listings, so estimates may be lower than today's market prices. The future trend chart is only an extrapolation.
- Only five cities and seven inputs are used; location is city-level, not neighbourhood-level.
- The favourites (heart) button is not connected, and there is no admin panel.
- The 2% token deposit is recorded only; there is no payment gateway.
- Six manual tests that need live Firebase and Gemini services are listed as pending in the report.

## Future work

Newer data and neighbourhood-level location, more cities and plot or commercial properties, a payment gateway, an admin panel, a mobile app, cross-validation and hyperparameter tuning.

## Team

| Name | Registration No. |
|---|---|
| Shehzad Ahmad | CIIT/SP23-BSE-088/ATD |
| Abbas Khan | CIIT/SP23-BSE-115/ATD |

Supervisor: Mr. Ahmed Ali · Co-Supervisor: Mr. Muhammad Javed Raza

## Acknowledgements

Property data from [Zameen.com](https://www.zameen.com), used for academic purposes only. This is an academic project and is not a commercial product.
