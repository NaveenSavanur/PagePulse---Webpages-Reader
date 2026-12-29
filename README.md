Developed by :   Naveen Savanur   |   Dec 29, 2026   |   ver v01.03-20261229

# PagePulse Web Reader

A Manifest V3 browser extension for **Chrome, Brave, Edge, Opera, Vivaldi**, and other Chromium-based browsers that reads either the full webpage or only the text you select—with sentence-by-sentence highlighting and full freedom to click, select, and drag anywhere on the page while it reads.

## Features

- **Play / Pause Toggle**:
  - Press **Play** with nothing selected to read from the beginning of the page.
  - Select any text on the page and press **Play** to capture and read **only** that selected text.
  - Right after reading starts from a selection, the browser's native selection highlight disappears and a clean sentence highlighter follows what is being read.
  - Press **Pause** to pause reading; press **Play** again to continue right where you left off (even if you click, scroll, or select other text on the page).
- **Separate Stop Button**:
  - Stops reading, removes the highlighter, and **clears the previously captured selection from memory**.
  - After stopping, selecting new text and pressing **Play** starts reading the new selection; pressing **Play** with nothing selected reads from the beginning of the page.
- **Skip Back / Skip Forward**:
  - Jump to the previous or next sentence at any time.
- **Non-blocking Highlighting & Free Interaction**:
  - Uses the CSS Custom Highlight API (`::highlight`) with a `pointer-events: none` fallback overlay so the webpage DOM is never mutated—clicking, dragging, and selecting text continue to work normally.
- **Floating On-Page Bar + Toolbar Popup**:
  - A draggable floating bar stays on screen while you browse and interact with the page (and clicking its **Play** button preserves your active text selection).
  - Toggle the floating bar on/off from the extension popup or press `Alt+Shift+R`.
- **Keyboard Shortcuts**:
  - `Alt+Shift+P` — Play / Pause
  - `Alt+Shift+S` — Stop & clear memory
  - `Alt+Shift+R` — Show / hide floating reader bar
  - To view or change shortcuts, open the extension **Settings → Keyboard Shortcuts → Configure Shortcuts** (or visit `chrome://extensions/shortcuts`, `brave://extensions/shortcuts`, `edge://extensions/shortcuts`, `opera://extensions/shortcuts`, or `vivaldi://extensions/shortcuts`).
- **Right-Click Context Menu**:
  - Highlight text → right-click → **Read selected text**.
- **Speed & Voice Controls**:
  - Adjustable speed (`0.5x` – `2.0x`) and browser voice selection, saved automatically.

## How to Install (Chrome / Brave / Edge / Opera / Vivaldi)

1. Open your browser's Extensions page:
   - **Chrome**: `chrome://extensions`
   - **Brave**: `brave://extensions`
   - **Edge**: `edge://extensions`
   - **Opera**: `opera://extensions`
   - **Vivaldi**: `vivaldi://extensions`
2. Enable **Developer mode** (toggle in the top-right corner).
3. Click **Load unpacked**.
4. Select this folder: `Webpages Reader`.
5. Pin **PagePulse Web Reader** to your toolbar and refresh any already-open tabs (or just click the icon to start).

## Notes

- Browser-internal pages (`chrome://`, `brave://`, `edge://`, extension stores) do not allow extensions to run scripts; open any regular `http://` or `https://` webpage to use the reader.

---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
## Screenshots


<img width="1899" height="1057" alt="PagePulse - Webpages Reader 01" src="https://github.com/user-attachments/assets/88ba0e77-e68d-4e01-b6fc-fdff3ded70e1" />

---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------

<img width="1746" height="1051" alt="PagePulse - Webpages Reader 02" src="https://github.com/user-attachments/assets/6d8d3f17-919e-4267-91ea-71c0ca54c3db" />

---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------

<img width="393" height="552" alt="PagePulse - Webpages Reader 03" src="https://github.com/user-attachments/assets/dd1680fd-65ed-4dd3-adac-70601e494170" />



