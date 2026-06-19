#!/bin/bash
echo "Starting backend server..."
cd "$(dirname "$0")"
node src/index.js 2>&1 | tee backend.log
