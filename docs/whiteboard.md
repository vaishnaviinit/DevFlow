# Whiteboard

> A shared, live drawing board inside each workspace.
> Related: [realtime.md](realtime.md) · [files.md](files.md) · [database.md](database.md)

---

## Features

- Several boards per workspace.
- Pen, highlighter, eraser, rectangle, ellipse, diamond, line, arrow, text, sticky note, frame, and pictures.
- Arrows stay attached to shapes when the shapes move.
- Select several items, move, resize, align, layer, lock, duplicate, copy, and paste.
- Colours, fill, thickness, dashes, text size, and transparency.
- Undo and redo of your own changes.
- Pan and zoom, grid, snap to grid, fit to screen.
- A searchable library of 149 developer icons (databases, servers, queues, clouds, languages, AI), added by click or drag. Arrows attach to them.
- Templates: retrospective, kanban, flowchart, architecture, full stack app.
- Export as PNG or SVG.
- Live cursors, names, selection outlines, and drawing previews.

Not built: comments, voting, timers, grouping, rotation, and a minimap.

---

## Icons

Technology logos come from Simple Icons (CC0) and general symbols from Lucide (ISC). Logos remain trademarks of their owners and are included for labelling diagrams. Simple Icons does not include AWS, Azure, OpenAI, Slack, Twilio, SendGrid, or Heroku logos; where listed, these use a general symbol with the name.

To add an icon, add one line to `icons.ts`. Never rename an existing id, because saved boards refer to it.

---

## Who Can Do What

Every workspace member can view and create boards, and can rename and draw on them unless set to view only (below). Deleting a board and changing its access are limited to its creator, admins, and the owner.

---

## View-Only Access

The board's creator, an admin, or the owner can choose **Access** on the board
list and tick members who may only look. They can move around, zoom, and export,
but cannot draw or rename. The server enforces this for both HTTP and socket
requests. Owners, admins, and the creator can always draw.

`PUT /api/workspaces/:id/boards/:boardId/access` with `{ "viewOnlyIds": [] }`.

---

## Keyboard

| Keys | Action |
|---|---|
| `V` `H` `P` `M` `E` | Select, move board, pen, highlighter, eraser |
| `R` `O` `D` `L` `A` | Rectangle, ellipse, diamond, line, arrow |
| `T` `N` `F` | Text, sticky note, frame |
| `I` | Open or close the icon library |
| Space and drag, or middle button | Move the board |
| Ctrl and wheel | Zoom |
| Shift while drawing | Square, circle, or straight line |
| Ctrl+Z, Ctrl+Shift+Z | Undo, redo |
| Ctrl+A, C, X, V, D | Select all, copy, cut, paste, duplicate |
| `[` and `]` | To back, to front |
| Arrow keys | Nudge (with Shift, 10 units) |
| Shift+1 | Fit everything |

---

## How Sharing Works

Each item is saved separately, with a version number. The server accepts a change only if its version is newer. When two people change the same item at once, one change is kept and the other screen receives the saved copy. Changes to different items never conflict.

Changes made while disconnected are kept in the open tab and sent after reconnecting. They are lost if the tab is closed first; the browser warns before that happens.

| Client sends | Purpose |
|---|---|
| `board:join`, `board:leave` | Open or close a board |
| `board:ops` | Save changes |
| `board:preview`, `board:cursor`, `board:selection` | Live only, not saved |

The server sends `board:ops`, `board:preview`, `board:users`, `board:cursor`, and `board:selection` to the others on the board. Boards are listed and managed with `GET`, `POST`, `PATCH`, and `DELETE` on `/api/workspaces/:id/boards`.

Limits: 5000 items per board (deleted items included), 1500 points per drawn line.

---

## Code

| File (in `frontend/src/components/whiteboard`) | Responsibility |
|---|---|
| `types.ts` | What an item is |
| `geometry.ts` | Sizes, resizing, arrows, text wrapping |
| `element-view.tsx` | Draws one item as SVG |
| `use-board.ts` | Loading, saving, undo, presence |
| `use-gestures.ts` | Mouse and touch actions |
| `editor.tsx` | The screen and keyboard shortcuts |
| `icons.ts`, `icon-library.tsx`, `icon-glyph.tsx` | Icon catalog, search panel, drawing an icon |
| `toolbar.tsx`, `style-panel.tsx`, `templates.ts`, `export.ts` | Tools, styles, templates, export |

The backend is in `backend/src/modules/whiteboard`.
