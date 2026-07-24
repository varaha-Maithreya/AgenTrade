import pandas as pd
import numpy as np

class DataPipeline:
    """
    Chapter 2 & 3: Market and Alternative Data Integration
    Handles ingestion, alignment, and cleaning of OHLCV data for Alpha Factor generation.
    """
    def __init__(self):
        self.data = pd.DataFrame()

    def ingest_ohlcv(self, df: pd.DataFrame):
        """
        Expects a DataFrame with a DatetimeIndex and columns: 
        ['open', 'high', 'low', 'close', 'volume']
        """
        # Ensure standard column names
        df.columns = [c.lower() for c in df.columns]
        required_cols = {'open', 'high', 'low', 'close', 'volume'}
        if not required_cols.issubset(set(df.columns)):
            raise ValueError(f"Data must contain {required_cols}")
        
        # Clean missing data
        df = df.ffill().bfill()
        
        # Calculate standard returns
        df['return_1d'] = df['close'].pct_change()
        
        self.data = df
        return self.data

    def align_alternative_data(self, alt_df: pd.DataFrame, join_col='date'):
        """
        Aligns alternative data (e.g. sentiment scores) to the market data frequency.
        """
        self.data = self.data.join(alt_df, on=join_col, how='left')
        self.data = self.data.ffill()  # Carry forward alt data until new data arrives
        return self.data
