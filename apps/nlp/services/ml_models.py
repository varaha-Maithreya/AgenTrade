import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier

class MLTradingModel:
    def __init__(self):
        # A simple Random Forest based on ML for Algorithmic Trading concepts
        self.model = RandomForestClassifier(
            n_estimators=100,
            max_depth=5,
            random_state=42,
            class_weight='balanced'
        )
        self.is_trained = False

    def train(self, data: list):
        """
        Trains the RF model using historical price data.
        Expected data format: List of dicts with 'date', 'close', etc.
        """
        df = pd.DataFrame(data)
        if len(df) < 50:
            raise ValueError("Not enough data to train. Need at least 50 periods.")

        # Create basic features: returns, moving averages
        df['return'] = df['close'].pct_change()
        df['ma_10'] = df['close'].rolling(window=10).mean()
        df['ma_20'] = df['close'].rolling(window=20).mean()

        # Target: 1 if next period's return > 0, else 0
        df['target'] = (df['return'].shift(-1) > 0).astype(int)

        # Drop NaNs
        df.dropna(inplace=True)

        features = ['return', 'ma_10', 'ma_20']
        X = df[features].values
        y = df['target'].values

        self.model.fit(X, y)
        self.is_trained = True
        return {"status": "trained", "data_points_used": len(X)}

    def predict(self, current_data: list):
        """
        Predicts whether the next period will go up (1) or down (0).
        """
        if not self.is_trained:
            # Fallback mock behavior if not explicitly trained via API yet
            # In a real system, you'd load pre-trained weights
            self.train(current_data)

        df = pd.DataFrame(current_data)
        df['return'] = df['close'].pct_change()
        df['ma_10'] = df['close'].rolling(window=10).mean()
        df['ma_20'] = df['close'].rolling(window=20).mean()

        # We need the most recent row that has all features valid
        last_row = df.dropna().iloc[-1]

        features = ['return', 'ma_10', 'ma_20']
        X = last_row[features].values.reshape(1, -1)

        prediction = self.model.predict(X)[0]
        prob = self.model.predict_proba(X)[0]

        return {
            "prediction": int(prediction),
            "confidence": float(prob[prediction])
        }

# Singleton instance
ml_trader = MLTradingModel()
