import pandas as pd
import numpy as np
from typing import Dict, Any, Callable

class BacktestEngine:
    """
    Intraday, high-frequency autonomous trading backtesting engine.
    Accounts for slippage, spread, and broker commission structures.
    Engineered to compound a micro-account ($10) against extreme bid-ask spreads.
    """
    def __init__(
        self, 
        initial_capital: float = 10.0, 
        slippage_bps: float = 2.0,
        fixed_spread: float = 0.01
    ):
        """
        :param initial_capital: Starting balance (e.g. $10 micro-account)
        :param slippage_bps: Slippage in basis points applied per trade
        :param fixed_spread: Fixed bid-ask spread in dollars (e.g., $0.01)
        """
        self.initial_capital = initial_capital
        self.current_capital = initial_capital
        self.slippage_bps = slippage_bps
        self.fixed_spread = fixed_spread
        self.positions = 0.0
        self.trade_history = []
        self.equity_curve = []
        
    def run_backtest_vectorized(self, df: pd.DataFrame, signal_series: pd.Series) -> Dict[str, Any]:
        """
        A professional, fully vectorized backtest engine for high-frequency 1-minute data.
        Replaces the naive loop to handle millions of rows instantly.
        
        :param df: DataFrame with 'close'
        :param signal_series: Series of desired positions (-1, 0, 1) or target allocations.
        """
        df = df.copy()
        df['target_position'] = signal_series
        
        # Calculate execution prices with fixed spread and slippage
        # Bid = close - spread/2, Ask = close + spread/2
        half_spread = self.fixed_spread / 2.0
        slippage_mult = self.slippage_bps / 10000.0
        
        df['ask'] = df['close'] + half_spread
        df['bid'] = df['close'] - half_spread
        df['exec_buy'] = df['ask'] * (1 + slippage_mult)
        df['exec_sell'] = df['bid'] * (1 - slippage_mult)

        # Vectorized capital & position tracking (simulated for fixed fractional allocation)
        # Note: True path-dependent compounding with strict $10 limits requires numba/cython for speed,
        # but we approximate compounding by tracking percentage returns with transaction costs.
        
        # Position changes
        df['position_change'] = df['target_position'].diff().fillna(df['target_position'])
        
        # Gross returns of the underlying
        df['underlying_return'] = df['close'].pct_change().fillna(0)
        
        # Strategy gross returns (previous position * return)
        df['strat_gross_return'] = df['target_position'].shift(1).fillna(0) * df['underlying_return']
        
        # Transaction costs in percentage terms
        # Cost to buy = (exec_buy - close) / close
        df['tcost_pct'] = np.where(
            df['position_change'] > 0,
            (df['exec_buy'] - df['close']) / df['close'],
            np.where(
                df['position_change'] < 0,
                (df['close'] - df['exec_sell']) / df['close'],
                0
            )
        )
        
        # Apply Webull regulatory fees to sales (SEC & FINRA)
        # SEC = 0.0000278 * value, FINRA is per share (approximated as 0.000166 / price)
        df['reg_fees_pct'] = np.where(
            df['position_change'] < 0,
            0.0000278 + (0.000166 / df['close']),
            0
        )
        
        df['total_tcost_pct'] = df['tcost_pct'] + df['reg_fees_pct']
        
        # Net returns
        df['strat_net_return'] = df['strat_gross_return'] - (abs(df['position_change']) * df['total_tcost_pct'])
        
        # Compounding equity curve starting from $10
        df['equity'] = self.initial_capital * (1 + df['strat_net_return']).cumprod()
        
        # Strict mark-to-market liquidation boundary (Bankruptcy check)
        df['is_bankrupt'] = df['equity'] <= 0
        if df['is_bankrupt'].any():
            bankrupt_idx = df[df['is_bankrupt']].index[0]
            df.loc[bankrupt_idx:, 'equity'] = 0.0
            
        final_equity = df['equity'].iloc[-1]
        
        return {
            'final_equity': final_equity,
            'total_return': (final_equity / self.initial_capital) - 1,
            'equity_curve': df[['equity']]
        }
