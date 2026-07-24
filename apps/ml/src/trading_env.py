import gym
import numpy as np
import pandas as pd
from gym import spaces
from gym.utils import seeding

class TradingSimulator:
    """ Implements core trading simulator tracking costs, trades, and portfolio values. """
    def __init__(self, steps, trading_cost_bps, time_cost_bps):
        self.trading_cost_bps = trading_cost_bps
        self.time_cost_bps = time_cost_bps
        self.steps = steps

        self.step = 0
        self.actions = np.zeros(self.steps)
        self.navs = np.ones(self.steps)
        self.market_navs = np.ones(self.steps)
        self.strategy_returns = np.zeros(self.steps)
        self.positions = np.zeros(self.steps)
        self.costs = np.zeros(self.steps)
        self.trades = np.zeros(self.steps)
        self.market_returns = np.zeros(self.steps)

    def reset(self):
        self.step = 0
        self.actions.fill(0)
        self.navs.fill(1)
        self.market_navs.fill(1)
        self.strategy_returns.fill(0)
        self.positions.fill(0)
        self.costs.fill(0)
        self.trades.fill(0)
        self.market_returns.fill(0)

    def take_step(self, action, market_return):
        """ Calculates NAVs, trading costs and reward based on an action and market return. """
        start_position = self.positions[max(0, self.step - 1)]
        start_nav = self.navs[max(0, self.step - 1)]
        start_market_nav = self.market_navs[max(0, self.step - 1)]
        
        self.market_returns[self.step] = market_return
        self.actions[self.step] = action

        end_position = action - 1  # 0: short, 1: neutral, 2: long
        n_trades = end_position - start_position
        self.positions[self.step] = end_position
        self.trades[self.step] = n_trades

        trade_costs = abs(n_trades) * self.trading_cost_bps
        time_cost = 0 if n_trades else self.time_cost_bps
        self.costs[self.step] = trade_costs + time_cost
        
        # Reward is the return of the position minus transaction costs
        reward = start_position * market_return - self.costs[max(0, self.step-1)]
        self.strategy_returns[self.step] = reward

        if self.step != 0:
            self.navs[self.step] = start_nav * (1 + self.strategy_returns[self.step])
            self.market_navs[self.step] = start_market_nav * (1 + self.market_returns[self.step])

        info = {'reward': reward, 'nav': self.navs[self.step], 'costs': self.costs[self.step]}
        self.step += 1
        return reward, info


class TradingEnvironment(gym.Env):
    """
    OpenAI Gym Environment for RL Trading Agents.
    Takes a pre-processed DataFrame containing features and returns.
    """
    metadata = {'render.modes': ['human']}

    def __init__(self, data: pd.DataFrame, trading_days=252, trading_cost_bps=1e-3, time_cost_bps=1e-4):
        self.trading_days = trading_days
        self.trading_cost_bps = trading_cost_bps
        self.time_cost_bps = time_cost_bps
        
        # Expects 'returns' to be the first column, and the rest to be features
        self.data = data.values
        self.min_values = self.data.min(axis=0)
        self.max_values = self.data.max(axis=0)
        
        self.simulator = TradingSimulator(steps=self.trading_days,
                                          trading_cost_bps=self.trading_cost_bps,
                                          time_cost_bps=self.time_cost_bps)
                                          
        self.action_space = spaces.Discrete(3) # Short, Neutral, Long
        self.observation_space = spaces.Box(self.min_values, self.max_values, dtype=np.float32)
        
        self.offset = 0
        self.current_step = 0
        self.reset()

    def seed(self, seed=None):
        self.np_random, seed = seeding.np_random(seed)
        return [seed]

    def reset(self):
        high = len(self.data) - self.trading_days - 1
        if high <= 0:
            self.offset = 0
        else:
            self.offset = np.random.randint(low=0, high=high)
        self.current_step = 0
        self.simulator.reset()
        return self.data[self.offset]

    def step(self, action):
        assert self.action_space.contains(action), f"{action} invalid"
        
        obs = self.data[self.offset + self.current_step]
        # Assumes the first column is the market return of that step
        market_return = obs[0] 
        
        reward, info = self.simulator.take_step(action=action, market_return=market_return)
        
        self.current_step += 1
        done = self.current_step >= self.trading_days
        
        next_obs = self.data[self.offset + self.current_step]
        
        return next_obs, reward, done, info
