# Google Cloud SQL Setup Guide

## 📋 Prerequisites

- Google Cloud account with billing enabled
- Project: **AcctgSystem** (ID: `acctgsystem`)
- gcloud CLI installed

## 🚀 Step-by-Step Setup

### Step 1: Create Cloud SQL Instance

```bash
# Login to Google Cloud
gcloud auth login

# Set your project
gcloud config set project acctgsystem

# Create Cloud SQL PostgreSQL instance
gcloud sql instances create workscale-p2p-db \
  --database-version=POSTGRES_14 \
  --tier=db-f1-micro \
  --region=us-central1 \
  --root-password=YOUR_STRONG_PASSWORD \
  --storage-type=SSD \
  --storage-size=10GB \
  --storage-auto-increase \
  --backup-start-time=03:00 \
  --enable-bin-log \
  --maintenance-window-day=SUN \
  --maintenance-window-hour=4

# Wait for instance creation (takes 5-10 minutes)
gcloud sql instances list
```

### Step 2: Create Database

```bash
# Create the database
gcloud sql databases create workscale_p2p \
  --instance=workscale-p2p-db

# Verify database creation
gcloud sql databases list --instance=workscale-p2p-db
```

### Step 3: Configure Database User

```bash
# Create a dedicated user (optional but recommended)
gcloud sql users create p2p_admin \
  --instance=workscale-p2p-db \
  --password=YOUR_USER_PASSWORD

# Or use the default postgres user
gcloud sql users set-password postgres \
  --instance=workscale-p2p-db \
  --password=YOUR_POSTGRES_PASSWORD
```

### Step 4: Setup Connection - Option A (Cloud SQL Proxy - Recommended)

**For Local Development:**

```bash
# Download Cloud SQL Proxy
wget https://dl.google.com/cloudsql/cloud_sql_proxy.linux.amd64 -O cloud_sql_proxy
chmod +x cloud_sql_proxy

# Create service account
gcloud iam service-accounts create p2p-sql-client \
  --display-name="P2P SQL Client"

# Grant Cloud SQL Client role
gcloud projects add-iam-policy-binding acctgsystem \
  --member="serviceAccount:p2p-sql-client@acctgsystem.iam.gserviceaccount.com" \
  --role="roles/cloudsql.client"

# Create and download service account key
gcloud iam service-accounts keys create gcp-service-account-key.json \
  --iam-account=p2p-sql-client@acctgsystem.iam.gserviceaccount.com

# Move key to project directory
mv gcp-service-account-key.json /workspaces/Accounting-System/

# Start Cloud SQL Proxy
./cloud_sql_proxy -instances=acctgsystem:us-central1:workscale-p2p-db=tcp:5432 \
  -credential_file=./gcp-service-account-key.json
```

**Update your `.env` file:**
```env
DB_HOST=127.0.0.1
DB_PORT=5432
DB_NAME=workscale_p2p
DB_USER=postgres
DB_PASSWORD=YOUR_POSTGRES_PASSWORD
DB_SSL=false
GCP_PROJECT_ID=acctgsystem
GOOGLE_APPLICATION_CREDENTIALS=./gcp-service-account-key.json
```

### Step 4: Setup Connection - Option B (Public IP)

**Enable Public IP and whitelist your IP:**

```bash
# Get your current public IP
curl ifconfig.me

# Whitelist your IP (replace YOUR_IP with actual IP)
gcloud sql instances patch workscale-p2p-db \
  --authorized-networks=YOUR_IP

# Get the public IP of your Cloud SQL instance
gcloud sql instances describe workscale-p2p-db --format="value(ipAddresses[0].ipAddress)"
```

**Update your `.env` file:**
```env
DB_HOST=YOUR_CLOUD_SQL_PUBLIC_IP
DB_PORT=5432
DB_NAME=workscale_p2p
DB_USER=postgres
DB_PASSWORD=YOUR_POSTGRES_PASSWORD
DB_SSL=true
GCP_PROJECT_ID=acctgsystem
```

### Step 5: Initialize Database Schema

**Using Cloud SQL Proxy:**
```bash
# Make sure proxy is running, then:
psql "host=127.0.0.1 port=5432 dbname=workscale_p2p user=postgres" -f database/schema.sql
```

**Using Public IP:**
```bash
psql "host=YOUR_CLOUD_SQL_PUBLIC_IP port=5432 dbname=workscale_p2p user=postgres sslmode=require" -f database/schema.sql
```

**Or use gcloud:**
```bash
# Import schema via gcloud
gcloud sql import sql workscale-p2p-db gs://YOUR_BUCKET/schema.sql \
  --database=workscale_p2p

# First upload schema to Cloud Storage
gsutil mb -p acctgsystem gs://acctgsystem-p2p-backup
gsutil cp database/schema.sql gs://acctgsystem-p2p-backup/
```

### Step 6: Test Connection

```bash
# Test connection
node -e "
const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
});

pool.query('SELECT NOW()', (err, res) => {
  if (err) {
    console.error('❌ Connection failed:', err);
  } else {
    console.log('✅ Connected successfully!');
    console.log('Server time:', res.rows[0].now);
  }
  pool.end();
});
"
```

---

## 🐳 Deployment on Google Cloud Run (Optional)

### Deploy Your API to Cloud Run

