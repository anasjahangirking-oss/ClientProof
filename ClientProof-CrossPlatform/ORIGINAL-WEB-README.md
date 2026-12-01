# ClientProof

A mobile-first, browser-only project documentation MVP for independent creative professionals.

## Run locally

No build step, package manager, backend, or third-party service is required.

1. Extract the ZIP archive.
2. Open `index.html` in a modern browser, or serve the folder with a local static server:

   ```bash
   python -m http.server 8000
   ```

3. Visit `http://localhost:8000`.

Project and revision records are saved in the current browser's `localStorage`. They are not synchronized or shared with clients. Export a JSON backup from the Dashboard before clearing browser data or moving to another device.

## Included

- Dashboard totals and recent project cards.
- Create and edit project records, deliverables, revision allowance, deadline, and optional BDT fee.
- Project workspace with status changes, revision requests, allowance flags, and chronological activity.
- Project scope, revision register, and final project status documents.
- Browser print flow for A4 PDF output. On Android, select **Save as PDF** from the print destination menu where supported.
- JSON export, validated JSON import (replaces current local records after confirmation), and clear-all confirmation.

## Storage and privacy

All records remain in the active browser profile on the current device. Clearing site data, using a different browser/profile, or switching devices will not carry records over. Use the JSON export/import controls to make and restore a backup.

## Implementation notes

This workspace did not contain an existing application scaffold. To keep the MVP small and reliable, this implementation uses plain HTML, CSS, and JavaScript with no external dependencies. Serve it from any static web host or open the HTML file directly. Print-to-PDF is handled by the browser's native print dialog.
