import torch
import torch.nn as nn
import random
from collections import deque

class DQNAgent(nn.Module):
    """
    Chapter 22: Deep Reinforcement Learning
    A Deep Q-Network for trading. The agent observes the state (technical factors, positions),
    and outputs Q-values for discrete actions (0: Sell, 1: Hold, 2: Buy).
    """
    def __init__(self, state_size, action_size=3, hidden_size=64):
        super(DQNAgent, self).__init__()
        self.state_size = state_size
        self.action_size = action_size
        
        self.network = nn.Sequential(
            nn.Linear(state_size, hidden_size),
            nn.ReLU(),
            nn.Linear(hidden_size, hidden_size),
            nn.ReLU(),
            nn.Linear(hidden_size, action_size)
        )
        
    def forward(self, state):
        return self.network(state)

class ReplayBuffer:
    def __init__(self, capacity=10000):
        self.buffer = deque(maxlen=capacity)
        
    def push(self, state, action, reward, next_state, done):
        self.buffer.append((state, action, reward, next_state, done))
        
    def sample(self, batch_size):
        return random.sample(self.buffer, batch_size)
        
    def __len__(self):
        return len(self.buffer)
