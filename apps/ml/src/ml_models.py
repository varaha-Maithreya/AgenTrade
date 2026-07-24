import pandas as pd
import numpy as np
import lightgbm as lgb
from catboost import CatBoostRegressor

class GradientBoostingModels:
    """
    Chapter 12: Gradient Boosting Machines
    Implements LightGBM and CatBoost for high-frequency/intraday momentum predictions.
    Utilizes categorical feature support and asymmetric objective functions to penalize
    downside risk more heavily than upside misses.
    """
    def __init__(self, features: pd.DataFrame, target_col='return_1d', categorical_features=None):
        self.data = features.copy()
        self.target_col = target_col
        self.categorical_features = categorical_features if categorical_features else []
        
        # Shift target to predict the future
        self.data['target'] = self.data[self.target_col].shift(-1)
        self.data = self.data.dropna(subset=['target'])

        self.X = self.data.drop(columns=['target', self.target_col])
        self.y = self.data['target']
        
        # Convert categorical columns to 'category' dtype for LightGBM
        for col in self.categorical_features:
            if col in self.X.columns:
                self.X[col] = self.X[col].astype('category')

    def custom_asymmetric_objective(self, y_true, y_pred):
        """
        Custom objective function for LightGBM.
        Penalizes overestimation of returns (predicting positive when actual is negative)
        more heavily to reduce false buy signals.
        """
        residual = (y_true - y_pred).astype(float)
        # Gradient
        grad = np.where(residual < 0, -2 * 10.0 * residual, -2 * residual)
        # Hessian
        hess = np.where(residual < 0, 2 * 10.0, 2.0)
        return grad, hess

    def train_lightgbm(self, num_leaves=31, learning_rate=0.05, n_estimators=200):
        """Trains LightGBM model utilizing categorical features directly."""
        # Convert data into LightGBM Dataset format
        train_data = lgb.Dataset(self.X, label=self.y, categorical_feature=self.categorical_features)
        
        params = {
            'objective': 'regression',
            'metric': 'rmse',
            'num_leaves': num_leaves,
            'learning_rate': learning_rate,
            'verbose': -1
        }
        
        # We can pass fobj=self.custom_asymmetric_objective to lgb.train, 
        # but for standard RMSE we use the built-in objective.
        model = lgb.train(params, train_data, num_boost_round=n_estimators)
        
        self.data['pred_lgb'] = model.predict(self.X)
        return model

    def train_catboost(self, iterations=200, depth=6, learning_rate=0.05):
        """
        Trains CatBoost model. CatBoost is exceptionally good at handling categorical
        data (like asset class, sector, or time of day) without extensive preprocessing.
        """
        # CatBoost expects categorical features as a list of indices or names
        cat_features_idx = [self.X.columns.get_loc(c) for c in self.categorical_features if c in self.X.columns]
        
        model = CatBoostRegressor(
            iterations=iterations,
            depth=depth,
            learning_rate=learning_rate,
            loss_function='RMSE',
            verbose=False
        )
        
        model.fit(self.X, self.y, cat_features=cat_features_idx)
        self.data['pred_catboost'] = model.predict(self.X)
        return model

    def get_predictions(self):
        """Returns the dataframe containing predictions for ensemble voting."""
        cols_to_return = ['target']
        if 'pred_lgb' in self.data.columns:
            cols_to_return.append('pred_lgb')
        if 'pred_catboost' in self.data.columns:
            cols_to_return.append('pred_catboost')
            
        return self.data[cols_to_return]
