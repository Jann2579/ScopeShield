# ScopeShiel 🛡️

**Turn vague client requests into clear, manageable project scopes.**

ScopeShiel is a project requirements analysis tool designed to help freelancers and small teams understand client expectations before starting a project.

It transforms unstructured client messages into organised requirements, identifies missing information, generates clarification questions, and helps teams manage agreed project scope.

## 🎯 Problem Statement

Freelancers often receive project requests through emails, chats and direct messages. These requests may lack important details such as deliverables, features, deadlines, budgets and responsibilities.

Misunderstandings about these details can lead to delays, disagreements and scope creep.

ScopeShiel aims to bridge this communication gap by transforming vague client requests into structured project briefs and helping users manage changes throughout the project.

## ✨ Key Features

- **Requirement Analysis:** Analyses client requests and extracts relevant project information using UnoRouter AI or the rules-based analysis engine.
- **Requirement Classification:** Organises information into Confirmed, Unclear and Missing categories.
- **Draft Brief:** Generates an editable summary of the project requirements.
- **Clarification Questions:** Generates questions to help resolve missing or ambiguous information.
- **Checklist and Definition of Done:** Creates project completion criteria that users can review and edit.
- **Scope Change Detector:** Compares new client requests against the established project scope and identifies potential scope changes.
- **Risk Radar:** Highlights potential project risks arising from missing, unclear or unresolved requirements.
- **Client Reply Loop:** Helps process client responses and update unresolved requirements.

## ⚙️ How It Works

1. Paste a client's project request.
2. Analyse the request using AI or the rules-based engine.
3. Review confirmed, unclear and missing information.
4. Generate clarification questions for the client.
5. Create and edit the project brief and completion checklist.
6. Establish an approved project baseline.
7. Review potential risks using Risk Radar.
8. Process client replies and resolve outstanding questions.
9. Compare new requests against the approved scope using Scope Change Detector.

## 🛠️ Technology Stack

| Component | Technology |
|---|---|
| Frontend | HTML, CSS, JavaScript |
| Styling | Tailwind CSS |
| Local Development Server | Node.js |
| AI Integration | UnoRouter API |
| Backend API | Vercel Serverless Function |
| Data Storage | Browser localStorage |
| Deployment | Vercel |

## 🚀 Getting Started

Follow these instructions to run ScopeShiel on your local machine.

### Prerequisites

Install the following:

- [Node.js](https://nodejs.org/) — version 20.6 or later recommended.
- [Git](https://git-scm.com/).
- A code editor such as [Visual Studio Code](https://code.visualstudio.com/).

### 1. Clone the Repository

Open a terminal and run:

```bash
git clone -b round3-styling-fix https://github.com/Jann2579/ScopeShield.git
```

Move into the project directory:

```bash
cd ScopeShield
```

### 2. Install Dependencies

Run:

```bash
npm install
```

This installs the development dependencies used for the Tailwind CSS build.

### 3. Configure AI Integration (Optional)

ScopeShiel can use rules-based analysis without AI credentials.

To enable UnoRouter AI, create a file named `.env.local` in the root project directory.

Add the following:

```env
UNOROUTER_API_KEY=your_unorouter_api_key
UNOROUTER_MODEL=your_supported_model_id
```

Replace the placeholder values with your actual UnoRouter API key and the model ID supported by your account.

**Important:**
- Keep API credentials on the server side.
- Do not commit `.env.local` or expose API keys in frontend code.
- The `.env.local` file is excluded through `.gitignore`.

### 4. Run the Application

Start the local development server:

```bash
node dev-server.mjs
```

Open the following address in your browser:

```text
http://127.0.0.1:3000
```

The application should open with the ScopeShiel splash screen.

To stop the server, press `Ctrl + C` in the terminal.

### 5. Optional: Rebuild Tailwind CSS

The project includes a generated CSS file at `assets/tailwind.css`.

If you modify the Tailwind source styles, rebuild the CSS using:

```bash
npm run build:css
```

To automatically rebuild CSS while editing:

```bash
npm run watch:css
```

## 🔑 AI Configuration and Fallback

ScopeShiel uses a server-side API endpoint at `/api/ai` to communicate with UnoRouter.

The AI integration requires:

- `UNOROUTER_API_KEY`
- `UNOROUTER_MODEL`

If AI credentials are unavailable or the AI service cannot complete a request, users can use the rules-based analysis option where supported.

The rules-based engine provides an alternative analysis path and does not require an AI API key.

## 💾 Data Storage

Project workflow data is stored in the browser using `localStorage`.

- Use the same browser to continue working with saved projects.
- Clearing browser storage may remove locally saved project data.
- Data stored in one browser is not automatically synchronised with another browser or device.

## ☁️ Deployment

ScopeShiel is deployed using Vercel.

To configure AI functionality in a Vercel deployment:

1. Open the project in the Vercel dashboard.
2. Navigate to **Settings → Environment Variables**.
3. Add `UNOROUTER_API_KEY`.
4. Add `UNOROUTER_MODEL`.
5. Select the required deployment environments.
6. Save the variables and redeploy the application.

AI functionality requires valid credentials and a supported model configuration. The rules-based option can be used when AI is unavailable.

## 🧪 Suggested Testing Workflows

After running the application, try the following:

1. Submit a vague project request and review the requirement classifications.
2. Edit the generated brief and checklist.
3. Review the clarification questions and missing information.
4. Establish a project baseline.
5. Add and review risks in Risk Radar.
6. Submit a client response through Client Reply Loop.
7. Introduce a new request and review its classification in Scope Change Detector.
8. Refresh the application and verify that saved project information remains available.

## 📁 Project Structure

```text
ScopeShield/
│
├── api/
│   └── ai.mjs
│
├── assets/
│   ├── tailwind.css
│   ├── scope-change-detector.js
│   ├── scopeshiel-store.js
│   ├── client-reply-loop.js
│   └── client-reply-loop-app.js
│
├── dashboard/
│   └── Dashboard.html
│
├── client-reply-loop/
│   └── ClientReplyLoop.html
│
├── step-1-new-request/
├── step-2-review/
├── step-3-draft-brief/
├── step-4-checklist/
├── step-5-client-questions/
│
├── src/
│   └── input.css
│
├── dataManager.js
├── dev-server.mjs
├── index.html
├── package.json
└── README.md
```

## 👥 Team Cybernauts

| Member | Responsibility |
|---|---|
| Janet Jiju | Development and AI Integration |
| Ishitha Benny | Research and Interface Design |
| Ivana Jerin | Documentation and Content |

## 🚧 Project Status

ScopeShiel is a working prototype with requirement analysis, project brief generation, scope management, risk assessment and client response workflows.

The application combines AI-assisted analysis with rules-based functionality. Generated requirements, risk assessments and scope-change decisions should be reviewed by the user before being treated as final project agreements.

---

*Built with the aim of making freelance projects clearer, more transparent and easier to manage.*
