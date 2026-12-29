# ============================================================
#  House Price Prediction Model — FYP
#  Dataset: Zameen.com Pakistan (191,393 records)
#  Models: Linear Regression → Random Forest → XGBoost
# ============================================================

import pandas as pd
import numpy as np
import matplotlib.pyplot as plt
import seaborn as sns
import warnings, joblib, re, os
warnings.filterwarnings('ignore')

os.makedirs('outputs', exist_ok=True)

print("=" * 60)
print("   HOUSE PRICE PREDICTION — FYP MODEL TRAINING")
print("=" * 60)

# ─────────────────────────────────────────────
# STEP 1: LOAD DATA
# ─────────────────────────────────────────────
print("\n[STEP 1] Loading dataset...")
df = pd.read_csv('dataset/Property.csv', sep=';')
print(f"  ✔ Loaded: {df.shape[0]:,} rows × {df.shape[1]} columns")
print(f"  ✔ Cities: {df['city'].unique().tolist()}")
print(f"  ✔ Property types: {df['property_type'].unique().tolist()}")
print(f"  ✔ Purposes: {df['purpose'].unique().tolist()}")

# ─────────────────────────────────────────────
# STEP 2: CLEAN & FEATURE ENGINEERING
# ─────────────────────────────────────────────
print("\n[STEP 2] Cleaning & Feature Engineering...")

# --- Convert 'area' string to numeric sq ft ---
def parse_area_to_sqft(area_str):
    """Convert '5 Marla', '1 Kanal', '2.5 Marla' → sq ft"""
    try:
        area_str = str(area_str).strip()
        match = re.match(r'([\d.]+)\s*(Marla|Kanal|Square Feet|Square Yards|Square Meter)?', area_str, re.IGNORECASE)
        if not match:
            return np.nan
        value = float(match.group(1))
        unit = (match.group(2) or '').lower()
        if 'kanal' in unit:
            return value * 20 * 272.25   # 1 Kanal = 20 Marla = 5445 sqft
        elif 'marla' in unit:
            return value * 272.25         # 1 Marla = 272.25 sqft
        elif 'square feet' in unit or unit == '':
            return value
        elif 'square yard' in unit:
            return value * 9
        elif 'square meter' in unit:
            return value * 10.764
        else:
            return value * 272.25
    except:
        return np.nan

df['area_sqft'] = df['area'].apply(parse_area_to_sqft)

# --- Extract date features ---
df['date_added'] = pd.to_datetime(df['date_added'], errors='coerce')
df['year']  = df['date_added'].dt.year
df['month'] = df['date_added'].dt.month

# --- Drop junk rows ---
initial = len(df)

# Remove rows with price = 0 or outlier prices
df = df[df['price'] > 100_000]          # min ~1 lakh PKR

# Remove extreme price outliers (top 1%)
upper = df['price'].quantile(0.99)
df = df[df['price'] <= upper]

# Remove invalid area
df = df[df['area_sqft'].notna() & (df['area_sqft'] > 50)]

# Remove invalid bedrooms/baths
df = df[(df['bedrooms'] >= 0) & (df['bedrooms'] <= 20)]
df = df[(df['baths'] >= 0) & (df['baths'] <= 20)]

print(f"  ✔ Rows after cleaning: {len(df):,}  (removed {initial - len(df):,} bad rows)")

# ─────────────────────────────────────────────
# STEP 3: SELECT FEATURES
# ─────────────────────────────────────────────
print("\n[STEP 3] Selecting Features...")

FEATURES = ['city', 'property_type', 'purpose', 'bedrooms', 'baths', 'area_sqft', 'year']
TARGET   = 'price'

df_model = df[FEATURES + [TARGET]].dropna()
print(f"  ✔ Training data shape: {df_model.shape}")
print(f"  ✔ Features used: {FEATURES}")
print(f"  ✔ Target: {TARGET}")

# ─────────────────────────────────────────────
# STEP 4: ENCODE CATEGORICAL COLUMNS
# ─────────────────────────────────────────────
print("\n[STEP 4] Encoding Categorical Columns...")

from sklearn.preprocessing import LabelEncoder

label_encoders = {}
for col in ['city', 'property_type', 'purpose']:
    le = LabelEncoder()
    df_model[col] = le.fit_transform(df_model[col].astype(str))
    label_encoders[col] = le
    print(f"  ✔ Encoded '{col}': {list(le.classes_)}")

# Save encoders
joblib.dump(label_encoders, 'outputs/label_encoders.pkl')

# ─────────────────────────────────────────────
# STEP 5: LOG-TRANSFORM PRICE (improves model)
# ─────────────────────────────────────────────
df_model['log_price'] = np.log1p(df_model[TARGET])

# ─────────────────────────────────────────────
# STEP 6: TRAIN/TEST SPLIT
# ─────────────────────────────────────────────
print("\n[STEP 5] Train/Test Split (80% / 20%)...")

