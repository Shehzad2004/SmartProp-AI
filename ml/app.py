# ============================================================
#  FYP — House Price Prediction Flask API
#  Connects your XGBoost model to React.js frontend
# ============================================================

from flask import Flask, request, jsonify
from flask_cors import CORS
import pandas as pd
import numpy as np
import joblib
import os

app = Flask(__name__)
CORS(app)   # ← allows React (different port) to call this API

# ─────────────────────────────────────────────
# Load model and encoders when server starts
# ─────────────────────────────────────────────
print("⏳ Loading model...")

MODEL_PATH    = "house_price_xgboost.pkl"
ENCODERS_PATH = "label_encoders.pkl"

if not os.path.exists(MODEL_PATH):
    raise FileNotFoundError(f"❌ Model file not found: {MODEL_PATH}")
if not os.path.exists(ENCODERS_PATH):
    raise FileNotFoundError(f"❌ Encoders file not found: {ENCODERS_PATH}")

model          = joblib.load(MODEL_PATH)
label_encoders = joblib.load(ENCODERS_PATH)

print("✅ Model loaded successfully!")

# Valid values (for validation)
VALID_CITIES         = ['Lahore', 'Karachi', 'Islamabad', 'Rawalpindi', 'Faisalabad']
VALID_PROPERTY_TYPES = ['House', 'Flat', 'Upper Portion', 'Lower Portion', 'Farm House', 'Penthouse', 'Room']
VALID_PURPOSES       = ['For Sale', 'For Rent']


# ─────────────────────────────────────────────
# Helper: convert Marla to sq ft
# ─────────────────────────────────────────────
def marla_to_sqft(marla):
    return float(marla) * 272.25


# ─────────────────────────────────────────────
# Helper: predict price
# ─────────────────────────────────────────────
def predict_price(city, property_type, purpose, bedrooms, baths, area_sqft, year=2024):
    input_data = {
        'city'         : label_encoders['city'].transform([city])[0],
        'property_type': label_encoders['property_type'].transform([property_type])[0],
        'purpose'      : label_encoders['purpose'].transform([purpose])[0],
        'bedrooms'     : int(bedrooms),
        'baths'        : int(baths),
        'area_sqft'    : float(area_sqft),
        'year'         : int(year),
    }
    X     = pd.DataFrame([input_data])
    log_p = model.predict(X)[0]
    price = np.expm1(log_p)
    return float(price)


# ─────────────────────────────────────────────
# ROUTE 1 — Health Check
# GET /
# ─────────────────────────────────────────────
@app.route('/', methods=['GET'])
def home():
    return jsonify({
        "status" : "running",
        "message": "FYP House Price Prediction API is live ✅",
        "routes" : {
            "POST /predict"     : "Predict house price",
            "GET  /cities"      : "Get list of supported cities",
            "GET  /property-types": "Get list of property types",
        }
    })


# ─────────────────────────────────────────────
# ROUTE 2 — Predict Price  ⭐ Main Route
# POST /predict
#
# Request body (JSON):
# {
#   "city"         : "Lahore",
#   "property_type": "House",
#   "purpose"      : "For Sale",
#   "bedrooms"     : 4,
#   "baths"        : 3,
#   "area_marla"   : 5
# }
#
# Response:
# {
#   "success"      : true,
#   "predicted_price": 9698690,
#   "price_display"  : "PKR 96.99 Lakh",
#   "price_crore"    : "0.97 Crore",
#   "price_lakh"     : "96.99 Lakh",
#   "input_summary"  : { ... }
# }
# ─────────────────────────────────────────────
@app.route('/predict', methods=['POST'])
def predict():
    try:
        data = request.get_json()

        # ── 1. Check required fields ──
        required = ['city', 'property_type', 'purpose', 'bedrooms', 'baths', 'area_marla']
        missing  = [f for f in required if f not in data]
        if missing:
            return jsonify({
                "success": False,
                "error"  : f"Missing fields: {missing}"
            }), 400

        # ── 2. Extract values ──
        city          = str(data['city']).strip()
        property_type = str(data['property_type']).strip()
        purpose       = str(data['purpose']).strip()
        bedrooms      = int(data['bedrooms'])
        baths         = int(data['baths'])
        area_marla    = float(data['area_marla'])
        year          = int(data.get('year', 2024))

        # ── 3. Validate values ──
        if city not in VALID_CITIES:
            return jsonify({
                "success": False,
                "error"  : f"Invalid city '{city}'. Choose from: {VALID_CITIES}"
            }), 400

        if property_type not in VALID_PROPERTY_TYPES:
            return jsonify({
                "success": False,
                "error"  : f"Invalid property_type. Choose from: {VALID_PROPERTY_TYPES}"
            }), 400

        if purpose not in VALID_PURPOSES:
            return jsonify({
                "success": False,
                "error"  : f"Invalid purpose. Choose from: {VALID_PURPOSES}"
            }), 400

        if bedrooms < 0 or bedrooms > 20:
            return jsonify({"success": False, "error": "bedrooms must be between 0 and 20"}), 400

        if baths < 0 or baths > 20:
            return jsonify({"success": False, "error": "baths must be between 0 and 20"}), 400

        if area_marla <= 0 or area_marla > 5000:
            return jsonify({"success": False, "error": "area_marla must be between 1 and 5000"}), 400

        # ── 4. Convert area and predict ──
        area_sqft = marla_to_sqft(area_marla)
        price     = predict_price(city, property_type, purpose, bedrooms, baths, area_sqft, year)

        # ── 5. Format price for display ──
        price_lakh  = price / 100_000
        price_crore = price / 10_000_000

        if price_crore >= 1:
            price_display = f"PKR {price_crore:.2f} Crore"
        else:
            price_display = f"PKR {price_lakh:.2f} Lakh"

        # ── 6. Return response ──
        return jsonify({
            "success"        : True,
            "predicted_price": round(price),
            "price_display"  : price_display,
            "price_lakh"     : f"{price_lakh:.2f} Lakh",
            "price_crore"    : f"{price_crore:.2f} Crore",
            "input_summary"  : {
                "city"         : city,
                "property_type": property_type,
                "purpose"      : purpose,
                "bedrooms"     : bedrooms,
                "baths"        : baths,
                "area_marla"   : area_marla,
                "area_sqft"    : round(area_sqft, 2),
            }
        })

    except Exception as e:
        return jsonify({
            "success": False,
            "error"  : f"Prediction failed: {str(e)}"
        }), 500


# ─────────────────────────────────────────────
# ROUTE 3 — Get Valid Cities
# GET /cities
# ─────────────────────────────────────────────
@app.route('/cities', methods=['GET'])
def get_cities():
    return jsonify({
        "success": True,
        "cities" : VALID_CITIES
    })


# ─────────────────────────────────────────────
# ROUTE 4 — Get Property Types
# GET /property-types
# ─────────────────────────────────────────────
@app.route('/property-types', methods=['GET'])
def get_property_types():
    return jsonify({
        "success"       : True,
        "property_types": VALID_PROPERTY_TYPES,
        "purposes"      : VALID_PURPOSES
    })


# ─────────────────────────────────────────────
# Run the server
# ─────────────────────────────────────────────
if __name__ == '__main__':
    print("\n🚀 Starting FYP House Price Prediction API...")
    print("📡 Running on: http://localhost:5000")
    print("🛑 Press CTRL+C to stop\n")
    app.run(debug=True, host='0.0.0.0', port=5000)
