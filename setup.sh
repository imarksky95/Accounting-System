#!/bin/bash

# ============================================================================
# Workscale P2P System - Quick Setup Script
# ============================================================================

echo "🚀 Starting Workscale P2P System Setup..."
echo ""

# Check Node.js
echo "📦 Checking Node.js installation..."
if ! command -v node &> /dev/null; then
    echo "❌ Node.js is not installed. Please install Node.js 18+ first."
    exit 1
fi
echo "✅ Node.js $(node --version) found"

# Check PostgreSQL
echo "📦 Checking PostgreSQL installation..."
if ! command -v psql &> /dev/null; then
    echo "❌ PostgreSQL is not installed. Please install PostgreSQL 14+ first."
    exit 1
fi
echo "✅ PostgreSQL found"

# Install dependencies
echo ""
echo "📥 Installing Node.js dependencies..."
npm install

# Create necessary directories
echo ""
echo "📁 Creating required directories..."
mkdir -p uploads logs
chmod 755 uploads logs
echo "✅ Directories created: uploads, logs"

# Setup environment file
echo ""
echo "⚙️  Setting up environment configuration..."
if [ ! -f .env ]; then
    cp .env.example .env
    echo "✅ .env file created from .env.example"
    echo "⚠️  Please edit .env file with your database credentials"
else
    echo "ℹ️  .env file already exists"
fi

# Database setup prompt
echo ""
read -p "📊 Do you want to create the database now? (y/n) " -n 1 -r
echo
if [[ $REPLY =~ ^[Yy]$ ]]; then
    echo ""
    read -p "Enter PostgreSQL database name (default: workscale_p2p): " DB_NAME
    DB_NAME=${DB_NAME:-workscale_p2p}
    
    echo "Creating database: $DB_NAME..."
    createdb $DB_NAME 2>/dev/null || echo "Database may already exist, continuing..."
    
    echo "Running database schema..."
    psql -d $DB_NAME -f database/schema.sql
    
    if [ $? -eq 0 ]; then
        echo "✅ Database setup completed successfully!"
    else
        echo "❌ Database setup failed. Please check your PostgreSQL credentials."
    fi
fi

echo ""
echo "============================================================================"
echo "✅ Setup Complete!"
echo "============================================================================"
echo ""
echo "Next steps:"
echo "1. Edit .env file with your configuration"
echo "2. Update database credentials in .env"
echo "3. Run 'npm run dev' to start the development server"
echo "4. Run 'npm run cron:ca-monitor' to start the CA monitoring job (optional)"
echo ""
echo "📖 Documentation:"
echo "   - README.md - Complete system documentation"
echo "   - API_DOCUMENTATION.md - API endpoints reference"
echo ""
echo "🌐 Server will run on: http://localhost:3000"
echo "🔍 Health check: http://localhost:3000/health"
echo ""
echo "Happy coding! 🎉"
echo ""
