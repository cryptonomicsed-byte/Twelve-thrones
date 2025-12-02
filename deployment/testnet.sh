#!/bin/bash

echo "🧪 Deploying to Sui Testnet..."

cd contracts

# Build contracts
echo "Building Move contracts..."
sui move build

# Deploy
echo "Publishing to testnet..."
sui client publish \
  --gas-budget 100000000 \
  --network testnet

echo "✅ Deployment complete"
echo "Save the PACKAGE_ID from above and update .env"