from sklearn.model_selection import train_test_split

X = df_model[FEATURES]
y = df_model['log_price']

X_train, X_test, y_train, y_test = train_test_split(
    X, y, test_size=0.2, random_state=42
)
print(f"  ✔ Train set: {X_train.shape[0]:,} rows")
print(f"  ✔ Test  set: {X_test.shape[0]:,} rows")

# ─────────────────────────────────────────────
# STEP 7: TRAIN 3 MODELS
# ─────────────────────────────────────────────
from sklearn.linear_model import LinearRegression
from sklearn.ensemble import RandomForestRegressor
from xgboost import XGBRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score

def evaluate(name, model, X_tr, y_tr, X_te, y_te):
    model.fit(X_tr, y_tr)
    pred_log = model.predict(X_te)
    # Convert back from log scale
    pred = np.expm1(pred_log)
    actual = np.expm1(y_te)
    mae  = mean_absolute_error(actual, pred)
    rmse = np.sqrt(mean_squared_error(actual, pred))
    r2   = r2_score(actual, pred)
    print(f"\n  [{name}]")
    print(f"    MAE  : PKR {mae:>15,.0f}")
    print(f"    RMSE : PKR {rmse:>15,.0f}")
    print(f"    R²   : {r2:.4f}  ({r2*100:.1f}% variance explained)")
    return model, r2, mae, rmse, pred, actual

print("\n[STEP 6] Training Models...\n" + "-"*50)

# Model 1 — Linear Regression (baseline)
lr_model, lr_r2, lr_mae, lr_rmse, _, _ = evaluate(
    "Linear Regression (Baseline)",
    LinearRegression(),
    X_train, y_train, X_test, y_test
)

# Model 2 — Random Forest
rf_model, rf_r2, rf_mae, rf_rmse, rf_pred, rf_actual = evaluate(
    "Random Forest (100 trees)",
    RandomForestRegressor(n_estimators=100, random_state=42, n_jobs=-1),
    X_train, y_train, X_test, y_test
)

# Model 3 — XGBoost ⭐ Best
xgb_model, xgb_r2, xgb_mae, xgb_rmse, xgb_pred, xgb_actual = evaluate(
    "XGBoost ⭐ (Best Model)",
    XGBRegressor(n_estimators=300, learning_rate=0.05, max_depth=6,
                 subsample=0.8, colsample_bytree=0.8,
                 random_state=42, n_jobs=-1, verbosity=0),
    X_train, y_train, X_test, y_test
)

# ─────────────────────────────────────────────
# STEP 8: SAVE BEST MODEL (XGBoost)
# ─────────────────────────────────────────────
print("\n[STEP 7] Saving Best Model (XGBoost)...")
joblib.dump(xgb_model, 'outputs/house_price_model.pkl')
# Save feature names for prediction API
import json
with open('outputs/model_features.json', 'w') as f:
    json.dump({'features': FEATURES, 'target': TARGET}, f)
print("  ✔ Saved: outputs/house_price_model.pkl")
print("  ✔ Saved: outputs/label_encoders.pkl")
print("  ✔ Saved: outputs/model_features.json")

# ─────────────────────────────────────────────
# STEP 9: VISUALIZATIONS
# ─────────────────────────────────────────────
print("\n[STEP 8] Generating Plots...")

fig, axes = plt.subplots(2, 2, figsize=(14, 10))
fig.suptitle('House Price Prediction Model — FYP Results\n(Zameen.com Pakistan Dataset)', fontsize=14, fontweight='bold')

# Plot 1: Model Comparison — R² Scores
ax1 = axes[0, 0]
models_names = ['Linear Regression', 'Random Forest', 'XGBoost']
r2_scores = [lr_r2, rf_r2, xgb_r2]
colors = ['#ef4444', '#f59e0b', '#10b981']
bars = ax1.bar(models_names, r2_scores, color=colors, edgecolor='white', linewidth=1.5)
ax1.set_title('Model Comparison — R² Score', fontweight='bold')
ax1.set_ylabel('R² Score (higher = better)')
ax1.set_ylim(0, 1)
for bar, score in zip(bars, r2_scores):
    ax1.text(bar.get_x() + bar.get_width()/2, bar.get_height() + 0.01,
             f'{score:.3f}', ha='center', va='bottom', fontweight='bold')
ax1.axhline(y=0.7, color='gray', linestyle='--', alpha=0.5, label='70% threshold')
ax1.legend()

# Plot 2: Actual vs Predicted (XGBoost)
ax2 = axes[0, 1]
sample_idx = np.random.choice(len(xgb_actual), min(2000, len(xgb_actual)), replace=False)
ax2.scatter(xgb_actual.iloc[sample_idx]/1e6, xgb_pred[sample_idx]/1e6,
            alpha=0.3, s=10, color='#2563eb')
