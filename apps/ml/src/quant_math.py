import numpy as np
import pandas as pd
from hmmlearn import hmm

class QuantMath:
    """
    Institutional-grade quantitative mathematics library for AgenTrade.
    Includes operations for compounding micro-accounts against adverse conditions.
    """

    @staticmethod
    def rolling_z_score(series: pd.Series, window: int = 20) -> pd.Series:
        """
        Computes the rolling Z-score of a time series.
        Identifies mean-reversion opportunities.
        """
        rolling_mean = series.rolling(window=window).mean()
        rolling_std = series.rolling(window=window).std()
        return (series - rolling_mean) / rolling_std

    @staticmethod
    def rolling_volatility(returns: pd.Series, window: int = 20, annualized_factor: int = 98280) -> pd.Series:
        """
        Computes rolling annualized volatility.
        For intraday 1-minute bars, annualized_factor is 252 trading days * 390 trading minutes/day = 98280.
        """
        return returns.rolling(window=window).std() * np.sqrt(annualized_factor)

    @staticmethod
    def fit_hmm_regimes(returns: pd.Series, n_components: int = 2) -> pd.Series:
        """
        Fits a Gaussian Hidden Markov Model to identify market regimes (e.g., trending vs ranging, low vol vs high vol).
        Returns a series of states mapped to the original index.
        """
        valid_returns = returns.dropna()
        if len(valid_returns) == 0:
            return pd.Series(index=returns.index, dtype=float)

        X = valid_returns.values.reshape(-1, 1)
        
        # Gaussian HMM for continuous returns
        model = hmm.GaussianHMM(n_components=n_components, covariance_type="full", n_iter=1000, random_state=42)
        model.fit(X)
        hidden_states = model.predict(X)
        
        regimes = pd.Series(index=valid_returns.index, data=hidden_states)
        
        # Standardize state 0 as low volatility and state 1 as high volatility
        state_variances = np.array([np.diag(model.covars_[i]) for i in range(n_components)])
        if n_components == 2 and state_variances[0] > state_variances[1]:
            regimes = 1 - regimes

        # Re-index to original series, filling NaNs with forward fill or keeping as NaN
        return regimes.reindex(returns.index).ffill()
