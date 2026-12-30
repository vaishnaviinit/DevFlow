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
- Group items so that they move and resize together.
- Comments pinned to the board or to an item, with replies and `@mentions`.
- Pan and zoom, grid, snap to grid, fit to screen, and a minimap.
- Rotation.
- A shared timer and voting for workshops.
- A searchable library of 149 developer icons (databases, servers, queues, clouds, languages, AI), added by click or drag. Arrows attach to them.
- Templates: retrospective, kanban, flowchart, architecture, full stack app.
- Export as PNG or SVG.
- Live cursors, names, selection outlines, and drawing previews.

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

## Grouping

Select two or more items and choose **Group**, or press `Ctrl+G`. Clicking any item of a group selects all of it, so moving, resizing, aligning, duplicating, erasing, and deleting apply to the whole group. **Ungroup** (`Ctrl+Shift+G`) separates them. Double-click an item with text to work on it alone.

A group is a shared `groupId` on each item, so it is saved, synced, and undone like any other change. Groups are one level deep: grouping two groups merges them.

---

## Rotation

Drag the round handle above a selection, or choose **Rotate 90°**. Hold Shift to turn in steps of 15 degrees. **Straighten** removes the turn. A single turned shape is resized along its own sides. Frames always stay upright. Arrows stay attached to the edge of a turned shape.

The angle is stored on each item as `angle`, in degrees. Lines, arrows, and pen strokes have no angle; turning them moves their points.

---

## Minimap

**Map** shows the whole board in the lower right corner. The outline is the part on screen. Click or drag on the map to move there.

---

## Timer and Voting

**Timer** starts a countdown that everyone on the board sees. It survives a reload. Anyone who may draw can start or stop it. A short sound plays when it ends, if the browser allows sound.

**Vote** starts a round, with 1, 3, 5, or 10 votes per person. Only the board's creator, an admin, or the owner can start, end, or clear a vote.

- Every member who can open the board may vote, including view-only members.
- Votes go on sticky notes, shapes, text, icons, and pictures. Several votes may go on one item.
- While the vote is open, each person sees only their own votes and how many people have voted.
- After **End vote**, everyone sees the totals and a ranked list.
- Starting a new round removes the previous one.

| Method | Path under `/api/workspaces/:id/boards/:boardId/session` | Body |
|---|---|---|
| `GET` | `/` | |
| `PUT` | `/timer` | `seconds` (0 stops it, at most 7200) |
| `POST` | `/voting` | `votesPerPerson` |
| `POST` | `/voting/end` | |
| `DELETE` | `/voting` | |
| `POST` | `/votes` | `elementId`, `delta` (1 or -1) |

The server sends `board:session` to people who have the board open, and their screens load the state again.

---

## Comments

Choose **Comments**, or press `C`. Click the board or an item to start a thread. Dragging still moves the board. A pin attached to an item follows it; if the item is deleted, the pin stays where the comment was made.

| Action | Who |
|---|---|
| Read, comment, reply | Every workspace member, including view-only |
| Edit | The author |
| Delete | The author, or the board's creator, an admin, or the owner |
| Resolve and reopen | The thread's author, or anyone who may draw |

- Deleting the first comment of a thread deletes its replies.
- Replying to a resolved thread reopens it.
- `@username` sends a notification, and an email if enabled, that opens the board at that thread.
- Comments are not part of PNG or SVG exports, and the AI assistant does not read them.
- Limits: 2000 characters per comment, 2000 comments per board, 30 writes per minute per person.

Endpoints, under `/api/workspaces/:id/boards/:boardId/comments`:

| Method | Path | Body |
|---|---|---|
| `GET` | `/` | |
| `POST` | `/` | `body`, and either `parentId` or `x`, `y`, `elementId`, `dx`, `dy` |
| `PATCH` | `/:commentId` | `body` |
| `PUT` | `/:commentId/resolved` | `resolved` |
| `DELETE` | `/:commentId` | |

The server sends `board:comments` to people who have the board open, and their screens load the list again.

---

## Keyboard

| Keys | Action |
|---|---|
| `V` `H` `P` `M` `E` | Select, move board, pen, highlighter, eraser |
| `R` `O` `D` `L` `A` | Rectangle, ellipse, diamond, line, arrow |
| `T` `N` `F` | Text, sticky note, frame |
| `I` | Open or close the icon library |
| `C` | Open or close comments |
| Ctrl+G, Ctrl+Shift+G | Group, ungroup |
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
| `groups.ts` | Picking and copying groups |
| `use-comments.ts`, `comments-panel.tsx` | Comment threads |
| `use-facilitation.ts`, `facilitation.tsx` | Timer and voting |
| `minimap.tsx` | The map |
| `editor.tsx` | The screen and keyboard shortcuts |
| `icons.ts`, `icon-library.tsx`, `icon-glyph.tsx` | Icon catalog, search panel, drawing an icon |
| `toolbar.tsx`, `style-panel.tsx`, `templates.ts`, `export.ts` | Tools, styles, templates, export |

The backend is in `backend/src/modules/whiteboard`.
