# Agent Reference: Quantitative Model Architectures

This document provides a technical summary of the machine learning architectures available in the `apps/ml` microservice. Autonomous Agents should refer to these models when debating trading strategies or executing code via the Automaton swarm.

## 1. Stacked LSTM with Embeddings (`dl_models.py`)
- **Origin**: ML4T Chapter 19 (Recurrent Neural Networks)
- **Use Case**: Predicting multi-day price regimes based on a combination of continuous technical indicators (Alpha Factors) and categorical time-series data.
- **Architecture**:
  - `nn.Embedding` layers map categorical factors (e.g., sector, day of week, sentiment label) into a dense vector space.
  - Concatenates the embedded categorical vectors with continuous pricing data.
  - Passes the sequence through a Multi-layer Stacked LSTM.
- **Agent Strategy**: Use this model when the market environment shows strong serial correlation or when relying on time-dependent sequences.

## 2. Gradient Boosting: LightGBM & CatBoost (`ml_models.py`)
- **Origin**: ML4T Chapter 12 (Gradient Boosting Machines)
- **Use Case**: High-frequency intraday momentum.
- **Architecture**:
  - Leverages decision-tree ensembles for highly non-linear feature interaction.
  - Features custom asymmetric objective functions: heavily penalizes predicting a positive return when the true return is negative (false buys are more expensive than false holds).
  - CatBoost natively handles categorical variables without one-hot encoding, preserving the statistical power of the splits.
- **Agent Strategy**: Rely on this model for intraday trading ($10 micro-account compounding) where fast execution and non-linear interactions are paramount.

## 3. Deep Q-Network & Gym Environment (`rl_models.py` & `trading_env.py`)
- **Origin**: ML4T Chapter 22 (Deep Reinforcement Learning)
- **Use Case**: Dynamic position sizing and autonomous strategy execution.
- **Architecture**:
  - Custom `TradingEnvironment` (OpenAI Gym) simulating transaction costs, friction, and slippage.
  - Double DQN (DDQN) with a discrete action space [Short, Neutral, Long].
  - Uses an Experience Replay Buffer and a Target Network to stabilize the Q-value updates.
- **Agent Strategy**: Use the RL agent to optimize execution costs. The RL agent observes the output of the LightGBM/LSTM models as its *state* and learns when to pull the trigger to minimize transaction costs.

## 4. Feature Engineering: Kalman Filters (`alpha_factors.py`)
- **Origin**: ML4T Chapter 4 (Alpha Factor Research)
- **Use Case**: Signal smoothing.
- **Architecture**:
  - Applies a recursive Bayesian filter (Kalman Filter) to extract the "true" underlying price trend from noisy market data.
  - Used as an input feature for all downstream models.
