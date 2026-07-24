import torch
import torch.nn as nn

class StackedLSTMWithEmbeddings(nn.Module):
    """
    Chapter 19: Stacked LSTM with Feature Embeddings.
    Handles continuous Alpha Factors and embeds categorical data (like month, day of week, or sector)
    into a dense continuous space before feeding it into the LSTM.
    """
    def __init__(self, num_continuous_features, categorical_embedding_sizes, hidden_size=64, num_layers=2, output_size=1, dropout=0.2):
        """
        categorical_embedding_sizes: List of tuples (num_categories, embedding_dim)
        Example: [(12, 4)] for months (12 categories -> 4D embedding)
        """
        super(StackedLSTMWithEmbeddings, self).__init__()
        
        # Create embedding layers for each categorical feature
        self.embeddings = nn.ModuleList([
            nn.Embedding(num_cats, emb_dim) for num_cats, emb_dim in categorical_embedding_sizes
        ])
        
        # Calculate total embedding size
        total_emb_size = sum(emb_dim for _, emb_dim in categorical_embedding_sizes)
        lstm_input_size = num_continuous_features + total_emb_size
        
        self.hidden_size = hidden_size
        self.num_layers = num_layers
        
        self.lstm = nn.LSTM(
            input_size=lstm_input_size, 
            hidden_size=hidden_size,
            num_layers=num_layers,
            batch_first=True,
            dropout=dropout if num_layers > 1 else 0
        )
        
        self.fc1 = nn.Linear(hidden_size, hidden_size // 2)
        self.relu = nn.ReLU()
        self.fc2 = nn.Linear(hidden_size // 2, output_size)

    def forward(self, continuous_x, categorical_x):
        """
        continuous_x: shape (batch, seq_len, num_continuous_features)
        categorical_x: shape (batch, seq_len, num_categorical_features)
        """
        batch_size, seq_len, _ = continuous_x.shape
        
        # Process each categorical feature through its embedding layer
        embedded_features = []
        for i, emb_layer in enumerate(self.embeddings):
            # categorical_x[:, :, i] gives the i-th categorical feature for all sequences in the batch
            cat_feat = categorical_x[:, :, i].long()
            embedded = emb_layer(cat_feat) # Shape: (batch, seq_len, emb_dim)
            embedded_features.append(embedded)
            
        # Concatenate continuous features and all embedded categorical features along the feature dimension
        if embedded_features:
            embedded_concat = torch.cat(embedded_features, dim=2)
            lstm_input = torch.cat([continuous_x, embedded_concat], dim=2)
        else:
            lstm_input = continuous_x
            
        # Initialize hidden and cell states
        h0 = torch.zeros(self.num_layers, batch_size, self.hidden_size).to(continuous_x.device)
        c0 = torch.zeros(self.num_layers, batch_size, self.hidden_size).to(continuous_x.device)
        
        # LSTM forward pass
        out, _ = self.lstm(lstm_input, (h0, c0))
        
        # We only care about the output at the final time step
        out = out[:, -1, :]
        
        out = self.relu(self.fc1(out))
        out = self.fc2(out)
        
        return out
