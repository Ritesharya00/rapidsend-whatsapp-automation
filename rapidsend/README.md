# RapidSend - WhatsApp Automation Platform

This is a complete WhatsApp Automation platform using Node.js (Backend) and React/Vite (Frontend) with SQLite for data storage.

## 🚀 How to Run Locally

### Prerequisites
1. Install [Node.js](https://nodejs.org/) (v18 or higher recommended)
2. You only need the `sqlite3` dependency which is included in `package.json`.

### Step 1: Start the Backend
Open a terminal, navigate to the `rapidsend` directory, and run:

```bash
cd "C:\Users\Vivek Kumar\Downloads\Rappid send whatsapp\rapidsend"

# Install dependencies (only needed the first time)
npm install
cd backend
npm install
cd ..

# Run using Node
node backend/server.js

# OR Run using PM2 (for crash-proof background running)
npm install -g pm2
pm2 start backend/ecosystem.config.js
pm2 save
pm2 logs
```
*(Note: If you are copying commands into PowerShell, do not copy the `>` or `>>` symbols at the start of the line)*

### Step 2: Start the Frontend
Open a **new** terminal, navigate to the `frontend` directory, and run:

```bash
cd "C:\Users\Vivek Kumar\Downloads\Rappid send whatsapp\rapidsend\frontend"

# Install dependencies
npm install

# Start the React Vite server
npm run dev
```

The app will be available at: `http://localhost:5173`

---

## 🌍 How to Deploy for FREE

Because this application uses **SQLite** (a file-based database) and **Baileys** (which stores WhatsApp session files locally), you cannot deploy the backend to "serverless" platforms like Vercel, because they delete local files on every request. You need a server with a **persistent disk** (a virtual machine).

Here is the best free stack for this project:

### 1. Frontend (Free Forever) - VERCEL or NETLIFY
Since the frontend is just React/Vite, it can be hosted anywhere for free.
- **Provider:** [Vercel](https://vercel.com) or [Netlify](https://netlify.com)
- **How:** 
  1. Upload your code to a free GitHub repository.
  2. Log into Vercel/Netlify and click "Import Project".
  3. Select your GitHub repository.
  4. Build command: `npm run build`
  5. Publish directory: `dist`
  6. Add environment variable: `VITE_API_URL` = `<your-live-backend-url>`

### 2. Backend + DB (Free Options)
Because of the SQLite database (`database.sqlite`) and WhatsApp credentials (`backend/sessions/`), you must deploy to a service that gives you a persistent file system.

**Option A: Render.com (Free Tier With Caveat)**
- **Provider:** [Render](https://render.com) (Web Service)
- **Warning:** Render's free tier spins down after 15 minutes of inactivity and clears the local file system on restart. This means **you will lose your DB data and WhatsApp login** when the server restarts. 
- **Solution:** To fix this on Render, you need to upgrade to the $7/mo plan to attach a "Persistent Disk".

**Option B: Oracle Cloud (Free Forever VM)**
*This is the best 100% free option for SQLite applications.*
- **Provider:** [Oracle Cloud Free Tier](https://www.oracle.com/cloud/free/)
- **What you get:** 2 AMD Compute VMs entirely free forever.
- **How:**
  1. Create an Oracle Cloud account and launch a free Ubuntu VM.
  2. SSH into your VM and install Node.js and PM2.
  3. Copy your project files to the VM (using FTP/SCP or git clone).
  4. Run `npm install` and `pm2 start backend/ecosystem.config.js`.
  5. Your DB and sessions will be saved permanently on the server's hard drive!

**Option C: Koyeb (Free Tier)**
- **Provider:** [Koyeb](https://www.koyeb.com/) 
- **What you get:** 1 Free Nano instance.
- **Note:** Like Render, the ephemeral storage will wipe sessions. However, you can attach a database.

### 💡 Alternative: Move DB to the Cloud (Turso/Supabase)
If you want to use free hosts like **Render**, **Railway**, or **Glitch** without losing data, you should change the database from local SQLite to a cloud DB:
1. **Database:** Use [Turso](https://turso.tech/) (Free Edge SQLite) or [Supabase](https://supabase.com/) (Free PostgreSQL).
2. **WhatsApp Sessions:** Baileys supports storing auth states in a database instead of local files. You would need to update `sessionManager.js` to save the WhatsApp session keys into the cloud DB instead of the `sessions/` folder.
Once those two things are in the cloud, you can host the Node.js backend on any free tier platform!