```bash
# Build container image
gcloud builds submit --tag gcr.io/acctgsystem/p2p-api

# Deploy to Cloud Run with Cloud SQL connection
gcloud run deploy p2p-api \
  --image gcr.io/acctgsystem/p2p-api \
  --platform managed \
  --region us-central1 \
  --allow-unauthenticated \
  --add-cloudsql-instances acctgsystem:us-central1:workscale-p2p-db \
  --set-env-vars "DB_HOST=/cloudsql/acctgsystem:us-central1:workscale-p2p-db" \
  --set-env-vars "DB_NAME=workscale_p2p" \
  --set-env-vars "DB_USER=postgres" \
  --set-secrets "DB_PASSWORD=cloud-sql-password:latest" \
  --memory 512Mi \
  --cpu 1 \
  --min-instances 0 \
  --max-instances 10
```

---

## 🔒 Security Best Practices

### 1. Use Secret Manager

```bash
# Create secret for database password
echo -n "YOUR_STRONG_PASSWORD" | gcloud secrets create cloud-sql-password \
  --data-file=-

# Grant access to service account
gcloud secrets add-iam-policy-binding cloud-sql-password \
  --member="serviceAccount:p2p-sql-client@acctgsystem.iam.gserviceaccount.com" \
  --role="roles/secretmanager.secretAccessor"

# Access in your app:
# const { SecretManagerServiceClient } = require('@google-cloud/secret-manager');
```

### 2. Enable SSL/TLS

```bash
# Require SSL connections
gcloud sql instances patch workscale-p2p-db \
  --require-ssl
```

### 3. Configure Firewall Rules

```bash
# For production, use private IP instead of public IP
gcloud sql instances patch workscale-p2p-db \
  --network=default \
  --no-assign-ip
```

---

## 📊 Monitoring & Backup

### Enable Monitoring

```bash
# View instance operations
gcloud sql operations list --instance=workscale-p2p-db

# View logs
gcloud sql operations describe OPERATION_ID
```

### Automated Backups

```bash
# List backups
gcloud sql backups list --instance=workscale-p2p-db

# Create on-demand backup
gcloud sql backups create --instance=workscale-p2p-db

# Restore from backup
gcloud sql backups restore BACKUP_ID \
  --backup-instance=workscale-p2p-db \
  --instance=workscale-p2p-db
```

### Export Database

```bash
# Export to Cloud Storage
gcloud sql export sql workscale-p2p-db gs://acctgsystem-p2p-backup/backup-$(date +%Y%m%d).sql \
  --database=workscale_p2p
```

---

## 💰 Cost Optimization

### Current Configuration Cost Estimate:
- **Instance Type**: db-f1-micro (shared CPU, 0.6 GB RAM)
- **Storage**: 10 GB SSD
- **Estimated Cost**: ~$10-15/month

### Scale Up for Production:
```bash
# Upgrade to higher tier
gcloud sql instances patch workscale-p2p-db \
  --tier=db-custom-2-8192  # 2 vCPU, 8 GB RAM
```

### Scale Down for Development:
```bash
# Use smallest instance
gcloud sql instances patch workscale-p2p-db \
  --tier=db-f1-micro
```

---

## 🔧 Troubleshooting

### Connection Refused

```bash
# Check instance status
gcloud sql instances describe workscale-p2p-db

# Check if proxy is running
ps aux | grep cloud_sql_proxy

# Restart proxy
killall cloud_sql_proxy
./cloud_sql_proxy -instances=acctgsystem:us-central1:workscale-p2p-db=tcp:5432
```

### SSL/TLS Errors

```env
# Try with SSL disabled for testing
DB_SSL=false

# Or configure SSL properly
DB_SSL=true
```

### Authentication Failed

```bash
# Reset postgres password
gcloud sql users set-password postgres \
  --instance=workscale-p2p-db \
  --password=NEW_PASSWORD
```

### Can't Connect from Cloud Run

```bash
# Verify Cloud SQL connection name
gcloud sql instances describe workscale-p2p-db \
  --format="value(connectionName)"

# Ensure service account has cloudsql.client role
gcloud projects add-iam-policy-binding acctgsystem \
  --member="serviceAccount:SERVICE_ACCOUNT" \
  --role="roles/cloudsql.client"
```

---

## 📚 Quick Commands Reference

```bash
# List instances
gcloud sql instances list

# Describe instance
gcloud sql instances describe workscale-p2p-db

# List databases
gcloud sql databases list --instance=workscale-p2p-db

# List users
gcloud sql users list --instance=workscale-p2p-db

# Connect via Cloud Shell
gcloud sql connect workscale-p2p-db --user=postgres --database=workscale_p2p

# Delete instance (careful!)
gcloud sql instances delete workscale-p2p-db
```

---

## 🎯 Next Steps

1. ✅ Create Cloud SQL instance
2. ✅ Setup connection (Proxy or Public IP)
3. ✅ Initialize database schema
4. ✅ Test connection
5. ✅ Update application `.env` file
6. ✅ Deploy to Cloud Run (optional)
7. ✅ Setup monitoring and backups

---

**Your Cloud SQL instance will be available at:**
- **Connection Name**: `acctgsystem:us-central1:workscale-p2p-db`
- **Region**: us-central1
- **Database**: workscale_p2p

**Need help?** Check the [Cloud SQL documentation](https://cloud.google.com/sql/docs/postgres)
