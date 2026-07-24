import pandas as pd
import numpy as np
from pykalman import KalmanFilter

class AlphaFactors:
    """
    Chapter 4: Alpha Factor Research & Feature Engineering
    Generates predictive features (alphas) from raw OHLCV market data.
    """
    def __init__(self, data: pd.DataFrame):
        self.data = data.copy()

    def compute_momentum_factors(self, periods=[5, 10, 21, 63, 252]):
        """Computes multi-timeframe momentum (returns)"""
        for period in periods:
            self.data[f'mom_{period}'] = self.data['close'].pct_change(period)
        return self.data

    def compute_volatility_factors(self, periods=[5, 21, 63]):
        """Computes rolling volatility (standard deviation of returns)"""
        if 'return_1d' not in self.data.columns:
            self.data['return_1d'] = self.data['close'].pct_change()
            
        for period in periods:
            self.data[f'vol_{period}'] = self.data['return_1d'].rolling(period).std() * np.sqrt(252) # Annualized
        return self.data

    def apply_kalman_filter(self):
        """
        Chapter 4: Kalman Filter implementation.
        Extracts the true underlying trend from noisy price data.
        Highly effective for algorithmic momentum strategies.
        """
        prices = self.data['close'].values
        
        # Initialize Kalman Filter
        kf = KalmanFilter(
            transition_matrices=[1],
            observation_matrices=[1],
            initial_state_mean=prices[0] if len(prices) > 0 else 0,
            initial_state_covariance=1,
            observation_covariance=1,
            transition_covariance=0.01
        )
        
        state_means, _ = kf.filter(prices)
        self.data['kalman_trend'] = state_means.flatten()
        return self.data

    def get_features(self):
        """Returns the fully engineered dataset, dropping NaNs caused by rolling windows."""
        return self.data.dropna()
