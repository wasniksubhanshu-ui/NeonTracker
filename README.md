# NeonTracker — AI Personal Finance & Expense Analyzer

Full-stack React 19 + TypeScript + Vite 8 + Tailwind CSS v4 + Express + Firebase + Gemini AI personal finance analyzer, multi-CSV/Excel manager, and precision AI financial calculator.

## Run Locally in VS Code

### 1. Prerequisites
- **Node.js 20+** (recommended: Node.js 22 LTS)
- **VS Code** (install the prompted workspace extensions from `.vscode/extensions.json` for Tailwind CSS v4, ESLint, Prettier, and Firestore Rules support)

### 2. Install Dependencies
Open this folder in VS Code, open the integrated terminal (`Ctrl + \``), and run:

```bash
npm install
```

### 3. Configure Environment Variables
Create a `.env` file in the project root by copying `.env.example`:

```bash
# macOS / Linux
cp .env.example .env

# Windows PowerShell
Copy-Item .env.example .env
```

Edit `.env` and add your Gemini API key:

```env
GEMINI_API_KEY="your_actual_gemini_api_key"
PORT="3000"
APP_URL="http://localhost:3000"
```

### 4. Start the App
Run from the VS Code terminal:

```bash
npm run dev
```

Or press **F5** in VS Code (`Start NeonTracker (Full-Stack Server)`) or run **Terminal > Run Task > `dev: Start NeonTracker`**.

Then open **http://localhost:3000** in your browser.

## Firebase Authentication & Firestore
Firebase Authentication (Google Sign-In) and Firestore are already configured in `firebase-applet-config.json` and `src/lib/firebase.ts`.
- Works both **signed in** (cloud sync across devices) and **locally** (upload and analyze CSV/Excel files without signing in).
- If Google Sign-In shows an unauthorized domain error on a custom local hostname, ensure `localhost` is listed under **Firebase Console > Authentication > Settings > Authorized domains**.

## Available Scripts
- `npm run dev` — Start Express API + Vite dev server on port 3000
- `npm run build` — Build production frontend bundle to `dist/`
- `npm run start` — Run server in production mode (`NODE_ENV=production npm start`)
- `npm run lint` / `npm run typecheck` — Run TypeScript type checking (`tsc --noEmit`)
- `npm run lint:rules` — Validate `firestore.rules` with `@firebase/eslint-plugin-security-rules`
- `npm run clean` — Remove build output (`dist/`) cross-platform

## Key Features
- **Multi-CSV & Excel Upload + File Switcher**: Upload `.xlsx`, `.xls`, or `.csv` files with automatic column detection and switch between individual files or **All Files** combined.
- **ML Categorization & Deep Spending Analysis**: Categorizes transactions, detects spending patterns & Z-score outliers, and generates one-click monthly budget targets.
- **Precision AI Financial Calculator**: Powered by server-side math tools for exact totals, per-person splits, burn rates, averages/medians, compound savings, loan EMI, and custom formulas.
- **All World Currencies**: Full ISO 4217 currency selector synced across charts, tables, budgets, and AI analysis.
- **Responsive & Accessible**: Built for desktop, tablet, and mobile viewports with dark/light mode and keyboard navigation.
