import torch
import torch.nn as nn
import torch.optim as optim
import random
import numpy as np
from collections import deque

class DDQN(nn.Module):
    """
    Chapter 22: Deep Reinforcement Learning
    Double Deep Q-Network Architecture.
    """
    def __init__(self, state_dim, action_dim=3, hidden_dim=64):
        super(DDQN, self).__init__()
        self.fc1 = nn.Linear(state_dim, hidden_dim)
        self.fc2 = nn.Linear(hidden_dim, hidden_dim)
        self.fc3 = nn.Linear(hidden_dim, action_dim)
        
    def forward(self, x):
        x = torch.relu(self.fc1(x))
        x = torch.relu(self.fc2(x))
        return self.fc3(x)

class DQNAgent:
    """
    Deep Q-Learning Agent with Experience Replay and Target Network.
    Designed to trade in the custom OpenAI Gym TradingEnvironment.
    """
    def __init__(self, state_dim, action_dim=3, lr=1e-4, gamma=0.99, epsilon_start=1.0, epsilon_end=0.01, epsilon_decay=0.995, buffer_size=100000):
        self.state_dim = state_dim
        self.action_dim = action_dim
        self.gamma = gamma
        self.epsilon = epsilon_start
        self.epsilon_end = epsilon_end
        self.epsilon_decay = epsilon_decay
        
        # Policy and Target networks
        self.policy_net = DDQN(state_dim, action_dim)
        self.target_net = DDQN(state_dim, action_dim)
        self.target_net.load_state_dict(self.policy_net.state_dict())
        self.target_net.eval()
        
        self.optimizer = optim.Adam(self.policy_net.parameters(), lr=lr)
        self.memory = deque(maxlen=buffer_size)
        
    def select_action(self, state):
        """Epsilon-greedy action selection."""
        if random.random() < self.epsilon:
            return random.randrange(self.action_dim)
        else:
            with torch.no_grad():
                state_tensor = torch.FloatTensor(state).unsqueeze(0)
                q_values = self.policy_net(state_tensor)
                return q_values.argmax(dim=1).item()
                
    def store_transition(self, state, action, reward, next_state, done):
        self.memory.append((state, action, reward, next_state, done))
        
    def update(self, batch_size=32):
        if len(self.memory) < batch_size:
            return
            
        batch = random.sample(self.memory, batch_size)
        state_batch = torch.FloatTensor(np.array([t[0] for t in batch]))
        action_batch = torch.LongTensor(np.array([t[1] for t in batch])).unsqueeze(1)
        reward_batch = torch.FloatTensor(np.array([t[2] for t in batch]))
        next_state_batch = torch.FloatTensor(np.array([t[3] for t in batch]))
        done_batch = torch.FloatTensor(np.array([t[4] for t in batch]))
        
        # Current Q values
        q_values = self.policy_net(state_batch).gather(1, action_batch).squeeze()
        
        # Double DQN: Use policy net to select action, target net to evaluate it
        with torch.no_grad():
            next_actions = self.policy_net(next_state_batch).argmax(1).unsqueeze(1)
            next_q_values = self.target_net(next_state_batch).gather(1, next_actions).squeeze()
            target_q_values = reward_batch + (1 - done_batch) * self.gamma * next_q_values
            
        loss = nn.MSELoss()(q_values, target_q_values)
        
        self.optimizer.zero_grad()
        loss.backward()
        # Gradient clipping
        for param in self.policy_net.parameters():
            if param.grad is not None:
                param.grad.data.clamp_(-1, 1)
        self.optimizer.step()
        
        # Decay epsilon
        self.epsilon = max(self.epsilon_end, self.epsilon * self.epsilon_decay)
        
    def update_target_network(self):
        self.target_net.load_state_dict(self.policy_net.state_dict())
