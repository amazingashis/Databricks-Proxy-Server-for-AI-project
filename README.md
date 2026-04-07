# Databricks Proxy Server for AI Project

Run AI calls through your own machine/network so Databricks only sees your IP (laptop NAT, office egress, or fixed NAT gateway), not Cursor cloud IPs.

## Architecture

Flow:

Cursor -> localhost proxy -> Databricks serving endpoint

## What You Need to Configure

1. Databricks personal access token (PAT) with permission to invoke serving endpoints.
2. Databricks endpoint URL (already known):

	 https://dbc-9817e39812789.cloud.databricks.com/serving-endpoints/databricks-claude-sonnet-4-6/invocations

3. Databricks IP Access List (allowlist) containing only your outbound public IP (or NAT gateway IP).
4. Cursor configured to call your local proxy URL instead of Databricks directly.

## Local Proxy Setup

### 0) Prerequisites - Install Node.js

If you get `npm: command not found` or `npm is not recognized`, install Node.js first:

**Windows:**
1. Download Node.js from https://nodejs.org (LTS version recommended)
2. Run the installer and follow the setup wizard
3. Restart your terminal/PowerShell after installation
4. **Fix PowerShell execution policy** (if you get "running scripts is disabled" error):
   ```powershell
   # Option 1: Allow scripts for current user (recommended)
   Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser
   
   # Option 2: Use Command Prompt instead of PowerShell
   # Open cmd.exe instead of PowerShell
   
   # Option 3: Use npx prefix for one-time commands
   npx --version
   ```
5. Verify installation: `node --version` and `npm --version`

**macOS:**
```bash
# Using Homebrew (recommended)
brew install node

# Or download from https://nodejs.org
```

**Linux:**
```bash
# Ubuntu/Debian
sudo apt update && sudo apt install nodejs npm

# CentOS/RHEL
sudo yum install nodejs npm
```

### 1) Install dependencies

```bash
npm install
```

### 2) Configure environment variables

```bash
cp .env.example .env
```

Then edit .env and set:

- DATABRICKS_TOKEN=your_pat
- DATABRICKS_ENDPOINT=your_databricks_invocations_url
- HOST=127.0.0.1
- PORT=8787

### 3) Start proxy

```bash
npm start
```

Health check:

```bash
# Unix/Linux/macOS
curl http://127.0.0.1:8787/health

# Windows PowerShell
Invoke-RestMethod -Uri "http://127.0.0.1:8787/health"
```

## Verify Proxy Can Reach Databricks

Use a request body in the exact format your serving endpoint expects. Example test call:

```bash
# Unix/Linux/macOS
curl -X POST http://127.0.0.1:8787/v1/invocations \
	-H "Content-Type: application/json" \
	-d '{
		"messages": [
			{"role": "user", "content": "Hello from local proxy"}
		],
		"max_tokens": 128
	}'

# Windows PowerShell
$body = @{
	messages = @(
		@{ role = "user"; content = "Hello from local proxy" }
	)
	max_tokens = 128
} | ConvertTo-Json -Depth 3

Invoke-RestMethod -Uri "http://127.0.0.1:8787/v1/invocations" `
	-Method POST `
	-ContentType "application/json" `
	-Body $body
```

If this succeeds, Databricks sees only your machine/network egress IP.

## Cursor Configuration

Point Cursor at your local proxy URL:

- Base URL: http://127.0.0.1:8787
- Path used by client: /v1/invocations

Resulting request target from Cursor should be:

http://127.0.0.1:8787/v1/invocations

The proxy injects Authorization: Bearer <DATABRICKS_TOKEN> server-side, so your token is not exposed in Cursor request payloads.

## Databricks IP ACL Configuration

In Databricks workspace admin settings:

1. Enable IP access lists (if not already enabled).
2. Add allowlist entry for only your outbound public IP/CIDR.
3. Remove or avoid adding Cursor/cloud egress IP ranges.
4. Keep your proxy host inside that allowed network path.

Find your current public IP:

```bash
# Unix/Linux/macOS
curl https://ifconfig.me

# Windows PowerShell
Invoke-RestMethod -Uri "https://ifconfig.me"
```

If your ISP IP changes frequently, use a static egress/NAT gateway and allowlist that static IP.

## Production Notes

- Keep this proxy private to localhost or trusted internal network.
- Do not commit .env or tokens.
- Rotate PAT regularly.
- If Cursor runs on a different machine, bind HOST=0.0.0.0 and restrict with firewall rules to trusted source IPs only.

## API Exposed by This Proxy

- GET /health
- POST /v1/invocations

## Troubleshooting

### "connection to private IP is blocked" / SSRF Error

If Cursor gives you `ssrf_blocked` or "connection to private IP is blocked" error, this means Cursor blocks localhost connections for security. Solutions:

#### Solution 1: Use ngrok tunnel (Recommended)

Install and use ngrok to expose your local proxy publicly:

```bash
# Install ngrok: https://ngrok.com/download
# After installation and auth:

ngrok http 8787
```

This gives you a public URL like `https://abc123.ngrok.io`. Configure Cursor to use:
- Base URL: `https://abc123.ngrok.io` 
- Path: `/v1/invocations`

#### Solution 2: Deploy proxy to cloud

Deploy the proxy to a cloud service (AWS EC2, Google Cloud, etc.) instead of running locally. Update your environment variables and configure Cursor to use the cloud URL.

#### Solution 3: Use localhost bypass (if supported)

Some versions of Cursor may accept these localhost alternatives:
- `http://localhost:8787` (instead of 127.0.0.1)
- `http://[::1]:8787` (IPv6 localhost)

#### Solution 4: Edit hosts file (Advanced)

Add a custom domain pointing to localhost in your hosts file:

**Windows:** `C:\Windows\System32\drivers\etc\hosts`
**macOS/Linux:** `/etc/hosts`

Add line:
```
127.0.0.1 my-databricks-proxy.local
```

Then use `http://my-databricks-proxy.local:8787` in Cursor.

**Security Note:** Solutions 1-2 expose your proxy to the internet. Ensure your Databricks token is secure and consider adding authentication to the proxy for production use.