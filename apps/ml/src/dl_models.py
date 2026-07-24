import torch
import torch.nn as nn
from torch.utils.data import DataLoader, TensorDataset

class LSTMForecaster(nn.Module):
    """
    Chapter 18: Recurrent Neural Networks
    An LSTM designed to forecast financial time-series.
    Takes a sequence of historical Alpha Factors and OHLCV data to predict forward returns.
    """
    def __init__(self, input_size, hidden_size=64, num_layers=2, output_size=1, dropout=0.2):
        super(LSTMForecaster, self).__init__()
        self.hidden_size = hidden_size
        self.num_layers = num_layers
        
        self.lstm = nn.LSTM(
            input_size=input_size, 
            hidden_size=hidden_size,
            num_layers=num_layers,
            batch_first=True,
            dropout=dropout if num_layers > 1 else 0
        )
        
        self.fc = nn.Linear(hidden_size, output_size)

    def forward(self, x):
        # Initialize hidden state and cell state
        h0 = torch.zeros(self.num_layers, x.size(0), self.hidden_size).to(x.device)
        c0 = torch.zeros(self.num_layers, x.size(0), self.hidden_size).to(x.device)
        
        # Forward propagate LSTM
        out, _ = self.lstm(x, (h0, c0))
        
        # Decode the hidden state of the last time step
        out = self.fc(out[:, -1, :])
        return out

class TransformerForecaster(nn.Module):
    """
    Chapter 19: Attention and Transformers
    Time-Series Transformer using Multi-Head Self-Attention for identifying long-range
    dependencies in market regimes and sentiment patterns.
    """
    def __init__(self, input_size, num_heads=4, hidden_size=64, num_layers=2, output_size=1, dropout=0.2):
        super(TransformerForecaster, self).__init__()
        
        # Linear layer to project input features to hidden_size for the transformer
        self.embedding = nn.Linear(input_size, hidden_size)
        
        encoder_layer = nn.TransformerEncoderLayer(
            d_model=hidden_size, 
            nhead=num_heads, 
            dropout=dropout,
            batch_first=True
        )
        self.transformer = nn.TransformerEncoder(encoder_layer, num_layers=num_layers)
        self.fc = nn.Linear(hidden_size, output_size)

    def forward(self, x):
        # Project inputs
        x = self.embedding(x)
        
        # We don't apply positional encoding here for simplicity, but in a production 
        # system you would add sinusoidal PE before the transformer.
        out = self.transformer(x)
        
        # Use the mean of the sequence outputs (or just the last element)
        out = out.mean(dim=1)
        out = self.fc(out)
        return out
