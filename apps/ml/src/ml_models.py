import pandas as pd
import numpy as np
import xgboost as xgb
from sklearn.linear_model import LinearRegression
from sklearn.ensemble import RandomForestRegressor
from sklearn.model_selection import TimeSeriesSplit
from sklearn.metrics import mean_squared_error

class TradingModels:
    """
    Chapters 7, 11, 12: Traditional Machine Learning Models
    Contains Linear Regression, Random Forests, and Gradient Boosting algorithms
    for predicting asset returns based on alpha factors.
    """
    def __init__(self, features: pd.DataFrame, target_col='return_1d'):
        self.data = features.copy()
        self.target_col = target_col
        # Shift the target to predict the next day's return
        self.data['target'] = self.data[self.target_col].shift(-1)
        self.data = self.data.dropna()

        # Isolate features (X) and target (y)
        self.X = self.data.drop(columns=['target', self.target_col])
        self.y = self.data['target']
        
        # Only keep numeric columns
        self.X = self.X.select_dtypes(include=[np.number])

    def train_linear_model(self):
        """Chapter 7: Linear Regression"""
        model = LinearRegression()
        model.fit(self.X, self.y)
        self.data['pred_linear'] = model.predict(self.X)
        return model

    def train_random_forest(self, n_estimators=100, max_depth=5):
        """Chapter 11: Random Forest"""
        model = RandomForestRegressor(
            n_estimators=n_estimators,
            max_depth=max_depth,
            n_jobs=-1,
            random_state=42
        )
        model.fit(self.X, self.y)
        self.data['pred_rf'] = model.predict(self.X)
        return model

    def train_gradient_boosting(self, n_estimators=100, max_depth=3, learning_rate=0.1):
        """
        Chapter 12: Gradient Boosting Machines (XGBoost)
        This is typically the most effective model for high-frequency/intraday momentum.
        """
        model = xgb.XGBRegressor(
            n_estimators=n_estimators,
            max_depth=max_depth,
            learning_rate=learning_rate,
            n_jobs=-1,
            random_state=42
        )
        # Using TimeSeriesSplit for proper cross-validation in financial data
        tscv = TimeSeriesSplit(n_splits=5)
        
        # In a real pipeline, we'd loop through tscv.split(self.X), 
        # but for this foundational class we fit the whole set and return the model.
        model.fit(self.X, self.y)
        self.data['pred_xgb'] = model.predict(self.X)
        
        return model

    def get_predictions(self):
        """Returns the dataframe containing all model predictions"""
        return self.data[['target', 'pred_linear', 'pred_rf', 'pred_xgb']]
