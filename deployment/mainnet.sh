#!/bin/bash

echo "⚡ Deploying to Sui Mainnet..."
echo "⚠️  WARNING: This is mainnet. Real gas will be spent."
echo ""
read -p "Continue? (y/N) " -n 1 -r
echo
if [[ ! $REPLY =~ ^[Yy]$ ]]; then
  echo "Deployment cancelled"
  exit 1
fi

cd contracts

# Build contracts
echo "Building Move contracts..."
sui move build

# Deploy
echo "Publishing to mainnet..."
sui client publish \
  --gas-budget 100000000 \
  --network mainnet

echo "✅ Mainnet deployment complete"
echo "Update .env with mainnet PACKAGE_ID and addresses"