max_val = max(xgb_actual.max(), xgb_pred.max()) / 1e6
ax2.plot([0, max_val], [0, max_val], 'r--', linewidth=2, label='Perfect Prediction')
ax2.set_title('XGBoost — Actual vs Predicted Price', fontweight='bold')
ax2.set_xlabel('Actual Price (PKR Millions)')
ax2.set_ylabel('Predicted Price (PKR Millions)')
ax2.set_xlim(0, max_val)
ax2.set_ylim(0, max_val)
ax2.legend()

# Plot 3: Property Count by City
ax3 = axes[1, 0]
city_counts = df['city'].value_counts()
ax3.bar(city_counts.index, city_counts.values,
        color=['#1e3a5f','#2563eb','#3b82f6','#60a5fa','#93c5fd'], edgecolor='white')
ax3.set_title('Properties by City', fontweight='bold')
ax3.set_ylabel('Number of Properties')
for i, (city, count) in enumerate(city_counts.items()):
    ax3.text(i, count + 500, f'{count:,}', ha='center', fontsize=9)

# Plot 4: Feature Importances (XGBoost)
ax4 = axes[1, 1]
importances = xgb_model.feature_importances_
feat_imp = pd.Series(importances, index=FEATURES).sort_values(ascending=True)
colors_imp = ['#93c5fd' if i < len(feat_imp)-3 else '#1e3a5f' for i in range(len(feat_imp))]
ax4.barh(feat_imp.index, feat_imp.values, color=colors_imp)
ax4.set_title('Feature Importances (XGBoost)', fontweight='bold')
ax4.set_xlabel('Importance Score')

plt.tight_layout()
plt.savefig('outputs/model_results.png', dpi=150, bbox_inches='tight')
print("  ✔ Saved: outputs/model_results.png")

# ─────────────────────────────────────────────
# STEP 10: SAMPLE PREDICTION DEMO
# ─────────────────────────────────────────────
print("\n[STEP 9] Sample Predictions Demo...")
print("-" * 50)

def predict_price(city, property_type, purpose, bedrooms, baths, area_sqft, year=2024):
    """Predict house price using trained XGBoost model"""
    input_data = {
        'city':          label_encoders['city'].transform([city])[0],
        'property_type': label_encoders['property_type'].transform([property_type])[0],
        'purpose':       label_encoders['purpose'].transform([purpose])[0],
        'bedrooms':      bedrooms,
        'baths':         baths,
        'area_sqft':     area_sqft,
        'year':          year,
    }
    X_input = pd.DataFrame([input_data])
    log_pred = xgb_model.predict(X_input)[0]
    price = np.expm1(log_pred)
    return price

test_cases = [
    ("Lahore",     "House", "For Sale", 4, 3, 5*272.25,  "5 Marla House, Lahore"),
    ("Karachi",    "Flat",  "For Rent", 2, 2, 1200,      "1200 sqft Flat, Karachi"),
    ("Islamabad",  "House", "For Sale", 5, 4, 10*272.25, "10 Marla House, Islamabad"),
    ("Rawalpindi", "House", "For Sale", 3, 2, 7*272.25,  "7 Marla House, Rawalpindi"),
    ("Faisalabad", "House", "For Sale", 4, 3, 8*272.25,  "8 Marla House, Faisalabad"),
]

for city, ptype, purpose, beds, baths, sqft, label in test_cases:
    price = predict_price(city, ptype, purpose, beds, baths, sqft)
    print(f"  {label:<40} → PKR {price:>15,.0f}  (~{price/1e7:.1f} Crore)")

# ─────────────────────────────────────────────
# FINAL SUMMARY
# ─────────────────────────────────────────────
print("\n" + "=" * 60)
print("   TRAINING COMPLETE — SUMMARY")
print("=" * 60)
print(f"  Dataset       : 191,393 Zameen.com Pakistan records")
print(f"  Training rows : {X_train.shape[0]:,}")
print(f"  Test rows     : {X_test.shape[0]:,}")
print(f"  Features used : {FEATURES}")
print(f"\n  MODEL SCORES (R²):")
print(f"    Linear Regression : {lr_r2:.4f}")
print(f"    Random Forest     : {rf_r2:.4f}")
print(f"    XGBoost ⭐ (Best) : {xgb_r2:.4f}")
print(f"\n  Best Model MAE  : PKR {xgb_mae:,.0f}")
print(f"  Best Model RMSE : PKR {xgb_rmse:,.0f}")
print(f"\n  Saved files:")
print(f"    outputs/house_price_model.pkl  ← trained model")
print(f"    outputs/label_encoders.pkl     ← city/type encoders")
print(f"    outputs/model_results.png      ← result charts")
print("=" * 60)
