SCOPE SHIEL - LOCAL PREVIEW

This package contains the Stitch HTML export with navigation folder paths restored.

RECOMMENDED (VS CODE):
1. Extract this ZIP to a folder, e.g. Desktop\ScopeShiel-ready.
2. Open that folder in VS Code (File > Open Folder).
3. Install the VS Code extension named "Live Server" by Ritwick Dey if you do not already have it.
4. In Explorer, right-click index.html and choose "Open with Live Server".
5. Your browser should open the splash screen, then New Request.

ALTERNATIVE (without an extension):
1. Open the folder in File Explorer.
2. Click the address bar, type cmd and press Enter.
3. Run: py -m http.server 5500
4. Open http://localhost:5500 in Chrome.
5. Stop the server with Ctrl+C in the terminal.

NOTES:
- The splash screen already has a 2.5-second auto transition, Skip link and reduced-motion handling.
- The pages store workflow data in browser localStorage. Use the same browser for the workflow.
- The original generated HTML has route links that expect step-* folder names. This package restores those expected paths.
- The current Analyze action builds results locally using the included rule-based JavaScript. It does NOT call a real AI model/API yet, and the interface labels this mode "Rules only". Do not enter sensitive client information into a demo.
- The desktop HTML pages are responsive. The two separate mobile exports are kept in /mobile for reference, not connected to the main navigation.
- Tailwind and Google Fonts load from online CDNs, so an internet connection is needed for the intended styling.

ROUND 2 UPDATE:
- Custom pasted requests now use offline keyword/rule extraction rather than the previous generic first-sentence placeholder.
- Explicit deliverables and features are extracted separately; ambiguous wording is listed under Unclear; absent decisions are listed under Missing.
- Deadline mentions are retained as clarification items when the exact date/year is incomplete.
- Draft Brief now includes a basic Definition of Done with editable checkboxes and copy action. Conditions are labelled proposed / awaiting client approval.
- Draft Brief now includes a basic explainable Risk Radar based on unresolved items.
- Brief copy and TXT/Markdown downloads include the Definition of Done and Risk Radar information.
- This is a rules-based prototype, not an AI model. Review and edit all extracted items before sharing with a client.
